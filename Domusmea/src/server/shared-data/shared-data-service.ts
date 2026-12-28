import { DatabaseSync } from 'node:sqlite';
import { PortableDocument } from '../../shared/documents';
import { InvestmentGoal, ReserveContribution } from '../../shared/investments';
import { MaintenanceTask } from '../../shared/maintenance';
import { MeterReading } from '../../shared/meters';
import { PortableCollections, PortableData, RestorableSharedData } from '../../shared/shared-data';
import { UtilityEntry } from '../../shared/utility';
import { DataProtection } from '../crypto/data-protection';
import { DocumentRepository } from '../documents/document-repository';
import { InvestmentRepository } from '../investments/investment-repository';
import { MaintenanceRepository } from '../maintenance/maintenance-repository';
import { MeterRepository } from '../meters/meter-repository';

export class InvalidSharedDataError extends Error {}

export class SharedDataService {
  private readonly documents: DocumentRepository;
  private readonly investments: InvestmentRepository;
  private readonly maintenance: MaintenanceRepository;
  private readonly meters: MeterRepository;

  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
    private readonly today: () => string,
    protection: DataProtection,
  ) {
    this.documents = new DocumentRepository(db, now, protection);
    this.investments = new InvestmentRepository(db, now);
    this.maintenance = new MaintenanceRepository(db, now);
    this.meters = new MeterRepository(db, now);
  }

  createExport(collections: PortableCollections): PortableData {
    return {
      ...collections,
      format: 'domusmea-shared-data',
      version: 1,
      exportedAt: this.now(),
    };
  }

  restore(data: RestorableSharedData): void {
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
      if (data.reserveContributions !== undefined) {
        this.db.exec('DELETE FROM reserve_contributions');
      }
      if (data.investmentGoals !== undefined) {
        this.db.exec('DELETE FROM investment_goals');
      }
      if (data.documents !== undefined) {
        this.db.exec('DELETE FROM documents');
      }
      if (data.maintenance !== undefined) {
        this.db.exec('DELETE FROM maintenance_tasks');
      }
      if (data.meterReadings !== undefined) {
        this.db.exec('DELETE FROM meter_readings');
      }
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
      if (data.investmentGoals !== undefined) {
        this.insertInvestmentGoals(data.investmentGoals);
      } else {
        this.clearDanglingInvestmentGoalItemLinks();
      }
      if (data.reserveContributions !== undefined) {
        this.insertReserveContributions(data.reserveContributions);
      } else {
        this.clearDanglingReserveContributionLinks();
      }
      if (data.documents !== undefined) {
        this.insertDocuments(data.documents);
      } else {
        this.clearDanglingDocumentLinks();
      }
      if (data.maintenance !== undefined) {
        this.insertMaintenance(data.maintenance);
      } else {
        this.clearDanglingMaintenanceLinks();
      }
      if (data.meterReadings !== undefined) {
        this.insertMeterReadings(data.meterReadings);
      }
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

  private insertItems(
    data: RestorableSharedData,
    warrantyStates: Map<number, string | null>,
  ): void {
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

  private insertJournal(data: RestorableSharedData): void {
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
    data: RestorableSharedData,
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

  private insertUtilities(data: RestorableSharedData): void {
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

  private insertInvestmentGoals(goals: InvestmentGoal[]): void {
    for (const goal of goals) {
      this.investments.insertRestoredGoal(goal);
    }
  }

  private insertReserveContributions(contributions: ReserveContribution[]): void {
    for (const contribution of contributions) {
      this.investments.insertRestoredContribution(contribution);
    }
  }

  private clearDanglingInvestmentGoalItemLinks(): void {
    this.db.exec(`UPDATE investment_goals SET item_id = NULL
      WHERE item_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM items WHERE items.id = investment_goals.item_id
      )`);
  }

  private clearDanglingReserveContributionLinks(): void {
    this.db.exec(`DELETE FROM reserve_contributions
      WHERE NOT EXISTS (
        SELECT 1 FROM investment_goals WHERE investment_goals.id = reserve_contributions.goal_id
      )`);
  }

  private insertDocuments(documents: PortableDocument[]): void {
    for (const document of documents) {
      const content = Buffer.from(document.contentBase64, 'base64');
      if (content.length !== document.sizeBytes) {
        throw new InvalidSharedDataError(`Document ${document.id} has an inconsistent size.`);
      }
      this.documents.insertRestored(document);
    }
  }

  private insertMaintenance(tasks: MaintenanceTask[]): void {
    for (const task of tasks) {
      this.maintenance.insertRestored(task);
    }
  }

  private insertMeterReadings(readings: MeterReading[]): void {
    for (const reading of readings) {
      this.meters.insertRestored(reading);
    }
  }

  private clearDanglingMaintenanceLinks(): void {
    this.db.exec(`UPDATE maintenance_tasks SET item_id = NULL
      WHERE item_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM items WHERE items.id = maintenance_tasks.item_id
      )`);
  }

  private clearDanglingDocumentLinks(): void {
    this.db.exec(`UPDATE documents SET item_id = NULL
      WHERE item_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM items WHERE items.id = documents.item_id
      );
      UPDATE documents SET journal_entry_id = NULL
      WHERE journal_entry_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM journal_entries WHERE journal_entries.id = documents.journal_entry_id
      );`);
  }
}

function validateReferences(data: RestorableSharedData): void {
  const itemIds = uniqueIds(
    data.items.map((item) => item.id),
    'item',
  );
  const journalIds = uniqueIds(
    data.journal.map((entry) => entry.id),
    'journal entry',
  );
  const investmentGoalIds =
    data.investmentGoals === undefined
      ? undefined
      : uniqueIds(
          data.investmentGoals.map((goal) => goal.id),
          'investment goal',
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
  if (data.investmentGoals !== undefined) {
    for (const goal of data.investmentGoals) {
      if (goal.itemId !== null && !itemIds.has(goal.itemId)) {
        throw new InvalidSharedDataError('An investment goal refers to a missing item.');
      }
    }
  }
  if (data.reserveContributions !== undefined) {
    uniqueIds(
      data.reserveContributions.map((contribution) => contribution.id),
      'reserve contribution',
    );
    if (investmentGoalIds !== undefined) {
      for (const contribution of data.reserveContributions) {
        if (!investmentGoalIds.has(contribution.goalId)) {
          throw new InvalidSharedDataError('A reserve contribution refers to a missing goal.');
        }
      }
    }
  }
  if (data.documents !== undefined) {
    uniqueIds(
      data.documents.map((document) => document.id),
      'document',
    );
    for (const document of data.documents) {
      if (document.itemId !== null && !itemIds.has(document.itemId)) {
        throw new InvalidSharedDataError('A document refers to a missing item.');
      }
      if (document.journalEntryId !== null && !journalIds.has(document.journalEntryId)) {
        throw new InvalidSharedDataError('A document refers to a missing journal entry.');
      }
      const content = Buffer.from(document.contentBase64, 'base64');
      if (content.length !== document.sizeBytes) {
        throw new InvalidSharedDataError(`Document ${document.id} has an inconsistent size.`);
      }
    }
  }
  if (data.maintenance !== undefined) {
    uniqueIds(
      data.maintenance.map((task) => task.id),
      'maintenance task',
    );
    for (const task of data.maintenance) {
      if (task.itemId !== null && !itemIds.has(task.itemId)) {
        throw new InvalidSharedDataError('A maintenance task refers to a missing item.');
      }
    }
  }
  if (data.meterReadings !== undefined) {
    uniqueIds(
      data.meterReadings.map((reading) => reading.id),
      'meter reading',
    );
    const commodityDates = new Set<string>();
    for (const reading of data.meterReadings) {
      const key = `${reading.commodity}:${reading.readDate}`;
      if (commodityDates.has(key)) {
        throw new InvalidSharedDataError('Duplicate meter reading commodity and date.');
      }
      commodityDates.add(key);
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
