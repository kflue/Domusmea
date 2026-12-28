import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvestmentGoalInput, ReserveContributionInput } from '../../shared/investments';
import { openDatabase } from '../db';
import { InvestmentRepository } from './investment-repository';
import { createInvestmentsRouter } from './investments-router';

const GOAL: InvestmentGoalInput = {
  title: 'Replace heat pump',
  itemId: 1,
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: null,
};
const CONTRIBUTION: ReserveContributionInput = {
  amountRappen: 20_000,
  contributionDate: '2026-01-01',
  notes: null,
};

describe('investments router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')",
    ).run();
    const repository = new InvestmentRepository(db, () => '2026-12-28T10:00:00.000Z');
    const app = express().use(
      '/api/investments',
      createInvestmentsRouter(
        () => repository,
        () => '2026-12-28',
      ),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/investments`;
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

  it('creates, reads, updates and deletes goals and contributions', async () => {
    const created = await send('POST', '', GOAL);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ id: 1, savedRappen: 0, status: 'planned' });

    const list = await send('GET', '');
    expect(await list.json()).toMatchObject({
      today: '2026-12-28',
      goals: [{ id: 1, monthlyReserveRappen: 10_000 }],
      items: [{ id: 1, name: 'Heat pump' }],
    });
    expect((await send('GET', '/1')).status).toBe(200);

    const contributed = await send('POST', '/1/contributions', CONTRIBUTION);
    expect(contributed.status).toBe(201);
    expect(await contributed.json()).toMatchObject({
      savedRappen: 20_000,
      remainingRappen: 100_000,
    });
    const updatedContribution = await send('PUT', '/1/contributions/1', {
      ...CONTRIBUTION,
      amountRappen: 30_000,
    });
    expect(await updatedContribution.json()).toMatchObject({ savedRappen: 30_000 });

    const updatedGoal = await send('PUT', '/1', { ...GOAL, title: 'New heat pump' });
    expect(await updatedGoal.json()).toMatchObject({ title: 'New heat pump', savedRappen: 30_000 });
    expect((await send('DELETE', '/1/contributions/1')).status).toBe(204);
    expect((await send('DELETE', '/1')).status).toBe(204);
    expect((await send('GET', '/1')).status).toBe(404);
  });

  it('validates input, item links and goal/contribution ownership', async () => {
    expect((await send('POST', '', { ...GOAL, estimatedCostRappen: 0 })).status).toBe(400);
    const invalidItem = await send('POST', '', { ...GOAL, itemId: 99 });
    expect(invalidItem.status).toBe(400);
    expect((await invalidItem.json()).fields).toHaveProperty('itemId');
    expect((await send('POST', '/99/contributions', CONTRIBUTION)).status).toBe(404);
    expect((await send('POST', '', GOAL)).status).toBe(201);
    expect(
      (await send('POST', '/1/contributions', { ...CONTRIBUTION, amountRappen: 0 })).status,
    ).toBe(400);
    expect((await send('PUT', '/1/contributions/99', CONTRIBUTION)).status).toBe(404);
    expect((await send('DELETE', '/1/contributions/99')).status).toBe(404);
    expect((await send('GET', '/99')).status).toBe(404);
    expect((await send('DELETE', '/99')).status).toBe(404);
  });
});
