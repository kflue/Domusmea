import express from 'express';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { AuthRepository } from '../auth/auth-repository';
import { hashPassword } from '../auth/passwords';
import { createUsersRouter } from './users-router';

describe('users router', () => {
  let server: Server;
  let baseUrl: string;
  let repository: AuthRepository;
  let db: DatabaseSync;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    repository = new AuthRepository(db, () => '2026-11-01T10:00:00.000Z', testProtection());
    repository.completeSetup(1, 'anna', await hashPassword('a long kitchen password'));
    const app = express();
    app.use((_req, res, next) => {
      res.locals['account'] = { id: 1 };
      next();
    });
    app.use(
      '/api/users',
      createUsersRouter(() => repository),
    );
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/users`;
  });

  afterEach(() => server.close());

  const send = (method: string, path: string, body?: unknown) =>
    fetch(baseUrl + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const roleId = (name: string) => repository.listRoles().find((role) => role.name === name)!.id;

  it('lists users and roles and creates a member with encrypted credentials', async () => {
    const initial = await (await send('GET', '')).json();
    expect(initial.users).toHaveLength(1);
    expect(initial.roles.map((role: { name: string }) => role.name)).toEqual([
      'Owner',
      'Member',
      'Viewer',
    ]);

    const response = await send('POST', '', {
      username: 'ben',
      password: 'a temporary password',
      roleId: roleId('Member'),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      username: 'ben',
      role: 'Member',
      setupRequired: true,
    });
    expect(repository.credentials('ben')?.account.setupLocalOnly).toBe(false);
  });

  it('rejects duplicate usernames, unknown roles and invalid input', async () => {
    const duplicate = await send('POST', '', {
      username: 'ANNA',
      password: 'a temporary password',
      roleId: roleId('Member'),
    });
    expect(duplicate.status).toBe(400);
    expect((await duplicate.json()).fields).toHaveProperty('username');

    const role = await send('POST', '', {
      username: 'ben',
      password: 'a temporary password',
      roleId: 999,
    });
    expect(role.status).toBe(400);
    expect((await role.json()).fields).toHaveProperty('roleId');

    const weak = await send('POST', '', {
      username: 'ben',
      password: 'short',
      roleId: roleId('Member'),
    });
    expect(weak.status).toBe(400);
  });

  it('changes roles and deletes users without deleting shared data', async () => {
    const member = repository.createUser('ben', 'scrypt$ben', roleId('Member'));
    repository.createUser('emma', 'scrypt$emma', roleId('Viewer'));
    db.prepare(
      "INSERT INTO items (name, purchase_date, created_at, updated_at) VALUES ('Roof', '2020-01-01', 'x', 'x')",
    ).run();

    const changed = await send('PUT', `/${member.id}/role`, { roleId: roleId('Viewer') });
    expect(changed.status).toBe(200);
    expect((await changed.json()).role).toBe('Viewer');

    const removed = await send('DELETE', `/${member.id}`);
    expect(removed.status).toBe(204);
    expect(repository.getUser(member.id)).toBeUndefined();
    expect(db.prepare('SELECT COUNT(*) AS count FROM items').get()).toEqual({ count: 1 });
  });

  it('prevents self-lockout and invalid role changes', async () => {
    const ownRole = await send('PUT', '/1/role', { roleId: roleId('Viewer') });
    expect(ownRole.status).toBe(409);
    expect(await ownRole.json()).toEqual({ error: 'own-role' });

    const ownDelete = await send('DELETE', '/1');
    expect(ownDelete.status).toBe(409);
    expect(await ownDelete.json()).toEqual({ error: 'own-account' });
  });
});
