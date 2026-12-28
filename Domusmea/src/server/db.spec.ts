import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate } from './db';

describe('migration 8: repairs only, purchase date required (ADR 0017)', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db, 7);
    db.exec(`
      INSERT INTO items (id, name, category, purchase_date, cost_rappen, created_at, updated_at)
      VALUES (1, 'Heat pump', 'building-part', '2026-03-10', 1200000, '2026-03-11T08:00:00Z', 'x'),
             (2, 'Old fridge', NULL, NULL, NULL, '2024-05-02T09:30:00Z', 'x');
      INSERT INTO items (id, name, warranty_expires, created_at, updated_at)
      VALUES (3, 'Old oven', '2019-01-31', '2024-05-02T09:30:00Z', 'x');
      INSERT INTO journal_entries (id, date, kind, title, cost_rappen, item_id, created_at, updated_at)
      VALUES (1, '2026-04-01', 'repair', 'Pump serviced', 30000, 1, 'x', 'x'),
             (2, '2026-03-10', 'investment', 'Heat pump installed', 1200000, 1, 'x', 'x');`);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('deletes investments, drops the kind column and keeps the item links', () => {
    migrate(db);

    const columns = db.prepare('PRAGMA table_info(journal_entries)').all() as { name: string }[];
    expect(columns.map((column) => column.name)).not.toContain('kind');
    expect(db.prepare('SELECT id, item_id FROM journal_entries').all()).toEqual([
      { id: 1, item_id: 1 },
    ]);
  });

  it('fills a missing purchase date with the entry date, at most the warranty expiry', () => {
    migrate(db);

    expect(db.prepare('SELECT id, purchase_date FROM items WHERE id > 1').all()).toEqual([
      { id: 2, purchase_date: '2024-05-02' },
      { id: 3, purchase_date: '2019-01-31' },
    ]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/2 item\(s\).*ids 2, 3$/));
    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('Old'));
    expect(() =>
      db.exec(`INSERT INTO items (name, created_at, updated_at) VALUES ('No date', 'x', 'x')`),
    ).toThrow(/NOT NULL/);
  });

  it('keeps foreign keys enforced afterwards', () => {
    migrate(db);

    db.exec('DELETE FROM items WHERE id = 1');
    expect(db.prepare('SELECT item_id FROM journal_entries WHERE id = 1').get()).toEqual({
      item_id: null,
    });
  });
});

describe('migration 10: encrypted house-file documents (ADR 0020)', () => {
  it('adds document links and derives document permissions from item permissions', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 9);
    db.exec(`INSERT INTO roles (id, name) VALUES (99, 'Custom');
      INSERT INTO role_permissions (role_id, permission) VALUES (99, 'items:read');`);

    migrate(db, 10);

    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 10 });
    expect(
      db
        .prepare(
          `SELECT role_id, permission FROM role_permissions
           WHERE permission LIKE 'documents:%' ORDER BY role_id, permission`,
        )
        .all(),
    ).toEqual([
      { role_id: 1, permission: 'documents:read' },
      { role_id: 1, permission: 'documents:write' },
      { role_id: 2, permission: 'documents:read' },
      { role_id: 2, permission: 'documents:write' },
      { role_id: 3, permission: 'documents:read' },
      { role_id: 99, permission: 'documents:read' },
    ]);
    expect(db.prepare('PRAGMA table_info(documents)').all()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'content', type: 'BLOB' }),
        expect.objectContaining({ name: 'name', type: 'TEXT' }),
      ]),
    );
    db.close();
  });
});

describe('migration 11: recurring maintenance planner (ADR 0021)', () => {
  it('adds recurring tasks, derives permissions and preserves tasks when items are deleted', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 10);
    db.exec(`INSERT INTO roles (id, name) VALUES (99, 'Custom');
      INSERT INTO role_permissions (role_id, permission) VALUES
        (99, 'journal:read'), (99, 'journal:write');
      INSERT INTO items (id, name, purchase_date, created_at, updated_at)
        VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x');`);

    migrate(db, 11);

    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 11 });
    expect(
      db
        .prepare(
          `SELECT role_id, permission FROM role_permissions
           WHERE permission LIKE 'maintenance:%' ORDER BY role_id, permission`,
        )
        .all(),
    ).toEqual([
      { role_id: 1, permission: 'maintenance:read' },
      { role_id: 1, permission: 'maintenance:write' },
      { role_id: 2, permission: 'maintenance:read' },
      { role_id: 2, permission: 'maintenance:write' },
      { role_id: 3, permission: 'maintenance:read' },
      { role_id: 99, permission: 'maintenance:read' },
      { role_id: 99, permission: 'maintenance:write' },
    ]);
    db.exec(`INSERT INTO maintenance_tasks
      (id, title, item_id, interval_months, next_due_date, active, created_at, updated_at)
      VALUES (1, 'Service', 1, 12, '2027-01-01', 1, 'x', 'x')`);
    expect(() =>
      db.exec(`INSERT INTO maintenance_tasks
        (title, interval_months, next_due_date, active, created_at, updated_at)
        VALUES ('Invalid', 0, '2027-01-01', 1, 'x', 'x')`),
    ).toThrow(/CHECK/);
    db.exec('DELETE FROM items WHERE id = 1');
    expect(db.prepare('SELECT item_id FROM maintenance_tasks WHERE id = 1').get()).toEqual({
      item_id: null,
    });
    db.close();
  });
});

