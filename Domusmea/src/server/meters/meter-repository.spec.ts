import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MeterReadingInput } from '../../shared/meters';
import { openDatabase } from '../db';
import { DuplicateMeterReadingError, MeterRepository } from './meter-repository';

const TS = '2026-12-28T10:00:00.000Z';
const INPUT: MeterReadingInput = {
  commodity: 'electricity',
  valueMilli: 1_234_500,
  readDate: '2026-12-01',
  notes: 'Main meter',
};

describe('MeterRepository', () => {
  let db: DatabaseSync;
  let repository: MeterRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    repository = new MeterRepository(db, () => TS);
  });

  afterEach(() => db.close());

  it('creates, lists, gets, updates and deletes readings', () => {
    const later = repository.create({ ...INPUT, readDate: '2026-12-11' });
    const other = repository.create({
      ...INPUT,
      commodity: 'water',
      readDate: '2026-12-01',
    });
    const first = repository.create(INPUT);

    expect(first).toMatchObject({
      id: 3,
      commodity: 'electricity',
      valueMilli: 1_234_500,
      readDate: '2026-12-01',
      notes: 'Main meter',
      createdAt: TS,
      updatedAt: TS,
    });
    expect(repository.list().map((reading) => reading.id)).toEqual([3, 2, 1]);
    expect(repository.get(3)).toEqual(first);

    const updated = repository.update(3, {
      ...INPUT,
      valueMilli: 1_300_000,
      notes: null,
    });
    expect(updated).toMatchObject({ valueMilli: 1_300_000, notes: null, updatedAt: TS });
    expect(repository.delete(3)).toBe(true);
    expect(repository.delete(3)).toBe(false);
    expect(repository.update(3, INPUT)).toBeUndefined();
    expect(other.commodity).toBe('water');
    expect(later.readDate).toBe('2026-12-11');
  });

  it('rejects duplicate commodity dates on create and update', () => {
    repository.create(INPUT);
    repository.create({ ...INPUT, commodity: 'water' });
    repository.create({ ...INPUT, readDate: '2026-12-02' });

    expect(() => repository.create(INPUT)).toThrow(DuplicateMeterReadingError);
    expect(() => repository.update(3, { ...INPUT, readDate: '2026-12-01' })).toThrow(
      DuplicateMeterReadingError,
    );
    expect(repository.list()).toHaveLength(3);
  });

  it('restores ids and timestamps', () => {
    const restored = {
      ...INPUT,
      id: 42,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-02T00:00:00.000Z',
    };
    repository.insertRestored(restored);

    expect(repository.get(42)).toEqual(restored);
  });
});
