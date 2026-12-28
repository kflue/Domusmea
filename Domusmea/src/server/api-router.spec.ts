import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiRouter } from './api-router';
import { AuthRepository } from './auth/auth-repository';
import { hashPassword } from './auth/passwords';
import { testProtection } from './crypto/test-protection';
import { openDatabase } from './db';
import { DocumentRepository } from './documents/document-repository';
import { EmailSettingsRepository } from './email/email-settings-repository';
import { ItemRepository } from './items/item-repository';
import { testClock } from './items/test-clock';
import { InvestmentRepository } from './investments/investment-repository';
import { JournalRepository } from './journal/journal-repository';
import { MaintenanceRepository } from './maintenance/maintenance-repository';
import { MeterRepository } from './meters/meter-repository';
import { SharedDataService } from './shared-data/shared-data-service';
import { SubscriptionRepository } from './subscriptions/subscription-repository';
import { UtilityRepository } from './utilities/utility-repository';

/** One request per route of every feature router; each must require a session. */
const PROTECTED_ROUTES = [
  ['GET', '/account'],
  ['PUT', '/account/password'],
  ['POST', '/account/sign-out-everywhere'],
  ['GET', '/users'],
  ['POST', '/users'],
  ['PUT', '/users/1/role'],
  ['DELETE', '/users/1'],
  ['GET', '/items'],
  ['GET', '/items/1'],
  ['POST', '/items'],
  ['PUT', '/items/1'],
  ['DELETE', '/items/1'],
  ['GET', '/investments'],
  ['GET', '/investments/1'],
  ['POST', '/investments'],
  ['PUT', '/investments/1'],
  ['DELETE', '/investments/1'],
  ['POST', '/investments/1/contributions'],
  ['PUT', '/investments/1/contributions/1'],
  ['DELETE', '/investments/1/contributions/1'],
  ['GET', '/documents'],
  ['POST', '/documents'],
  ['GET', '/documents/1/content'],
  ['DELETE', '/documents/1'],
  ['GET', '/journal'],
  ['GET', '/journal/1'],
  ['POST', '/journal'],
  ['PUT', '/journal/1'],
  ['DELETE', '/journal/1'],
  ['GET', '/maintenance'],
  ['GET', '/maintenance/1'],
  ['POST', '/maintenance'],
  ['PUT', '/maintenance/1'],
  ['POST', '/maintenance/1/complete'],
  ['DELETE', '/maintenance/1'],
  ['GET', '/subscriptions'],
  ['GET', '/subscriptions/1'],
  ['POST', '/subscriptions'],
  ['PUT', '/subscriptions/1'],
  ['DELETE', '/subscriptions/1'],
  ['GET', '/utilities'],
  ['GET', '/utilities/1'],
  ['POST', '/utilities'],
  ['PUT', '/utilities/1'],
  ['DELETE', '/utilities/1'],
  ['GET', '/meters'],
  ['GET', '/meters/1'],
  ['POST', '/meters'],
  ['PUT', '/meters/1'],
  ['DELETE', '/meters/1'],
  ['GET', '/settings/shared-data/export'],
  ['POST', '/settings/shared-data/restore'],
  ['GET', '/settings/email'],
  ['PUT', '/settings/email'],
  ['POST', '/settings/email/test'],
  ['GET', '/unknown'],
] as const;

