import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PASSWORD,
  DEFAULT_USERNAME,
  MAX_SIGN_INS,
  Permission,
  PERMISSIONS,
  RoleSummary,
  SessionUser,
  SignIn,
  UserSummary,
} from '../../shared/auth';
import { FieldProtection } from '../crypto/data-protection';
import { hashPasswordSync } from './passwords';

export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60_000;

export interface Account extends SessionUser {
  id: number;
  setupLocalOnly: boolean;
}

interface AccountRow {
  id: number;
  username: string;
  username_lookup: string;
  password_hash: string;
  must_change_credentials: number;
  role_id: number;
  role: string;
  setup_local_only: number;
}

interface SessionRow extends AccountRow {
  token_lookup: string;
  last_seen_at: string;
}

interface UserRow {
  id: number;
  username: string;
  username_lookup: string;
  role_id: number;
  role: string;
  must_change_credentials: number;
  created_at: string;
}

const ACCOUNT_COLUMNS = `users.id, users.username, users.username_lookup, users.password_hash,
  users.must_change_credentials, users.role_id, roles.name AS role, users.setup_local_only`;
const USER_COLUMNS = `users.id, users.username, users.username_lookup, users.role_id,
  roles.name AS role, users.must_change_credentials, users.created_at`;

export class DuplicateUsernameError extends Error {}

