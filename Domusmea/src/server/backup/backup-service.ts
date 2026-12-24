import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MAX_BACKUP_BYTES, PortableCollections, PortableData } from '../../shared/backup';
import { migrate } from '../db';
import { decryptBackup, encryptBackup, InvalidBackupError } from './backup-crypto';

const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'ascii');

export class BackupTooLargeError extends Error {}

interface TableSchema {
  name: string;
  columns: string[];
}

export class BackupService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
  ) {}

  async createEncryptedBackup(passphrase: string): Promise<Buffer> {
    const directory = mkdtempSync(join(tmpdir(), 'domusmea-backup-'));
    const path = join(directory, 'snapshot.db');
    try {
      this.db.prepare('VACUUM INTO ?').run(path);
      if (statSync(path).size > MAX_BACKUP_BYTES) {
        throw new BackupTooLargeError('The database is too large for a download backup.');
      }
      const encrypted = await encryptBackup(readFileSync(path), passphrase);
      if (encrypted.length > MAX_BACKUP_BYTES) {
        throw new BackupTooLargeError('The encrypted backup is too large.');
      }
      return encrypted;
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  async restoreEncryptedBackup(encrypted: Buffer, passphrase: string): Promise<void> {
    if (encrypted.length > MAX_BACKUP_BYTES) {
      throw new BackupTooLargeError('The encrypted backup is too large.');
    }
    const plaintext = await decryptBackup(encrypted, passphrase);
    if (
      plaintext.length > MAX_BACKUP_BYTES ||
      plaintext.length < SQLITE_HEADER.length ||
      !plaintext.subarray(0, SQLITE_HEADER.length).equals(SQLITE_HEADER)
    ) {
      throw new InvalidBackupError('The decrypted file is not a SQLite database.');
    }
    const directory = mkdtempSync(join(tmpdir(), 'domusmea-restore-'));
    const path = join(directory, 'restore.db');
    try {
      writeFileSync(path, plaintext, { mode: 0o600 });
      this.validateSnapshot(path);
      this.replaceFromSnapshot(path);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  createExport(collections: PortableCollections): PortableData {
    return {
      format: 'domusmea-portable-data',
      version: 1,
      exportedAt: this.now(),
      ...collections,
    };
  }

  private validateSnapshot(path: string): void {
    let source: DatabaseSync | undefined;
    try {
      source = new DatabaseSync(path);
      source.exec('PRAGMA foreign_keys = ON');
      migrate(source);
      const integrity = source.prepare('PRAGMA integrity_check').get() as {
        integrity_check: string;
      };
      if (integrity.integrity_check !== 'ok') {
        throw new InvalidBackupError('The backup fails the SQLite integrity check.');
      }
      if (source.prepare('PRAGMA foreign_key_check').all().length) {
        throw new InvalidBackupError('The backup contains broken foreign keys.');
      }
      if (JSON.stringify(schemaOf(source)) !== JSON.stringify(schemaOf(this.db))) {
        throw new InvalidBackupError('The backup schema does not match this Domusmea version.');
      }
    } catch (error) {
      if (error instanceof InvalidBackupError) {
        throw error;
      }
      throw new InvalidBackupError('The backup could not be read as a Domusmea database.', {
        cause: error,
      });
    } finally {
      source?.close();
    }
  }

  private replaceFromSnapshot(path: string): void {
    const tables = schemaOf(this.db);
    let attached = false;
    let transaction = false;
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      this.db.prepare('ATTACH DATABASE ? AS backup_source').run(path);
      attached = true;
      this.db.exec('BEGIN');
      transaction = true;
      for (const table of tables) {
        this.db.exec(`DELETE FROM main.${quoteIdentifier(table.name)}`);
      }
      for (const table of tables) {
        const name = quoteIdentifier(table.name);
        const columns = table.columns.map(quoteIdentifier).join(', ');
        this.db.exec(
          `INSERT INTO main.${name} (${columns}) SELECT ${columns} FROM backup_source.${name}`,
        );
      }
      if (this.db.prepare('PRAGMA main.foreign_key_check').all().length) {
        throw new InvalidBackupError('The backup contains broken foreign keys.');
      }
      this.db.exec('COMMIT');
      transaction = false;
    } catch (error) {
      if (transaction) {
        this.db.exec('ROLLBACK');
      }
      if (error instanceof InvalidBackupError) {
        throw error;
      }
      throw new InvalidBackupError('The backup data could not be restored.', { cause: error });
    } finally {
      if (attached) {
        this.db.exec('DETACH DATABASE backup_source');
      }
      this.db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

function schemaOf(db: DatabaseSync): TableSchema[] {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    )
    .all() as unknown as { name: string }[];
  return tables.map(({ name }) => ({
    name,
    columns: (
      db.prepare(`PRAGMA table_info(${quoteIdentifier(name)})`).all() as unknown as {
        name: string;
      }[]
    ).map((column) => column.name),
  }));
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}