describe('migration 12: meter readings and consumption insights (ADR 0022)', () => {
  it('adds validated readings with one reading per commodity and date', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 11);

    migrate(db, 12);

    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 12 });
    expect(db.prepare('PRAGMA table_info(meter_readings)').all()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'commodity', type: 'TEXT' }),
        expect.objectContaining({ name: 'value_milli', type: 'INTEGER' }),
        expect.objectContaining({ name: 'read_date', type: 'TEXT' }),
      ]),
    );
    db.exec(`INSERT INTO meter_readings
      (id, commodity, value_milli, read_date, created_at, updated_at)
      VALUES (1, 'electricity', 1000, '2026-01-01', 'x', 'x'),
             (2, 'water', 2000, '2026-01-01', 'x', 'x')`);
    expect(() =>
      db.exec(`INSERT INTO meter_readings
        (commodity, value_milli, read_date, created_at, updated_at)
        VALUES ('electricity', 1001, '2026-01-01', 'x', 'x')`),
    ).toThrow(/UNIQUE/);
    expect(() =>
      db.exec(`INSERT INTO meter_readings
        (commodity, value_milli, read_date, created_at, updated_at)
        VALUES ('garbage', 1000, '2026-01-02', 'x', 'x')`),
    ).toThrow(/CHECK/);
    expect(() =>
      db.exec(`INSERT INTO meter_readings
        (commodity, value_milli, read_date, created_at, updated_at)
        VALUES ('electricity', -1, '2026-01-02', 'x', 'x')`),
    ).toThrow(/CHECK/);
    db.close();
  });
});

describe('migration 13: investment goals and reserve contributions (ADR 0023)', () => {
  it('adds validated goals, item links and cascading contributions', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 12);
    db.exec(`INSERT INTO items (id, name, purchase_date, created_at, updated_at)
      VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')`);

    migrate(db, 13);

    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 13 });
    db.exec(`INSERT INTO investment_goals
        (id, title, item_id, target_date, estimated_cost_rappen, created_at, updated_at)
        VALUES (1, 'Replace heat pump', 1, '2027-12-31', 120000, 'x', 'x');
      INSERT INTO reserve_contributions
        (id, goal_id, amount_rappen, contribution_date, created_at, updated_at)
        VALUES (1, 1, 20000, '2026-01-01', 'x', 'x')`);
    expect(() =>
      db.exec(`INSERT INTO investment_goals
        (title, target_date, estimated_cost_rappen, created_at, updated_at)
        VALUES ('Invalid', '2027-01-01', 0, 'x', 'x')`),
    ).toThrow(/CHECK/);
    expect(() =>
      db.exec(`INSERT INTO reserve_contributions
        (goal_id, amount_rappen, contribution_date, created_at, updated_at)
        VALUES (1, 0, '2026-01-01', 'x', 'x')`),
    ).toThrow(/CHECK/);
    db.exec('DELETE FROM items WHERE id = 1');
    expect(db.prepare('SELECT item_id FROM investment_goals WHERE id = 1').get()).toEqual({
      item_id: null,
    });
    db.exec('DELETE FROM investment_goals WHERE id = 1');
    expect(db.prepare('SELECT COUNT(*) AS count FROM reserve_contributions').get()).toEqual({
      count: 0,
    });
    db.close();
  });
});

describe('migration 9: field protection and shared access (ADR 0019)', () => {
  it('adds lookup columns, marks the default setup and seeds shared roles', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 8);
    db.exec(
      `INSERT INTO users (username, password_hash, role_id, must_change_credentials, created_at, updated_at)
       VALUES ('admin', 'scrypt$admin', 1, 1, 'x', 'x')`,
    );

    migrate(db);

    const userColumns = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
    const sessionColumns = db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[];
    expect(userColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['username_lookup', 'setup_local_only']),
    );
    expect(sessionColumns.map((column) => column.name)).toContain('token_lookup');
    expect(db.prepare('SELECT setup_local_only FROM users').get()).toEqual({ setup_local_only: 1 });
    expect(db.prepare('SELECT name FROM roles ORDER BY id').all()).toEqual([
      { name: 'Owner' },
      { name: 'Member' },
      { name: 'Viewer' },
    ]);
    expect(
      db
        .prepare(
          "SELECT permission FROM role_permissions WHERE role_id = 1 AND permission = 'users:manage'",
        )
        .get(),
    ).toEqual({ permission: 'users:manage' });
    db.close();
  });
});
