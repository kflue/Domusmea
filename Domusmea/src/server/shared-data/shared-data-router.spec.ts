import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PortableData, RESTORE_CONFIRMATION } from '../../shared/shared-data';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { createSharedDataRouter } from './shared-data-router';
import { SharedDataService } from './shared-data-service';

const EMPTY: PortableData = {
  format: 'domusmea-shared-data',
  version: 1,
  exportedAt: '2026-11-01T10:00:00.000Z',
  items: [],
  investmentGoals: [],
  reserveContributions: [],
  journal: [],
  subscriptions: [],
  utilities: [],
  documents: [],
  maintenance: [],
  meterReadings: [],
};

describe('shared-data router', () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    const db = openDatabase(':memory:');
    const service = new SharedDataService(
      db,
      () => EMPTY.exportedAt,
      () => '2026-11-01',
      testProtection(),
    );
    const app = express().use(
      '/api/settings/shared-data',
      createSharedDataRouter({
        service: () => service,
        collections: () => ({
          items: EMPTY.items,
          investmentGoals: EMPTY.investmentGoals,
          reserveContributions: EMPTY.reserveContributions,
          journal: EMPTY.journal,
          subscriptions: EMPTY.subscriptions,
          utilities: EMPTY.utilities,
          documents: EMPTY.documents,
          maintenance: EMPTY.maintenance,
          meterReadings: EMPTY.meterReadings,
        }),
        today: () => '2026-11-01',
      }),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/settings/shared-data`;
  });

  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('exports only the shared-data envelope', async () => {
    const response = await send('GET', '/export');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('domusmea-2026-11-01.json');
    expect(await response.json()).toEqual(EMPTY);
  });

  it('restores valid shared data without clearing a session cookie', async () => {
    const response = await send('POST', '/restore', {
      confirmation: RESTORE_CONFIRMATION,
      data: EMPTY,
    });
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('rejects a missing confirmation and malformed collections', async () => {
    const confirmation = await send('POST', '/restore', { confirmation: 'yes', data: EMPTY });
    expect(confirmation.status).toBe(400);

    const malformed = await send('POST', '/restore', {
      confirmation: RESTORE_CONFIRMATION,
      data: { ...EMPTY, items: [{ id: 1 }] },
    });
    expect(malformed.status).toBe(400);
    expect((await malformed.json()).error).toBe('invalid');
  });
});
