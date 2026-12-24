import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_DOCUMENT_BYTES } from '../../shared/documents';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { DocumentRepository } from './document-repository';
import { createDocumentsRouter } from './documents-router';

describe('documents router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    db.exec(`INSERT INTO items (id, name, purchase_date, created_at, updated_at)
      VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x');
      INSERT INTO journal_entries (id, date, title, item_id, created_at, updated_at)
      VALUES (1, '2026-01-01', 'Service', 1, 'x', 'x');`);
    const repository = new DocumentRepository(
      db,
      () => '2026-11-01T10:00:00.000Z',
      testProtection(),
    );
    const app = express().use(
      '/api/documents',
      createDocumentsRouter(() => repository),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/documents`;
  });

  afterEach(() => {
    server.close();
    db.close();
  });

  const upload = (content: Buffer, headers: Record<string, string> = {}, query = '') =>
    fetch(baseUrl + query, {
      method: 'POST',
      headers: {
        'content-type': 'application/pdf',
        'x-document-name': encodeURIComponent('Manual ä.pdf'),
        ...headers,
      },
      body: Uint8Array.from(content),
    });

  it('uploads, lists, downloads and deletes a linked document', async () => {
    const content = Buffer.from([37, 80, 68, 70, 0, 255]);
    const created = await upload(content, {}, '?itemId=1&journalEntryId=1');
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({
      id: 1,
      name: 'Manual ä.pdf',
      itemName: 'Heat pump',
      journalTitle: 'Service',
      sizeBytes: content.length,
    });

    const list = await fetch(baseUrl);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      documents: [{ id: 1, name: 'Manual ä.pdf' }],
      items: [{ id: 1, name: 'Heat pump' }],
      journal: [{ id: 1, title: 'Service' }],
    });

    const download = await fetch(`${baseUrl}/1/content`);
    expect(download.status).toBe(200);
    expect(download.headers.get('content-type')).toContain('application/pdf');
    expect(download.headers.get('content-disposition')).toContain('attachment');
    expect(download.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await download.arrayBuffer())).toEqual(content);

    expect((await fetch(`${baseUrl}/1`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${baseUrl}/1/content`)).status).toBe(404);
  });

  it('rejects unsupported types, empty files and invalid metadata or links', async () => {
    expect((await upload(Buffer.from('text'), { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await upload(Buffer.alloc(0))).status).toBe(400);
    expect((await upload(Buffer.from('x'), { 'x-document-name': '' })).status).toBe(400);
    expect((await upload(Buffer.from('x'), { 'x-document-name': '%E0%A4%A' })).status).toBe(400);
    expect((await upload(Buffer.from('x'), {}, '?itemId=abc')).status).toBe(400);
    const missing = await upload(Buffer.from('x'), {}, '?itemId=99');
    expect(missing.status).toBe(400);
    expect((await missing.json()).fields).toHaveProperty('itemId');
    expect(db.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({ count: 0 });
  });

  it('rejects content over the document size limit', async () => {
    const response = await upload(Buffer.alloc(MAX_DOCUMENT_BYTES + 1));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'document-too-large' });
  });
});