export class AuthRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
    private readonly protection: FieldProtection,
  ) {
    this.migrateSensitiveData();
    this.createDefaultAccountIfNone();
  }

  credentials(username: string): { account: Account; passwordHash: string } | undefined {
    const row = this.db
      .prepare(
        `SELECT ${ACCOUNT_COLUMNS} FROM users JOIN roles ON roles.id = users.role_id
         WHERE users.username_lookup = ?`,
      )
      .get(this.protection.blindIndex(normalizeUsername(username))) as AccountRow | undefined;
    return (
      row && {
        account: this.toAccount(row),
        passwordHash: this.protection.decrypt(
          row.password_hash,
          passwordContext(row.username_lookup),
        ),
      }
    );
  }

  completeSetup(id: number, username: string, passwordHash: string): Account | undefined {
    const changed = this.transaction(() => {
      this.assertUsernameAvailable(username, id);
      const fields = this.userFields(username, passwordHash);
      const { changes } = this.db
        .prepare(
          `UPDATE users SET username = :username, username_lookup = :lookup,
             password_hash = :passwordHash, must_change_credentials = 0, setup_local_only = 0,
             updated_at = :now
           WHERE id = :id AND must_change_credentials = 1`,
        )
        .run({ ...fields, id, now: this.now() });
      if (changes === 0) {
        return false;
      }
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      return true;
    });
    return changed ? this.credentials(username)?.account : undefined;
  }

  listUsers(): UserSummary[] {
    const rows = this.db
      .prepare(
        `SELECT ${USER_COLUMNS} FROM users JOIN roles ON roles.id = users.role_id
         ORDER BY users.created_at, users.id`,
      )
      .all() as unknown as UserRow[];
    return rows.map((row) => this.toUserSummary(row));
  }

  getUser(id: number): UserSummary | undefined {
    const row = this.db
      .prepare(
        `SELECT ${USER_COLUMNS} FROM users JOIN roles ON roles.id = users.role_id
         WHERE users.id = ?`,
      )
      .get(id) as UserRow | undefined;
    return row && this.toUserSummary(row);
  }

  listRoles(): RoleSummary[] {
    return this.db
      .prepare('SELECT id, name FROM roles ORDER BY id')
      .all()
      .map((row) => {
        const role = row as unknown as RoleSummary;
        return { id: role.id, name: role.name };
      });
  }

  createUser(username: string, passwordHash: string, roleId: number): UserSummary {
    const id = this.transaction(() => {
      this.assertRole(roleId);
      this.assertUsernameAvailable(username);
      const fields = this.userFields(username, passwordHash);
      const now = this.now();
      return Number(
        this.db
          .prepare(
            `INSERT INTO users (username, username_lookup, password_hash, role_id,
               must_change_credentials, setup_local_only, created_at, updated_at)
             VALUES (:username, :lookup, :passwordHash, :roleId, 1, 0, :now, :now)`,
          )
          .run({ ...fields, roleId, now }).lastInsertRowid,
      );
    });
    return this.getUser(id) as UserSummary;
  }

  updateUserRole(id: number, roleId: number): UserSummary | undefined {
    const changed = this.transaction(() => {
      this.assertRole(roleId);
      return this.db
        .prepare('UPDATE users SET role_id = ?, updated_at = ? WHERE id = ?')
        .run(roleId, this.now(), id).changes;
    });
    return changed ? this.getUser(id) : undefined;
  }

  deleteUser(id: number): boolean {
    return this.db.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;
  }

  countOwners(): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM users JOIN roles ON roles.id = users.role_id WHERE roles.name = 'Owner'",
      )
      .get() as { count: number };
    return row.count;
  }

  resetToDefault(): void {
    this.transaction(() => {
      const owner = this.db
        .prepare(
          "SELECT users.id FROM users JOIN roles ON roles.id = users.role_id WHERE roles.name = 'Owner' ORDER BY users.id LIMIT 1",
        )
        .get() as { id: number } | undefined;
      this.db.exec('DELETE FROM sessions');
      if (!owner) {
        this.createDefaultAccountIfNone();
        return;
      }
      this.assertUsernameAvailable(DEFAULT_USERNAME, owner.id);
      const fields = this.userFields(DEFAULT_USERNAME, hashPasswordSync(DEFAULT_PASSWORD));
      this.db
        .prepare(
          `UPDATE users SET username = :username, username_lookup = :lookup,
             password_hash = :passwordHash, must_change_credentials = 1, setup_local_only = 1,
             updated_at = :now WHERE id = :id`,
        )
        .run({ ...fields, id: owner.id, now: this.now() });
    });
  }

  createSession(id: number): string {
    this.db.prepare('DELETE FROM sessions WHERE last_seen_at < ?').run(this.idleCutoff());
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const lookup = this.protection.blindIndex(tokenHash);
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, token_lookup, user_id, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(this.protection.encrypt(tokenHash, sessionContext(lookup)), lookup, id, now, now);
    return token;
  }

  sessionAccount(token: string): Account | undefined {
    const lookup = this.protection.blindIndex(hashToken(token));
    const row = this.db
      .prepare(
        `SELECT ${ACCOUNT_COLUMNS}, sessions.token_lookup, sessions.last_seen_at
         FROM sessions
           JOIN users ON users.id = sessions.user_id
           JOIN roles ON roles.id = users.role_id
         WHERE sessions.token_lookup = ? AND sessions.last_seen_at >= ?`,
      )
      .get(lookup, this.idleCutoff()) as SessionRow | undefined;
    if (!row) {
      return undefined;
    }
    const now = this.now();
    if (Date.parse(now) - Date.parse(row.last_seen_at) >= TOUCH_INTERVAL_MS) {
      this.db
        .prepare('UPDATE sessions SET last_seen_at = ? WHERE token_lookup = ?')
        .run(now, row.token_lookup);
    }
    return this.toAccount(row);
  }

  deleteSession(token: string): void {
    this.db
      .prepare('DELETE FROM sessions WHERE token_lookup = ?')
      .run(this.protection.blindIndex(hashToken(token)));
  }

  deleteSessionsOf(id: number): void {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  passwordHash(id: number): string | undefined {
    const row = this.db
      .prepare('SELECT username_lookup, password_hash FROM users WHERE id = ?')
      .get(id) as { username_lookup: string; password_hash: string } | undefined;
    return row
      ? this.protection.decrypt(row.password_hash, passwordContext(row.username_lookup))
      : undefined;
  }

  changePassword(id: number, passwordHash: string): string {
    return this.transaction(() => {
      const row = this.db.prepare('SELECT username_lookup FROM users WHERE id = ?').get(id) as {
        username_lookup: string;
      };
      this.db
        .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(
          this.protection.encrypt(passwordHash, passwordContext(row.username_lookup)),
          this.now(),
          id,
        );
      this.deleteSessionsOf(id);
      return this.createSession(id);
    });
  }

  recordSignIn(id: number, address: string, forwardedFor: string | null): void {
    this.transaction(() => {
      const now = this.now();
      const context = `sign_ins:${id}:${now}`;
      this.db
        .prepare(
          `INSERT INTO sign_ins (user_id, signed_in_at, address, forwarded_for)
           VALUES (?, ?, ?, ?)`,
        )
        .run(
          id,
          now,
          this.protection.encrypt(address, `${context}:address`),
          forwardedFor === null
            ? null
            : this.protection.encrypt(forwardedFor, `${context}:forwarded_for`),
        );
      this.db
        .prepare(
          `DELETE FROM sign_ins WHERE user_id = ? AND id NOT IN
             (SELECT id FROM sign_ins WHERE user_id = ? ORDER BY id DESC LIMIT ?)`,
        )
        .run(id, id, MAX_SIGN_INS);
    });
  }

  recentSignIns(id: number): SignIn[] {
    const rows = this.db
      .prepare(
        `SELECT id, user_id, signed_in_at, address, forwarded_for FROM sign_ins
         WHERE user_id = ? ORDER BY id DESC`,
      )
      .all(id) as unknown as {
      id: number;
      user_id: number;
      signed_in_at: string;
      address: string;
      forwarded_for: string | null;
    }[];
    return rows.map((row) => {
      const context = `sign_ins:${row.user_id}:${row.signed_in_at}`;
      return {
        at: row.signed_in_at,
        address: this.protection.decrypt(row.address, `${context}:address`),
        forwardedFor:
          row.forwarded_for === null
            ? null
            : this.protection.decrypt(row.forwarded_for, `${context}:forwarded_for`),
      };
    });
  }

  decoyPasswordHash(): string {
    const row = this.db
      .prepare('SELECT username_lookup, password_hash FROM users ORDER BY id LIMIT 1')
      .get() as { username_lookup: string; password_hash: string };
    return this.protection.decrypt(row.password_hash, passwordContext(row.username_lookup));
  }

  private migrateSensitiveData(): void {
    this.transaction(() => {
      const users = this.db
        .prepare('SELECT id, username, username_lookup, password_hash FROM users')
        .all() as unknown as {
        id: number;
        username: string;
        username_lookup: string | null;
        password_hash: string;
      }[];
      const updateUser = this.db.prepare(
        'UPDATE users SET username = ?, username_lookup = ?, password_hash = ? WHERE id = ?',
      );
      for (const row of users) {
        if (row.username_lookup && isEncrypted(row.username) && isEncrypted(row.password_hash)) {
          continue;
        }
        if (!row.username_lookup && isEncrypted(row.username)) {
          throw new Error('An encrypted username has no lookup index.');
        }
        const lookup =
          row.username_lookup ?? this.protection.blindIndex(normalizeUsername(row.username));
        updateUser.run(
          isEncrypted(row.username)
            ? row.username
            : this.protection.encrypt(row.username, usernameContext(lookup)),
          lookup,
          isEncrypted(row.password_hash)
            ? row.password_hash
            : this.protection.encrypt(row.password_hash, passwordContext(lookup)),
          row.id,
        );
      }

      const sessions = this.db
        .prepare('SELECT rowid AS row_id, token_hash, token_lookup FROM sessions')
        .all() as unknown as {
        row_id: number;
        token_hash: string;
        token_lookup: string | null;
      }[];
      const updateSession = this.db.prepare(
        'UPDATE sessions SET token_hash = ?, token_lookup = ? WHERE rowid = ?',
      );
      for (const row of sessions) {
        if (row.token_lookup && isEncrypted(row.token_hash)) {
          continue;
        }
        const lookup = this.protection.blindIndex(row.token_hash);
        updateSession.run(
          this.protection.encrypt(row.token_hash, sessionContext(lookup)),
          lookup,
          row.row_id,
        );
      }

      const signIns = this.db
        .prepare('SELECT id, user_id, signed_in_at, address, forwarded_for FROM sign_ins')
        .all() as unknown as {
        id: number;
        user_id: number;
        signed_in_at: string;
        address: string;
        forwarded_for: string | null;
      }[];
      const updateSignIn = this.db.prepare(
        'UPDATE sign_ins SET address = ?, forwarded_for = ? WHERE id = ?',
      );
      for (const row of signIns) {
        const context = `sign_ins:${row.user_id}:${row.signed_in_at}`;
        updateSignIn.run(
          isEncrypted(row.address)
            ? row.address
            : this.protection.encrypt(row.address, `${context}:address`),
          row.forwarded_for === null || isEncrypted(row.forwarded_for)
            ? row.forwarded_for
            : this.protection.encrypt(row.forwarded_for, `${context}:forwarded_for`),
          row.id,
        );
      }
    });
  }

  private createDefaultAccountIfNone(): void {
    if (this.db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      return;
    }
    const fields = this.userFields(DEFAULT_USERNAME, hashPasswordSync(DEFAULT_PASSWORD));
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO users (username, username_lookup, password_hash, role_id,
           must_change_credentials, setup_local_only, created_at, updated_at)
         SELECT :username, :lookup, :passwordHash, id, 1, 1, :now, :now
         FROM roles WHERE name = 'Owner'`,
      )
      .run({ ...fields, now });
  }

  private userFields(username: string, passwordHash: string) {
    const normalized = normalizeUsername(username);
    const lookup = this.protection.blindIndex(normalized);
    return {
      username: this.protection.encrypt(username.trim(), usernameContext(lookup)),
      lookup,
      passwordHash: this.protection.encrypt(passwordHash, passwordContext(lookup)),
    };
  }

  private assertUsernameAvailable(username: string, excludeId?: number): void {
    const row = this.db
      .prepare('SELECT id FROM users WHERE username_lookup = ?')
      .get(this.protection.blindIndex(normalizeUsername(username))) as { id: number } | undefined;
    if (row && row.id !== excludeId) {
      throw new DuplicateUsernameError('The username is already in use.');
    }
  }

  private assertRole(roleId: number): void {
    if (!this.db.prepare('SELECT 1 FROM roles WHERE id = ?').get(roleId)) {
      throw new Error('Unknown role.');
    }
  }

  private toAccount(row: AccountRow): Account {
    const granted = new Set(
      (
        this.db
          .prepare('SELECT permission FROM role_permissions WHERE role_id = ?')
          .all(row.role_id) as { permission: string }[]
      ).map(({ permission }) => permission),
    );
    return {
      id: row.id,
      username: this.protection.decrypt(row.username, usernameContext(row.username_lookup)),
      role: row.role,
      permissions: PERMISSIONS.filter((permission: Permission) => granted.has(permission)),
      setupRequired: row.must_change_credentials === 1,
      setupLocalOnly: row.setup_local_only === 1,
    };
  }

  private toUserSummary(row: UserRow): UserSummary {
    return {
      id: row.id,
      username: this.protection.decrypt(row.username, usernameContext(row.username_lookup)),
      roleId: row.role_id,
      role: row.role,
      setupRequired: row.must_change_credentials === 1,
      createdAt: row.created_at,
    };
  }

  private idleCutoff(): string {
    return new Date(Date.parse(this.now()) - SESSION_IDLE_MS).toISOString();
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function usernameContext(lookup: string): string {
  return `users:${lookup}:username`;
}

function passwordContext(lookup: string): string {
  return `users:${lookup}:password_hash`;
}

function sessionContext(lookup: string): string {
  return `sessions:${lookup}:token_hash`;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isEncrypted(value: string): boolean {
  return value.startsWith('v1:');
}
