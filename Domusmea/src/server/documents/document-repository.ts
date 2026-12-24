import { DatabaseSync } from 'node:sqlite';
import {
  DocumentInput,
  DocumentItemOption,
  DocumentJournalOption,
  DocumentSummary,
  MAX_DOCUMENT_BYTES,
  PortableDocument,
} from '../../shared/documents';
import { DataProtection } from '../crypto/data-protection';

interface DocumentRow {
  id: number;
  name: string;
  media_type: DocumentInput['mediaType'];
  size_bytes: number;
  item_id: number | null;
  journal_entry_id: number | null;
  item_name: string | null;
  journal_title: string | null;
  content: Buffer;
  created_at: string;
  updated_at: string;
}

const COLUMNS = `d.id, d.name, d.media_type, d.size_bytes, d.item_id, d.journal_entry_id,
  i.name AS item_name, j.title AS journal_title, d.created_at, d.updated_at`;
const FROM = `FROM documents d
  LEFT JOIN items i ON i.id = d.item_id
  LEFT JOIN journal_entries j ON j.id = d.journal_entry_id`;

export class InvalidDocumentReferenceError extends Error {
  constructor(readonly field: 'itemId' | 'journalEntryId') {
    super(`Unknown ${field}`);
  }
}

export class DocumentRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
    private readonly protection: DataProtection,
  ) {}

  list(): DocumentSummary[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} ${FROM} ORDER BY d.created_at DESC, d.id DESC`)
      .all() as unknown as DocumentRow[];
    return rows.map((row) => this.toSummary(row));
  }

  get(id: number): DocumentSummary | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS} ${FROM} WHERE d.id = ?`).get(id) as
      DocumentRow | undefined;
    return row && this.toSummary(row);
  }

  download(id: number): { document: DocumentSummary; content: Buffer } | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS}, d.content ${FROM} WHERE d.id = ?`).get(id) as
      DocumentRow | undefined;
    if (!row) {
      return undefined;
    }
    return {
      document: this.toSummary(row),
      content: this.protection.decryptBytes(Buffer.from(row.content), contentContext(id)),
    };
  }

  listPortable(): PortableDocument[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS}, d.content ${FROM} ORDER BY d.id`)
      .all() as unknown as DocumentRow[];
    return rows.map((row) => ({
      id: row.id,
      name: this.name(row),
      mediaType: row.media_type,
      sizeBytes: row.size_bytes,
      itemId: row.item_id,
      journalEntryId: row.journal_entry_id,
      contentBase64: this.protection
        .decryptBytes(Buffer.from(row.content), contentContext(row.id))
        .toString('base64'),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  itemOptions(): DocumentItemOption[] {
    return this.db
      .prepare('SELECT id, name FROM items ORDER BY name COLLATE NOCASE, id')
      .all()
      .map((row) => {
        const item = row as unknown as DocumentItemOption;
        return { id: item.id, name: item.name };
      });
  }

  journalOptions(): DocumentJournalOption[] {
    return this.db
      .prepare('SELECT id, title, date FROM journal_entries ORDER BY date DESC, id DESC')
      .all()
      .map((row) => {
        const entry = row as unknown as DocumentJournalOption;
        return { id: entry.id, title: entry.title, date: entry.date };
      });
  }

  create(input: DocumentInput, content: Buffer): DocumentSummary {
    assertContentSize(content);
    this.assertReferences(input);
    const id = this.transaction(() => {
      const now = this.now();
      const { lastInsertRowid } = this.db
        .prepare(
          `INSERT INTO documents (name, media_type, size_bytes, item_id, journal_entry_id,
             content, created_at, updated_at)
           VALUES ('', :mediaType, :sizeBytes, :itemId, :journalEntryId, :empty, :now, :now)`,
        )
        .run({
          mediaType: input.mediaType,
          sizeBytes: content.length,
          itemId: input.itemId,
          journalEntryId: input.journalEntryId,
          empty: Buffer.alloc(0),
          now,
        });
      const documentId = Number(lastInsertRowid);
      this.db
        .prepare('UPDATE documents SET name = ?, content = ? WHERE id = ?')
        .run(
          this.protection.encrypt(input.name, nameContext(documentId)),
          this.protection.encryptBytes(content, contentContext(documentId)),
          documentId,
        );
      return documentId;
    });
    return this.get(id) as DocumentSummary;
  }

  insertRestored(document: PortableDocument): void {
    const content = Buffer.from(document.contentBase64, 'base64');
    assertContentSize(content);
    if (content.length !== document.sizeBytes) {
      throw new RangeError('Document size does not match its content.');
    }
    this.db
      .prepare(
        `INSERT INTO documents (id, name, media_type, size_bytes, item_id, journal_entry_id,
           content, created_at, updated_at)
         VALUES (:id, :name, :mediaType, :sizeBytes, :itemId, :journalEntryId, :content,
           :createdAt, :updatedAt)`,
      )
      .run({
        id: document.id,
        name: this.protection.encrypt(document.name, nameContext(document.id)),
        mediaType: document.mediaType,
        sizeBytes: document.sizeBytes,
        itemId: document.itemId,
        journalEntryId: document.journalEntryId,
        content: this.protection.encryptBytes(content, contentContext(document.id)),
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      });
  }

  delete(id: number): boolean {
    return this.db.prepare('DELETE FROM documents WHERE id = ?').run(id).changes > 0;
  }

  private assertReferences(input: DocumentInput): void {
    if (
      input.itemId !== null &&
      !this.db.prepare('SELECT 1 FROM items WHERE id = ?').get(input.itemId)
    ) {
      throw new InvalidDocumentReferenceError('itemId');
    }
    if (
      input.journalEntryId !== null &&
      !this.db.prepare('SELECT 1 FROM journal_entries WHERE id = ?').get(input.journalEntryId)
    ) {
      throw new InvalidDocumentReferenceError('journalEntryId');
    }
  }

  private toSummary(row: DocumentRow): DocumentSummary {
    return {
      id: row.id,
      name: this.name(row),
      mediaType: row.media_type,
      sizeBytes: row.size_bytes,
      itemId: row.item_id,
      journalEntryId: row.journal_entry_id,
      itemName: row.item_name,
      journalTitle: row.journal_title,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private name(row: DocumentRow): string {
    return this.protection.decrypt(row.name, nameContext(row.id));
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

function nameContext(id: number): string {
  return `documents:${id}:name`;
}

function contentContext(id: number): string {
  return `documents:${id}:content`;
}

function assertContentSize(content: Buffer): void {
  if (content.length === 0 || content.length > MAX_DOCUMENT_BYTES) {
    throw new RangeError('Invalid document size.');
  }
}
