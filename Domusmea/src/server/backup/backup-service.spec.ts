import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db';
import { InvalidBackupError } from './backup-crypto';
import { BackupService } from './backup-service';

const PASSPHRASE = 'a long backup passphrase';

describe('BackupService', () => {
  let db: DatabaseSync;
  let service: BackupService;

  beforeEach(() => {
    db = openDatabase(':memory:');
    service = new BackupService(db, () => '2026-11-01T10:20:30.000Z');
    insertItem(db, 1, 'Heat pump');
  });

  afterEach(() => db.close());

  it('restores a consistent encrypted snapshot', async () => {
    const backup = await service.createEncryptedBackup(PASSPHRASE);
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Changed');
    insertItem(db, 2, 'Added later');

    await service.restoreEncryptedBackup(backup, PASSPHRASE);

    expect(names(db)).toEqual(['Heat pump']);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('leaves current data unchanged after a wrong passphrase', async () => {
    const backup = await service.createEncryptedBackup(PASSPHRASE);
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Current data');

    await expect(
      service.restoreEncryptedBackup(backup, 'another long passphrase'),
    ).rejects.toBeInstanceOf(InvalidBackupError);
    expect(names(db)).toEqual(['Current data']);
  });

  it('rejects a non-Domusmea SQLite database without changing current data', async () => {
    const other = openDatabase(':memory:');
    other.exec('DROP TABLE items');
    const snapshot = await new BackupService(
      other,
      () => '2026-01-01T00:00:00.000Z',
    ).createEncryptedBackup(PASSPHRASE);
    other.close();
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Current data');

    await expect(service.restoreEncryptedBackup(snapshot, PASSPHRASE)).rejects.toBeInstanceOf(
      InvalidBackupError,
    );
    expect(names(db)).toEqual(['Current data']);
  });

  it('rejects broken foreign keys without changing current data', async () => {
    const other = openDatabase(':memory:');
    insertItem(other, 1, 'Source item');
    other.exec(`PRAGMA foreign_keys = OFF;
      INSERT INTO journal_entries (id, date, title, item_id, created_at, updated_at)
      VALUES (1, '2026-01-01', 'Broken', 999, 'x', 'x');`);
    const snapshot = await new BackupService(
      other,
      () => '2026-01-01T00:00:00.000Z',
    ).createEncryptedBackup(PASSPHRASE);
    other.close();
    db.prepare('UPDATE items SET name = ? WHERE id = 1').run('Current data');

    await expect(service.restoreEncryptedBackup(snapshot, PASSPHRASE)).rejects.toBeInstanceOf(
      InvalidBackupError,
    );
    expect(names(db)).toEqual(['Current data']);
  });

  it('adds format and timestamp to the portable export', () => {
    const exported = service.createExport({
      items: [],
      journal: [],
      subscriptions: [],
      utilities: [],
    });

    expect(exported).toEqual({
      format: 'domusmea-portable-data',
      version: 1,
      exportedAt: '2026-11-01T10:20:30.000Z',
      items: [],
      journal: [],
      subscriptions: [],
      utilities: [],
    });
    expect(JSON.stringify(exported)).not.toContain('password');
  });
});

function insertItem(db: DatabaseSync, id: number, name: string): void {
  db.prepare(
    `INSERT INTO items (id, name, purchase_date, created_at, updated_at)
     VALUES (?, ?, '2020-01-01', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run(id, name);
}

function names(db: DatabaseSync): string[] {
  return (
    db.prepare('SELECT name FROM items ORDER BY id').all() as unknown as { name: string }[]
  ).map((row) => row.name);
}
