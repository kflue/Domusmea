import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MaintenanceInput } from '../../shared/maintenance';
import { openDatabase } from '../db';
import { MaintenanceRepository } from './maintenance-repository';
import { createMaintenanceRouter } from './maintenance-router';

const INPUT: MaintenanceInput = {
  title: 'Service heat pump',
  itemId: 1,
  intervalMonths: 12,
  nextDueDate: '2026-01-31',
  notes: null,
  active: true,
};

describe('maintenance router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')",
    ).run();
    const repository = new MaintenanceRepository(db, () => '2026-11-01T10:00:00.000Z');
    const app = express().use(
      '/api/maintenance',
      createMaintenanceRouter(
        () => repository,
        () => '2026-11-01',
      ),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/maintenance`;
  });

  afterEach(() => {
    server.close();
    db.close();
  });

  const send = (method: string, path: string, body?: unknown) =>
    fetch(baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('creates, reads, completes, updates and deletes a task', async () => {
    const created = await send('POST', '', INPUT);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ id: 1, title: INPUT.title, active: true });

    const list = await send('GET', '');
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      today: '2026-11-01',
      tasks: [{ id: 1, itemName: 'Heat pump' }],
      items: [{ id: 1, name: 'Heat pump' }],
    });
    expect((await send('GET', '/1')).status).toBe(200);

    const completed = await send('POST', '/1/complete', {});
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      lastCompletedDate: '2026-11-01',
      nextDueDate: '2027-01-31',
    });

    const updated = await send('PUT', '/1', { ...INPUT, title: 'Inspect', active: false });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ title: 'Inspect', active: false });
    const paused = await send('POST', '/1/complete', {});
    expect(paused.status).toBe(409);
    expect(await paused.json()).toEqual({ error: 'task-paused' });

    expect((await send('DELETE', '/1')).status).toBe(204);
    expect((await send('GET', '/1')).status).toBe(404);
  });

  it('validates input, links and completion dates', async () => {
    expect((await send('POST', '', { ...INPUT, intervalMonths: 0 })).status).toBe(400);
    expect((await send('POST', '', { ...INPUT, nextDueDate: 'tomorrow' })).status).toBe(400);
    const missing = await send('POST', '', { ...INPUT, itemId: 99 });
    expect(missing.status).toBe(400);
    expect((await missing.json()).fields).toHaveProperty('itemId');
    expect((await send('POST', '/1/complete', { completedDate: 'yesterday' })).status).toBe(400);
    expect((await send('GET', '/99')).status).toBe(404);
    expect((await send('DELETE', '/99')).status).toBe(404);
  });
});
