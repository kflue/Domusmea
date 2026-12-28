import { DatabaseSync } from 'node:sqlite';
import {
  MaintenanceInput,
  MaintenanceItemOption,
  MaintenanceTask,
  nextMaintenanceDate,
} from '../../shared/maintenance';

interface MaintenanceRow {
  id: number;
  title: string;
  item_id: number | null;
  item_name: string | null;
  interval_months: number;
  next_due_date: string;
  last_completed_date: string | null;
  notes: string | null;
  active: number;
  created_at: string;
  updated_at: string;
}

const COLUMNS = `m.id, m.title, m.item_id, i.name AS item_name, m.interval_months,
  m.next_due_date, m.last_completed_date, m.notes, m.active, m.created_at, m.updated_at`;
const FROM = 'FROM maintenance_tasks m LEFT JOIN items i ON i.id = m.item_id';

export class InvalidMaintenanceReferenceError extends Error {}

export class MaintenanceRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
  ) {}

  list(): MaintenanceTask[] {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} ${FROM}
         ORDER BY m.active DESC, m.next_due_date, m.title COLLATE NOCASE, m.id`,
      )
      .all() as unknown as MaintenanceRow[];
    return rows.map(toTask);
  }

  get(id: number): MaintenanceTask | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS} ${FROM} WHERE m.id = ?`).get(id) as
      MaintenanceRow | undefined;
    return row && toTask(row);
  }

  itemOptions(): MaintenanceItemOption[] {
    return this.db
      .prepare('SELECT id, name FROM items ORDER BY name COLLATE NOCASE, id')
      .all()
      .map((row) => {
        const item = row as unknown as MaintenanceItemOption;
        return { id: item.id, name: item.name };
      });
  }

  create(input: MaintenanceInput): MaintenanceTask {
    this.assertItem(input.itemId);
    const now = this.now();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO maintenance_tasks (title, item_id, interval_months, next_due_date,
           last_completed_date, notes, active, created_at, updated_at)
         VALUES (:title, :itemId, :intervalMonths, :nextDueDate, NULL, :notes, :active, :now, :now)`,
      )
      .run({ ...toParams(input), active: input.active ? 1 : 0, now });
    return this.get(Number(lastInsertRowid)) as MaintenanceTask;
  }

  update(id: number, input: MaintenanceInput): MaintenanceTask | undefined {
    if (!this.db.prepare('SELECT 1 FROM maintenance_tasks WHERE id = ?').get(id)) {
      return undefined;
    }
    this.assertItem(input.itemId);
    this.db
      .prepare(
        `UPDATE maintenance_tasks SET title = :title, item_id = :itemId,
           interval_months = :intervalMonths, next_due_date = :nextDueDate, notes = :notes,
           active = :active, updated_at = :now
         WHERE id = :id`,
      )
      .run({ ...toParams(input), active: input.active ? 1 : 0, now: this.now(), id });
    return this.get(id);
  }

  complete(id: number, completedDate: string): MaintenanceTask | 'paused' | undefined {
    const row = this.db
      .prepare('SELECT interval_months, next_due_date, active FROM maintenance_tasks WHERE id = ?')
      .get(id) as { interval_months: number; next_due_date: string; active: number } | undefined;
    if (!row) {
      return undefined;
    }
    if (!row.active) {
      return 'paused';
    }
    const nextDueDate = nextMaintenanceDate(row.next_due_date, row.interval_months, completedDate);
    this.db
      .prepare(
        `UPDATE maintenance_tasks SET last_completed_date = ?, next_due_date = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(completedDate, nextDueDate, this.now(), id);
    return this.get(id);
  }

  insertRestored(task: MaintenanceTask): void {
    this.db
      .prepare(
        `INSERT INTO maintenance_tasks (id, title, item_id, interval_months, next_due_date,
           last_completed_date, notes, active, created_at, updated_at)
         VALUES (:id, :title, :itemId, :intervalMonths, :nextDueDate, :lastCompletedDate,
           :notes, :active, :createdAt, :updatedAt)`,
      )
      .run({
        ...toParams(task),
        id: task.id,
        lastCompletedDate: task.lastCompletedDate,
        active: task.active ? 1 : 0,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
      });
  }

  delete(id: number): boolean {
    return this.db.prepare('DELETE FROM maintenance_tasks WHERE id = ?').run(id).changes > 0;
  }

  private assertItem(itemId: number | null): void {
    if (itemId !== null && !this.db.prepare('SELECT 1 FROM items WHERE id = ?').get(itemId)) {
      throw new InvalidMaintenanceReferenceError('Unknown item');
    }
  }
}

function toParams(input: MaintenanceInput): Record<string, string | number | null> {
  return {
    title: input.title,
    itemId: input.itemId,
    intervalMonths: input.intervalMonths,
    nextDueDate: input.nextDueDate,
    notes: input.notes,
  };
}

function toTask(row: MaintenanceRow): MaintenanceTask {
  return {
    id: row.id,
    title: row.title,
    itemId: row.item_id,
    itemName: row.item_name,
    intervalMonths: row.interval_months,
    nextDueDate: row.next_due_date,
    lastCompletedDate: row.last_completed_date,
    notes: row.notes,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
