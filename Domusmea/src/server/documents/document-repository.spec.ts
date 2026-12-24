import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { DocumentRepository, InvalidDocumentReferenceError } from './document-repository';

const TS = '2026-11-01T10:00:00.000Z';

describe('DocumentRepository', () => {
  let db: DatabaseSync;
  let repository: DocumentRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    db.exec(`INSERT INTO items (id, name, purchase_date, created_at, updated_at)
      VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x');
      INSERT INTO journal_entries (id, date, title, item_id, created_at, updated_at)
      VALUES (1, '2026-01-01', 'Service', 1, 'x', 'x');`);
    repository = new DocumentRepository(db, () => TS, testProtection());
  });

  afterEach(() => db.close());

  it('encrypts names and content while returning metadata and the original bytes', () => {
    const content = Buffer.from([0, 1, 2, 255, 10, 13]);
    const created = repository.create(
      {
        name: 'Heat pump manual.pdf',
        mediaType: 'application/pdf',
        itemId: 1,
        journalEntryId: 1,
      },
      content,
    );

    expect(created).toMatchObject({
      id: 1,
      name: 'Heat pump manual.pdf',
      mediaType: 'application/pdf',
      sizeBytes: content.length,
      itemId: 1,
      itemName: 'Heat pump',
      journalEntryId: 1,
      journalTitle: 'Service',
      createdAt: TS,
    });
    const raw = db.prepare('SELECT name, content FROM documents WHERE id = 1').get() as {
      name: string;
      content: Buffer;
    };
    expect(raw.name).toMatch(/^v1:/);
    expect(raw.name).not.toContain('Heat pump');
    expect(Buffer.from(raw.content).equals(content)).toBe(false);
    expect(repository.download(1)?.content).toEqual(content);
    expect(repository.listPortable()).toMatchObject([
      {
        id: 1,
        name: 'Heat pump manual.pdf',
        contentBase64: content.toString('base64'),
        sizeBytes: content.length,
      },
    ]);
  });

  it('lists link options and rejects unknown links', () => {
    expect(repository.itemOptions()).toEqual([{ id: 1, name: 'Heat pump' }]);
    expect(repository.journalOptions()).toEqual([{ id: 1, title: 'Service', date: '2026-01-01' }]);

    expect(() =>
      repository.create(
        { name: 'Bad.pdf', mediaType: 'application/pdf', itemId: 99, journalEntryId: null },
        Buffer.from('content'),
      ),
    ).toThrow(InvalidDocumentReferenceError);
    expect(() =>
      repository.create(
        {
          name: 'Bad.pdf',
          mediaType: 'application/pdf',
          itemId: null,
          journalEntryId: 99,
        },
        Buffer.from('content'),
      ),
    ).toThrow(InvalidDocumentReferenceError);
    expect(db.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({ count: 0 });
  });

  it('keeps documents when linked records are deleted and deletes them explicitly', () => {
    const content = Buffer.from('manual');
    repository.create(
      {
        name: 'Manual.pdf',
        mediaType: 'application/pdf',
        itemId: 1,
        journalEntryId: 1,
      },
      content,
    );

    db.exec('DELETE FROM journal_entries WHERE id = 1; DELETE FROM items WHERE id = 1;');

    expect(repository.list()).toMatchObject([
      { itemId: null, itemName: null, journalEntryId: null, journalTitle: null },
    ]);
    expect(repository.download(1)?.content).toEqual(content);
    expect(repository.delete(1)).toBe(true);
    expect(repository.delete(1)).toBe(false);
    expect(repository.download(1)).toBeUndefined();
  });

  it('rejects empty and oversized content', () => {
    const input = {
      name: 'Manual.pdf',
      mediaType: 'application/pdf',
      itemId: null,
      journalEntryId: null,
    } as const;
    expect(() => repository.create(input, Buffer.alloc(0))).toThrow(RangeError);
    expect(() => repository.create(input, Buffer.alloc(10 * 1024 * 1024 + 1))).toThrow(RangeError);
  });
});
