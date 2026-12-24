import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortableCollections, RESTORE_CONFIRMATION } from '../../shared/backup';
import { openDatabase } from '../db';
import { createBackupRouter } from './backup-router';
import { BackupService } from './backup-service';

const PASSPHRASE = 'a long backup passphrase';
const EMPTY: PortableCollections = {
  items: [],
  journal: [],
  subscriptions: [],
  utilities: [],
};

describe('backup router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;
  let service: BackupService;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    db.prepare(
      `INSERT INTO items (id, name, purchase_date, created_at, updated_at)
       VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')`,
    ).run();
    service = new BackupService(db, () => '2026-11-01T10:20:30.000Z');
    const app = express().use(
      '/api/settings/backup',
      createBackupRouter({
        backup: () => service,
        collections: () => EMPTY,
        today: () => '2026-11-01',
      }),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/settings/backup`;
  });

  afterEach(() => {
    server.close();
    db.close();
    vi.restoreAllMocks();
  });

  const send = (method: string, path: string, body?: unknown) =>
    fetch(baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('downloads an encrypted backup and restores it with a cleared session', async () => {
    const downloaded = await send('POST', '/download', { passphrase: PASSPHRASE });
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers.get('content-type')).toContain('application/octet-stream');
    expect(downloaded.headers.get('content-disposition')).toContain('domusmea-2026-11-01.dmbackup');
    expect(downloaded.headers.get('cache-control')).toBe('no-store');
    const encrypted = Buffer.from(await downloaded.arrayBuffer());
    expect(encrypted.subarray(0, 8).toString('ascii')).toBe('DOMUSMEA');
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Changed');

    const restored = await send('POST', '/restore', {
      passphrase: PASSPHRASE,
      confirmation: RESTORE_CONFIRMATION,
      data: encrypted.toString('base64'),
    });
    expect(restored.status).toBe(204);
    expect(restored.headers.getSetCookie()[0]).toMatch(/^domusmea_session=;/);
    expect(itemName()).toBe('Heat pump');
  });

  it('rejects a wrong restore passphrase without changing data', async () => {
    const encrypted = await service.createEncryptedBackup(PASSPHRASE);
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Current data');

    const response = await send('POST', '/restore', {
      passphrase: 'another long passphrase',
      confirmation: RESTORE_CONFIRMATION,
      data: encrypted.toString('base64'),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'invalid-backup' });
    expect(itemName()).toBe('Current data');
  });

  it('validates the passphrase, confirmation and base64 payload', async () => {
    const weak = await send('POST', '/download', { passphrase: 'short' });
    expect(weak.status).toBe(400);
    expect(Object.keys((await weak.json()).fields)).toEqual(['passphrase']);

    const confirmation = await send('POST', '/restore', {
      passphrase: PASSPHRASE,
      confirmation: 'yes',
      data: 'AAAA',
    });
    expect(confirmation.status).toBe(400);
    expect(Object.keys((await confirmation.json()).fields)).toEqual(['confirmation']);

    const base64 = await send('POST', '/restore', {
      passphrase: PASSPHRASE,
      confirmation: RESTORE_CONFIRMATION,
      data: 'not base64!',
    });
    expect(base64.status).toBe(400);
  });

  it('rejects parallel expensive operations', async () => {
    let release!: (data: Buffer) => void;
    const pending = new Promise<Buffer>((resolve) => (release = resolve));
    const creating = vi.spyOn(service, 'createEncryptedBackup').mockReturnValue(pending);
    const first = send('POST', '/download', { passphrase: PASSPHRASE });
    try {
      await vi.waitFor(() => expect(creating).toHaveBeenCalled());
      const second = await send('POST', '/download', { passphrase: PASSPHRASE });
      expect(second.status).toBe(429);
      expect(await second.json()).toEqual({ error: 'backup-busy' });
    } finally {
      release(Buffer.from('encrypted'));
    }
    expect((await first).status).toBe(200);
  });

  it('exports portable data without account or email settings', async () => {
    const response = await send('GET', '/export');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('domusmea-2026-11-01.json');
    const body = await response.json();
    expect(body).toEqual({
      format: 'domusmea-portable-data',
      version: 1,
      exportedAt: '2026-11-01T10:20:30.000Z',
      ...EMPTY,
    });
    expect(JSON.stringify(body)).not.toContain('password');
  });

  function itemName(): string {
    return (db.prepare('SELECT name FROM items WHERE id = 1').get() as { name: string }).name;
  }
});
