import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_SIGN_INS, PERMISSIONS } from '../../shared/auth';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { AuthRepository, SESSION_IDLE_MS } from './auth-repository';
import { verifyPassword } from './passwords';

describe('AuthRepository', () => {
  let db: DatabaseSync;
  let now: number;
  let repository: AuthRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    now = Date.parse('2026-10-14T08:00:00.000Z');
    repository = new AuthRepository(db, () => new Date(now).toISOString(), testProtection());
  });

  const owner = () => repository.credentials('admin')!.account;

  it('creates the default account with the Owner role and every permission', async () => {
    const credentials = repository.credentials('ADMIN')!;
    expect(credentials.account).toEqual({
      id: 1,
      username: 'admin',
      role: 'Owner',
      permissions: [...PERMISSIONS],
      setupRequired: true,
      setupLocalOnly: true,
    });
    expect(await verifyPassword('admin', credentials.passwordHash)).toBe(true);
    expect(repository.decoyPasswordHash()).toBe(credentials.passwordHash);
    new AuthRepository(db, () => new Date(now).toISOString(), testProtection());
    expect(db.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 1 });
  });

  it('completes the setup once and ends the old sessions', () => {
    const token = repository.createSession(owner().id);

    const account = repository.completeSetup(1, 'anna', 'scrypt$new');
    expect(account).toMatchObject({ username: 'anna', setupRequired: false });
    expect(repository.credentials('admin')).toBeUndefined();
    expect(repository.credentials('Anna')?.passwordHash).toBe('scrypt$new');
    expect(repository.sessionAccount(token)).toBeUndefined();

    expect(repository.completeSetup(1, 'mallory', 'scrypt$other')).toBeUndefined();
    expect(repository.credentials('anna')?.passwordHash).toBe('scrypt$new');
  });

  it('keeps sessions while they are used and ends them after the idle time', () => {
    const token = repository.createSession(owner().id);
    expect(repository.sessionAccount(token)?.username).toBe('admin');
    expect(repository.sessionAccount('unknown')).toBeUndefined();

    now += SESSION_IDLE_MS - 1000;
    expect(repository.sessionAccount(token)).toBeDefined();
    now += SESSION_IDLE_MS - 1000;
    expect(repository.sessionAccount(token)).toBeDefined();
    now += SESSION_IDLE_MS + 1;
    expect(repository.sessionAccount(token)).toBeUndefined();

    const other = repository.createSession(owner().id);
    repository.deleteSession(other);
    expect(repository.sessionAccount(other)).toBeUndefined();
  });

  it('encrypts credentials, session verifiers and sign-in addresses in the raw database', () => {
    const token = repository.createSession(owner().id);
    repository.recordSignIn(owner().id, '192.0.2.1', '198.51.100.1');
    const user = db.prepare('SELECT username, username_lookup, password_hash FROM users').get() as {
      username: string;
      username_lookup: string;
      password_hash: string;
    };
    const session = db.prepare('SELECT token_hash, token_lookup FROM sessions').get() as {
      token_hash: string;
      token_lookup: string;
    };
    const signIn = db.prepare('SELECT address, forwarded_for FROM sign_ins').get() as {
      address: string;
      forwarded_for: string;
    };

    expect(user.username).toMatch(/^v1:/);
    expect(user.username).not.toContain('admin');
    expect(user.username_lookup).not.toContain('admin');
    expect(user.password_hash).toMatch(/^v1:/);
    expect(user.password_hash).not.toContain('scrypt');
    expect(session.token_hash).toMatch(/^v1:/);
    expect(session.token_hash).not.toContain(token);
    expect(session.token_lookup).not.toContain(token);
    expect(signIn.address).toMatch(/^v1:/);
    expect(signIn.address).not.toContain('192.0.2.1');
    expect(signIn.forwarded_for).toMatch(/^v1:/);
  });

  it('resets to the default credentials without touching other data', async () => {
    db.exec(
      `INSERT INTO items (name, purchase_date, created_at, updated_at) VALUES ('Roof', '2010-06-01', 'x', 'x')`,
    );
    repository.completeSetup(1, 'anna', 'scrypt$new');
    const token = repository.createSession(1);

    repository.resetToDefault();
    expect(repository.credentials('anna')).toBeUndefined();
    expect(await verifyPassword('admin', repository.credentials('admin')!.passwordHash)).toBe(true);
    expect(owner()).toMatchObject({ id: 1, setupRequired: true });
    expect(repository.sessionAccount(token)).toBeUndefined();
    expect(db.prepare('SELECT COUNT(*) AS count FROM items').get()).toEqual({ count: 1 });
  });

  it('gives an account only the permissions of its role', () => {
    db.exec(`INSERT INTO roles (id, name) VALUES (99, 'Custom');
      INSERT INTO role_permissions (role_id, permission) VALUES (99, 'items:read'), (99, 'unknown');
      UPDATE users SET role_id = 99;`);
    expect(owner()).toMatchObject({ role: 'Custom', permissions: ['items:read'] });
  });

  it('keeps the newest sign-ins per account', () => {
    for (let i = 0; i < MAX_SIGN_INS + 2; i++) {
      now += 1000;
      repository.recordSignIn(1, `192.0.2.${i}`, i === 0 ? null : '198.51.100.1');
    }
    const signIns = repository.recentSignIns(1);
    expect(signIns).toHaveLength(MAX_SIGN_INS);
    expect(signIns[0]).toEqual({
      at: new Date(now).toISOString(),
      address: `192.0.2.${MAX_SIGN_INS + 1}`,
      forwardedFor: '198.51.100.1',
    });
    expect(signIns.at(-1)?.address).toBe('192.0.2.2');
  });

  it('encrypts existing session verifiers without invalidating the session', () => {
    const token = 'existing session token';
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const nowIso = new Date(now).toISOString();
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at)
       VALUES (?, 1, ?, ?)`,
    ).run(tokenHash, nowIso, nowIso);

    const migrated = new AuthRepository(db, () => new Date(now).toISOString(), testProtection());
    expect(migrated.sessionAccount(token)?.username).toBe('admin');
    const row = db.prepare('SELECT token_hash, token_lookup FROM sessions').get() as {
      token_hash: string;
      token_lookup: string;
    };
    expect(row.token_hash).toMatch(/^v1:/);
    expect(row.token_lookup).toBeTruthy();
  });

  it('manages multiple users with independent sessions and shared roles', () => {
    const memberRole = repository.listRoles().find((role) => role.name === 'Member')!;
    const viewerRole = repository.listRoles().find((role) => role.name === 'Viewer')!;
    const member = repository.createUser('ben', 'scrypt$ben', memberRole.id);

    expect(member).toMatchObject({ username: 'ben', role: 'Member', setupRequired: true });
    expect(repository.credentials('BEN')?.account.setupLocalOnly).toBe(false);
    expect(repository.listUsers().map((user) => user.username)).toEqual(['admin', 'ben']);
    expect(() => repository.createUser('BEN', 'scrypt$other', memberRole.id)).toThrow(
      'already in use',
    );

    const token = repository.createSession(member.id);
    expect(repository.sessionAccount(token)?.username).toBe('ben');
    expect(repository.updateUserRole(member.id, viewerRole.id)?.role).toBe('Viewer');
    expect(repository.deleteUser(member.id)).toBe(true);
    expect(repository.sessionAccount(token)).toBeUndefined();
    expect(repository.credentials('admin')).toBeDefined();
  });

  it('encrypts existing plaintext credentials during repository initialization', () => {
    db.prepare(
      `INSERT INTO users (username, password_hash, role_id, must_change_credentials, created_at, updated_at)
       VALUES ('plain', 'scrypt$plain', 2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    ).run();

    const migrated = new AuthRepository(db, () => new Date(now).toISOString(), testProtection());
    expect(migrated.credentials('plain')?.passwordHash).toBe('scrypt$plain');
    const row = db.prepare('SELECT username, password_hash FROM users WHERE role_id = 2').get() as {
      username: string;
      password_hash: string;
    };
    expect(row.username).toMatch(/^v1:/);
    expect(row.password_hash).toMatch(/^v1:/);
  });

  it('changes the password and replaces every session with a new one', () => {
    const current = repository.createSession(1);
    const other = repository.createSession(1);
    const renewed = repository.changePassword(1, 'scrypt$changed');
    expect(repository.passwordHash(1)).toBe('scrypt$changed');
    expect(repository.sessionAccount(current)).toBeUndefined();
    expect(repository.sessionAccount(other)).toBeUndefined();
    expect(repository.sessionAccount(renewed)).toBeDefined();

    repository.deleteSessionsOf(1);
    expect(repository.sessionAccount(renewed)).toBeUndefined();
  });
});
