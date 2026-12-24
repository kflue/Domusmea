import { DatabaseSync } from 'node:sqlite';
import { PortableCollections, PortableData } from '../../shared/shared-data';
import { UtilityEntry } from '../../shared/utility';

export class InvalidSharedDataError extends Error {}

export class SharedDataService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
    private readonly today: () => string,
  ) {}

  createExport(collections: PortableCollections): PortableData {
    return {
      ...collections,
      format: 'domusmea-shared-data',
      version: 1,
      exportedAt: this.now(),
    };
  }

  restore(data: PortableData): void {
    validateReferences(data);
    const warrantyStates = new Map(
      (
        this.db.prepare('SELECT id, warranty_notified_at FROM items').all() as unknown as {
          id: number;
          warranty_notified_at: string | null;
        }[]
      ).map((row) => [row.id, row.warranty_notified_at]),
    );
    const cancellationStates = new Map(
      (
        this.db.prepare('SELECT id, cancel_reminded_for FROM subscriptions').all() as unknown as {
          id: number;
          cancel_reminded_for: string | null;
        }[]
      ).map((row) => [row.id, row.cancel_reminded_for]),
    );
    let transaction = false;
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      this.db.exec('BEGIN');
      transaction = true;
      this.db.exec(`DELETE FROM utility_entries;
        DELETE FROM utility_bills;
        DELETE FROM subscription_price_changes;
        DELETE FROM subscriptions;
        DELETE FROM journal_entries;
        DELETE FROM items;`);
      this.insertItems(data, warrantyStates);
      this.insertJournal(data);
      this.insertSubscriptions(data, cancellationStates);
      this.insertUtilities(data);
      if (this.db.prepare('PRAGMA foreign_key_check').all().length) {
        throw new InvalidSharedDataError('The shared data contains broken foreign keys.');
      }
      this.db.exec('COMMIT');
      transaction = false;
    } catch (error) {
      if (transaction) {
        this.db.exec('ROLLBACK');
      }
      if (error instanceof InvalidSharedDataError) {
        throw error;
      }
      if (error instanceof Error && /constraint/i.test(error.message)) {
        throw new InvalidSharedDataError('The shared data violates a database constraint.', {
          cause: error,
        });
      }
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
  }

  private insertItems(data: PortableData, warrantyStates: Map<number, string | null>): void {
    const insert = this.db.prepare(
      `INSERT INTO items (id, name, category, purchase_date, cost_rappen, warranty_expires,
         manufacturer, model, serial_number, seller, warranty_notified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of data.items) {
      const notified = warrantyStates.has(item.id)
        ? (warrantyStates.get(item.id) ?? null)
        : item.warrantyExpires && item.warrantyExpires <= this.today()
          ? this.now()
          : null;
      insert.run(
        item.id,
        item.name,
        item.category,
        item.purchaseDate,
        item.costRappen,
        item.warrantyExpires,
        item.manufacturer,
        item.model,
        item.serialNumber,
        item.seller,
        notified,
        item.createdAt,
        item.updatedAt,
      );
    }
  }

  private insertJournal(data: PortableData): void {
    const insert = this.db.prepare(
      `INSERT INTO journal_entries (id, date, title, cost_rappen, contractor, notes, item_id,
         created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const entry of data.journal) {
      insert.run(
        entry.id,
        entry.date,
        entry.title,
        entry.costRappen,
        entry.contractor,
        entry.notes,
        entry.itemId,
        entry.createdAt,
        entry.updatedAt,
      );
    }
  }

  private insertSubscriptions(
    data: PortableData,
    cancellationStates: Map<number, string | null>,
  ): void {
    const insert = this.db.prepare(
      `INSERT INTO subscriptions (id, name, interval, cost_rappen, start_date, end_date,
         notice_months, cancel_reminded_for, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertChange = this.db.prepare(
      `INSERT INTO subscription_price_changes (subscription_id, valid_from, cost_rappen)
       VALUES (?, ?, ?)`,
    );
    for (const subscription of data.subscriptions) {
      insert.run(
        subscription.id,
        subscription.name,
        subscription.interval,
        subscription.costRappen,
        subscription.startDate,
        subscription.endDate,
        subscription.noticeMonths,
        cancellationStates.get(subscription.id) ?? null,
        subscription.createdAt,
        subscription.updatedAt,
      );
      for (const change of subscription.priceChanges) {
        insertChange.run(subscription.id, change.validFrom, change.costRappen);
      }
    }
  }

  private insertUtilities(data: PortableData): void {
    const bills = groupBills(data.utilities);
    const insertBill = this.db.prepare(
      `INSERT INTO utility_bills (id, invoice_number, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const insertEntry = this.db.prepare(
      `INSERT INTO utility_entries (id, bill_id, commodity, period_from, period_to, amount_milli,
         cost_rappen, fixed_fee_rappen, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const [billId, entries] of bills) {
      const first = entries[0];
      insertBill.run(billId, first.invoiceNumber, first.notes, first.createdAt, first.updatedAt);
      for (const entry of entries) {
        insertEntry.run(
          entry.id,
          entry.billId,
          entry.commodity,
          entry.periodFrom,
          entry.periodTo,
          entry.amountMilli,
          entry.costRappen,
          entry.fixedFeeRappen,
          entry.createdAt,
          entry.updatedAt,
        );
      }
    }
  }
}

function validateReferences(data: PortableData): void {
  const itemIds = uniqueIds(
    data.items.map((item) => item.id),
    'item',
  );
  uniqueIds(
    data.journal.map((entry) => entry.id),
    'journal entry',
  );
  uniqueIds(
    data.subscriptions.map((subscription) => subscription.id),
    'subscription',
  );
  uniqueIds(
    data.utilities.map((entry) => entry.id),
    'utility entry',
  );
  for (const entry of data.journal) {
    if (entry.itemId !== null && !itemIds.has(entry.itemId)) {
      throw new InvalidSharedDataError('A journal entry refers to a missing item.');
    }
  }
  for (const [billId, entries] of groupBills(data.utilities)) {
    const first = entries[0];
    if (
      entries.some(
        (entry) => entry.invoiceNumber !== first.invoiceNumber || entry.notes !== first.notes,
      )
    ) {
      throw new InvalidSharedDataError(`Utility bill ${billId} has inconsistent metadata.`);
    }
  }
}

function uniqueIds(ids: number[], label: string): Set<number> {
  const result = new Set(ids);
  if (result.size !== ids.length) {
    throw new InvalidSharedDataError(`Duplicate ${label} id.`);
  }
  return result;
}

function groupBills(entries: UtilityEntry[]): Map<number, UtilityEntry[]> {
  const bills = new Map<number, UtilityEntry[]>();
  for (const entry of entries) {
    bills.set(entry.billId, [...(bills.get(entry.billId) ?? []), entry]);
  }
  return bills;
}
