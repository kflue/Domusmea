import { DatabaseSync } from 'node:sqlite';
import { MeterReading, MeterReadingInput } from '../../shared/meters';

interface MeterReadingRow {
  id: number;
  commodity: MeterReading['commodity'];
  value_milli: number;
  read_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export class DuplicateMeterReadingError extends Error {}

export class MeterRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
  ) {}

  list(): MeterReading[] {
    const rows = this.db
      .prepare(
        `SELECT id, commodity, value_milli, read_date, notes, created_at, updated_at
         FROM meter_readings ORDER BY read_date, commodity, id`,
      )
      .all() as unknown as MeterReadingRow[];
    return rows.map(toReading);
  }

  get(id: number): MeterReading | undefined {
    const row = this.db
      .prepare(
        `SELECT id, commodity, value_milli, read_date, notes, created_at, updated_at
         FROM meter_readings WHERE id = ?`,
      )
      .get(id) as MeterReadingRow | undefined;
    return row && toReading(row);
  }

  create(input: MeterReadingInput): MeterReading {
    this.assertUnique(input, 0);
    const now = this.now();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO meter_readings
           (commodity, value_milli, read_date, notes, created_at, updated_at)
         VALUES (:commodity, :valueMilli, :readDate, :notes, :now, :now)`,
      )
      .run({ ...toParams(input), now });
    return this.get(Number(lastInsertRowid)) as MeterReading;
  }

  update(id: number, input: MeterReadingInput): MeterReading | undefined {
    if (!this.db.prepare('SELECT 1 FROM meter_readings WHERE id = ?').get(id)) {
      return undefined;
    }
    this.assertUnique(input, id);
    this.db
      .prepare(
        `UPDATE meter_readings SET commodity = :commodity, value_milli = :valueMilli,
           read_date = :readDate, notes = :notes, updated_at = :now WHERE id = :id`,
      )
      .run({ ...toParams(input), now: this.now(), id });
    return this.get(id);
  }

  insertRestored(reading: MeterReading): void {
    this.db
      .prepare(
        `INSERT INTO meter_readings
           (id, commodity, value_milli, read_date, notes, created_at, updated_at)
         VALUES (:id, :commodity, :valueMilli, :readDate, :notes, :createdAt, :updatedAt)`,
      )
      .run({
        ...toParams(reading),
        id: reading.id,
        createdAt: reading.createdAt,
        updatedAt: reading.updatedAt,
      });
  }

  delete(id: number): boolean {
    return this.db.prepare('DELETE FROM meter_readings WHERE id = ?').run(id).changes > 0;
  }

  private assertUnique(input: MeterReadingInput, excludeId: number): void {
    const duplicate = this.db
      .prepare(
        `SELECT id FROM meter_readings
         WHERE commodity = ? AND read_date = ? AND id <> ?`,
      )
      .get(input.commodity, input.readDate, excludeId);
    if (duplicate) {
      throw new DuplicateMeterReadingError('A reading already exists for this commodity and date.');
    }
  }
}

function toParams(input: MeterReadingInput): Record<string, string | number | null> {
  return {
    commodity: input.commodity,
    valueMilli: input.valueMilli,
    readDate: input.readDate,
    notes: input.notes,
  };
}

function toReading(row: MeterReadingRow): MeterReading {
  return {
    id: row.id,
    commodity: row.commodity,
    valueMilli: row.value_milli,
    readDate: row.read_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
