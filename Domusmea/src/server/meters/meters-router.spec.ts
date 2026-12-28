import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MeterReadingInput } from '../../shared/meters';
import { openDatabase } from '../db';
import { MeterRepository } from './meter-repository';
import { createMetersRouter } from './meters-router';

const INPUT: MeterReadingInput = {
  commodity: 'electricity',
  valueMilli: 1_000_000,
  readDate: '2026-01-01',
  notes: null,
};

describe('meters router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    const repository = new MeterRepository(db, () => '2026-12-28T10:00:00.000Z');
    const app = express().use(
      '/api/meters',
      createMetersRouter(() => repository),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/meters`;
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

  it('creates, reads, updates and deletes readings and returns derived insights', async () => {
    expect((await send('POST', '', INPUT)).status).toBe(201);
    await send('POST', '', { ...INPUT, readDate: '2026-01-11', valueMilli: 1_100_000 });
    const created = await send('POST', '', {
      ...INPUT,
      readDate: '2026-01-21',
      valueMilli: 1_150_000,
    });
    expect(created.status).toBe(201);

    const list = await send('GET', '');
    expect(list.status).toBe(200);
    const body = await list.json();
    expect(body.readings).toHaveLength(3);
    expect(body.insights[0].forecast).toMatchObject({
      forecast30DaysMilli: 225_000,
      medianDailyMilli: 7_500,
    });
    expect((await send('GET', '/1')).status).toBe(200);

    const updated = await send('PUT', '/3', {
      ...INPUT,
      readDate: '2026-01-21',
      valueMilli: 1_150_000,
      notes: 'Checked',
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ notes: 'Checked' });
    expect((await send('DELETE', '/3')).status).toBe(204);
    expect((await send('GET', '/3')).status).toBe(404);
  });

  it('validates input and rejects duplicate commodity dates', async () => {
    expect((await send('POST', '', { ...INPUT, valueMilli: -1 })).status).toBe(400);
    expect((await send('POST', '', { ...INPUT, commodity: 'garbage' })).status).toBe(400);
    expect((await send('POST', '', { ...INPUT, readDate: 'today' })).status).toBe(400);
    await send('POST', '', INPUT);
    await send('POST', '', { ...INPUT, readDate: '2026-01-02' });

    const duplicate = await send('POST', '', INPUT);
    expect(duplicate.status).toBe(400);
    expect((await duplicate.json()).fields).toHaveProperty('readDate');
    const updateDuplicate = await send('PUT', '/2', INPUT);
    expect(updateDuplicate.status).toBe(400);
    expect((await send('GET', '/99')).status).toBe(404);
    expect((await send('DELETE', '/99')).status).toBe(404);
  });
});