describe('API router', () => {
  let server: Server;
  let baseUrl: string;
  let db: DatabaseSync;
  let auth: AuthRepository;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    const clock = testClock('2026-10-14');
    auth = new AuthRepository(db, () => new Date().toISOString(), testProtection());
    const items = new ItemRepository(db, clock);
    const investments = new InvestmentRepository(db, clock.now);
    const documents = new DocumentRepository(db, clock.now, testProtection());
    const journal = new JournalRepository(db, clock.now);
    const maintenance = new MaintenanceRepository(db, clock.now);
    const meters = new MeterRepository(db, clock.now);
    const subscriptions = new SubscriptionRepository(db, clock.now);
    const utilities = new UtilityRepository(db, clock.now);
    const emailSettings = new EmailSettingsRepository(db, testProtection(), clock.now);
    const sharedData = new SharedDataService(db, clock.now, clock.today, testProtection());
    const app = express().use(
      '/api',
      createApiRouter({
        auth: () => auth,
        items: () => items,
        investments: () => investments,
        documents: () => documents,
        journal: () => journal,
        maintenance: () => maintenance,
        meters: () => meters,
        subscriptions: () => subscriptions,
        utilities: () => utilities,
        emailSettings: () => emailSettings,
        sharedData: () => sharedData,
        today: clock.today,
        allowRemoteSetup: false,
      }),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  afterEach(() => {
    server.close();
  });

  const send = (method: string, path: string, cookie?: string) =>
    fetch(baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body:
        method === 'GET' || method === 'DELETE'
          ? undefined
          : JSON.stringify({ name: 'Roof', purchaseDate: '2010-06-01' }),
    });

  const sessionCookie = (id: number) => `domusmea_session=${auth.createSession(id)}`;

  it('requires a session for every route except /auth', async () => {
    for (const [method, path] of PROTECTED_ROUTES) {
      const response = await send(method, path);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(await response.json()).toEqual({ error: 'unauthenticated' });
    }
    expect((await send('GET', '/auth/session')).status).toBe(200);
  });

  it('allows only the setup with the default credentials', async () => {
    const cookie = sessionCookie(1);
    for (const [method, path] of PROTECTED_ROUTES) {
      const response = await send(method, path, cookie);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(await response.json()).toEqual({ error: 'setup-required' });
    }
  });

  it('serves the API after the setup', async () => {
    auth.completeSetup(1, 'anna', await hashPassword('a long kitchen password'));
    const cookie = sessionCookie(1);
    expect((await send('POST', '/items', cookie)).status).toBe(201);
    expect((await send('GET', '/investments', cookie)).status).toBe(200);
    expect((await send('GET', '/users', cookie)).status).toBe(200);
    expect((await send('GET', '/documents', cookie)).status).toBe(200);
    expect((await send('GET', '/journal', cookie)).status).toBe(200);
    expect((await send('GET', '/maintenance', cookie)).status).toBe(200);
    expect((await send('GET', '/subscriptions', cookie)).status).toBe(200);
    expect((await send('GET', '/utilities', cookie)).status).toBe(200);
    expect((await send('GET', '/meters', cookie)).status).toBe(200);
    expect((await send('GET', '/settings/shared-data/export', cookie)).status).toBe(200);
    expect((await send('GET', '/settings/email', cookie)).status).toBe(200);
    expect((await send('GET', '/unknown', cookie)).status).toBe(404);
  });

  it('checks the permissions of the account role', async () => {
    auth.completeSetup(1, 'anna', await hashPassword('a long kitchen password'));
    db.exec(`INSERT INTO roles (id, name) VALUES (99, 'Custom');
      INSERT INTO role_permissions (role_id, permission) VALUES (99, 'items:read');
      UPDATE users SET role_id = 99;`);
    const cookie = sessionCookie(1);

    expect((await send('GET', '/items', cookie)).status).toBe(200);
    expect((await send('GET', '/investments', cookie)).status).toBe(200);
    for (const [method, path] of [
      ['POST', '/items'],
      ['DELETE', '/items/1'],
      ['POST', '/investments'],
      ['PUT', '/investments/1'],
      ['DELETE', '/investments/1'],
      ['POST', '/investments/1/contributions'],
      ['PUT', '/investments/1/contributions/1'],
      ['DELETE', '/investments/1/contributions/1'],
      ['GET', '/documents'],
      ['GET', '/journal'],
      ['GET', '/maintenance'],
      ['GET', '/subscriptions'],
      ['GET', '/utilities'],
      ['GET', '/meters'],
      ['GET', '/settings/shared-data/export'],
      ['GET', '/settings/email'],
      ['GET', '/users'],
      ['GET', '/account'],
    ]) {
      const response = await send(method, path, cookie);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(await response.json()).toEqual({ error: 'forbidden' });
    }
  });

  it('requires document read permission in addition to settings read for export', async () => {
    auth.completeSetup(1, 'anna', await hashPassword('a long kitchen password'));
    db.exec(`INSERT INTO roles (id, name) VALUES (97, 'Export');
      INSERT INTO role_permissions (role_id, permission) VALUES (97, 'settings:read');
      UPDATE users SET role_id = 97;`);
    const cookie = sessionCookie(1);

    expect((await send('GET', '/settings/shared-data/export', cookie)).status).toBe(403);
    db.exec("INSERT INTO role_permissions (role_id, permission) VALUES (97, 'documents:read')");
    expect((await send('GET', '/settings/shared-data/export', cookie)).status).toBe(200);
  });

  it('lets a finance:read role view utilities and meters but not change them', async () => {
    auth.completeSetup(1, 'anna', await hashPassword('a long kitchen password'));
    db.exec(`INSERT INTO roles (id, name) VALUES (98, 'Household');
      INSERT INTO role_permissions (role_id, permission) VALUES (98, 'finance:read');
      UPDATE users SET role_id = 98;`);
    const cookie = sessionCookie(1);

    expect((await send('GET', '/utilities', cookie)).status).toBe(200);
    expect((await send('GET', '/meters', cookie)).status).toBe(200);
    for (const [method, path] of [
      ['POST', '/utilities'],
      ['PUT', '/utilities/1'],
      ['DELETE', '/utilities/1'],
      ['POST', '/meters'],
      ['PUT', '/meters/1'],
      ['DELETE', '/meters/1'],
    ]) {
      const response = await send(method, path, cookie);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(await response.json()).toEqual({ error: 'forbidden' });
    }
  });
});
