import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MaintenanceInput } from '../../shared/maintenance';
import { openDatabase } from '../db';
import { InvalidMaintenanceReferenceError, MaintenanceRepository } from './maintenance-repository';

const TS = '2026-11-01T10:00:00.000Z';
const INPUT: MaintenanceInput = {
  title: 'Service heat pump',
  itemId: 1,
  intervalMonths: 12,
  nextDueDate: '2026-01-31',
  notes: 'Annual service',
  active: true,
};

describe('MaintenanceRepository', () => {
  let db: DatabaseSync;
  let repository: MaintenanceRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')",
    ).run();
    repository = new MaintenanceRepository(db, () => TS);
  });

  afterEach(() => db.close());

  it('creates, lists, updates and deletes a task', () => {
    const created = repository.create(INPUT);
    expect(created).toMatchObject({
      id: 1,
      title: 'Service heat pump',
      itemId: 1,
      itemName: 'Heat pump',
      intervalMonths: 12,
      nextDueDate: '2026-01-31',
      lastCompletedDate: null,
      active: true,
      createdAt: TS,
    });
    expect(repository.itemOptions()).toEqual([{ id: 1, name: 'Heat pump' }]);
    expect(repository.list()).toEqual([created]);

    const updated = repository.update(1, {
      ...INPUT,
      title: 'Inspect heat pump',
      itemId: null,
      intervalMonths: 6,
      nextDueDate: '2027-02-01',
      active: false,
    });
    expect(updated).toMatchObject({
      title: 'Inspect heat pump',
      itemId: null,
      itemName: null,
      intervalMonths: 6,
      nextDueDate: '2027-02-01',
      active: false,
    });
    expect(repository.delete(1)).toBe(true);
    expect(repository.delete(1)).toBe(false);
    expect(repository.update(1, INPUT)).toBeUndefined();
  });

  it('advances completion at least one interval and catches up overdue periods', () => {
    repository.create(INPUT);
    expect(repository.complete(1, '2025-12-15')).toMatchObject({
      lastCompletedDate: '2025-12-15',
      nextDueDate: '2027-01-31',
    });

    repository.update(1, { ...INPUT, intervalMonths: 1, nextDueDate: '2024-01-31' });
    expect(repository.complete(1, '2024-05-15')).toMatchObject({
      lastCompletedDate: '2024-05-15',
      nextDueDate: '2024-05-29',
    });
  });

  it('rejects completion while paused and unknown item links', () => {
    repository.create({ ...INPUT, active: false });
    expect(repository.complete(1, '2026-01-01')).toBe('paused');
    expect(repository.complete(99, '2026-01-01')).toBeUndefined();
    expect(() => repository.create({ ...INPUT, itemId: 99 })).toThrow(
      InvalidMaintenanceReferenceError,
    );
    expect(db.prepare('SELECT COUNT(*) AS count FROM maintenance_tasks').get()).toEqual({
      count: 1,
    });
  });

  it('keeps a task when its linked item is deleted', () => {
    repository.create(INPUT);
    db.prepare('DELETE FROM items WHERE id = 1').run();

    expect(repository.get(1)).toMatchObject({ itemId: null, itemName: null });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
