import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortableData, RestorableSharedData } from '../../shared/shared-data';
import { AuthRepository } from '../auth/auth-repository';
import { testProtection } from '../crypto/test-protection';
import { openDatabase } from '../db';
import { DocumentRepository } from '../documents/document-repository';
import { EmailSettingsRepository } from '../email/email-settings-repository';
import { InvestmentRepository } from '../investments/investment-repository';
import { MaintenanceRepository } from '../maintenance/maintenance-repository';
import { MeterRepository } from '../meters/meter-repository';
import { parsePortableData } from './shared-data-input';
import { InvalidSharedDataError, SharedDataService } from './shared-data-service';

const TS = '2026-01-01T00:00:00.000Z';
const DOCUMENT_CONTENT = Buffer.from('plain document');

function sampleData(): PortableData {
  return {
    format: 'domusmea-shared-data',
    version: 1,
    exportedAt: TS,
    items: [
      {
        id: 1,
        name: 'Heat pump',
        category: 'building-part',
        purchaseDate: '2020-01-01',
        costRappen: 1_000_000,
        warrantyExpires: '2030-01-01',
        manufacturer: 'Acme',
        model: 'X',
        serialNumber: '123',
        seller: 'Shop',
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    investmentGoals: [
      {
        id: 1,
        title: 'Replace heat pump',
        itemId: 1,
        itemName: 'Heat pump',
        targetDate: '2027-12-31',
        estimatedCostRappen: 120_000,
        notes: 'Planned replacement',
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    reserveContributions: [
      {
        id: 1,
        goalId: 1,
        amountRappen: 20_000,
        contributionDate: '2026-01-01',
        notes: 'First reserve',
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    journal: [
      {
        id: 1,
        date: '2026-01-01',
        title: 'Service',
        costRappen: 10_000,
        contractor: 'Heating',
        notes: null,
        itemId: 1,
        itemName: 'Heat pump',
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    subscriptions: [
      {
        id: 1,
        name: 'Insurance',
        interval: 'annual',
        costRappen: 120_000,
        startDate: '2020-01-01',
        endDate: null,
        priceChanges: [{ validFrom: '2025-01-01', costRappen: 130_000 }],
        noticeMonths: 3,
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    utilities: [
      {
        id: 1,
        billId: 7,
        commodity: 'electricity',
        periodFrom: '2026-01-01',
        periodTo: '2026-03-31',
        amountMilli: 1_000_000,
        costRappen: 20_000,
        fixedFeeRappen: 1_000,
        invoiceNumber: 'INV-1',
        notes: null,
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    documents: [
      {
        id: 1,
        name: 'Manual.pdf',
        mediaType: 'application/pdf',
        sizeBytes: DOCUMENT_CONTENT.length,
        itemId: 1,
        journalEntryId: 1,
        contentBase64: DOCUMENT_CONTENT.toString('base64'),
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    maintenance: [
      {
        id: 1,
        title: 'Service heat pump',
        itemId: 1,
        itemName: 'Heat pump',
        intervalMonths: 12,
        nextDueDate: '2027-01-01',
        lastCompletedDate: '2026-01-01',
        notes: 'Annual service',
        active: true,
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    meterReadings: [
      {
        id: 1,
        commodity: 'electricity',
        valueMilli: 1_234_500,
        readDate: '2026-01-01',
        notes: 'Main meter',
        createdAt: TS,
        updatedAt: TS,
      },
    ],
  };
}

describe('SharedDataService', () => {
  let db: DatabaseSync;
  let service: SharedDataService;
  let auth: AuthRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    service = new SharedDataService(
      db,
      () => TS,
      () => '2026-11-01',
      testProtection(),
    );
    auth = new AuthRepository(db, () => TS, testProtection());
    auth.completeSetup(1, 'anna', 'scrypt$owner');
  });

  it('creates a versioned shared-data export', () => {
    const data = sampleData();
    expect(
      service.createExport({
        items: data.items,
        investmentGoals: data.investmentGoals,
        reserveContributions: data.reserveContributions,
        journal: data.journal,
        subscriptions: data.subscriptions,
        utilities: data.utilities,
        documents: data.documents,
        maintenance: data.maintenance,
        meterReadings: data.meterReadings,
      }),
    ).toEqual(data);
  });

  it('accepts its own complete export through the restore parser', () => {
    const data = sampleData();
    const exported = service.createExport({
      items: data.items,
      investmentGoals: data.investmentGoals,
      reserveContributions: data.reserveContributions,
      journal: data.journal,
      subscriptions: data.subscriptions,
      utilities: data.utilities,
      documents: data.documents,
      maintenance: data.maintenance,
      meterReadings: data.meterReadings,
    });
    expect(parsePortableData(exported)).toEqual(data);
  });

  it('accepts an older export without a document collection', () => {
    const legacy: RestorableSharedData = { ...sampleData() };
    delete legacy.documents;

    expect(parsePortableData(legacy)).toEqual(legacy);
  });

  it('accepts an older export without a maintenance collection', () => {
    const legacy: RestorableSharedData = { ...sampleData() };
    delete legacy.maintenance;

    expect(parsePortableData(legacy)).toEqual(legacy);
  });

  it('accepts an older export without a meter-reading collection', () => {
    const legacy: RestorableSharedData = { ...sampleData() };
    delete legacy.meterReadings;

    expect(parsePortableData(legacy)).toEqual(legacy);
  });

  it('accepts an older export without investment collections', () => {
    const legacy: RestorableSharedData = { ...sampleData() };
    delete legacy.investmentGoals;
    delete legacy.reserveContributions;

    expect(parsePortableData(legacy)).toEqual(legacy);
  });

  it('restores all shared collections without changing any security table', () => {
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (99, 'Old', '2020-01-01', 'x', 'x')",
    ).run();
    const memberRole = auth.listRoles().find((role) => role.name === 'Member')!;
    auth.createUser('ben', 'scrypt$ben', memberRole.id);
    const token = auth.createSession(1);
    auth.recordSignIn(1, '192.0.2.1', null);
    const email = new EmailSettingsRepository(db, testProtection(), () => TS);
    email.save({
      host: 'smtp.example.ch',
      port: 587,
      security: 'starttls',
      username: 'home@example.ch',
      password: 'secret',
      from: 'home@example.ch',
      recipients: ['anna@example.ch'],
    });
    const tables = ['users', 'roles', 'role_permissions', 'sessions', 'sign_ins', 'email_settings'];
    const before = snapshot(tables);

    service.restore(sampleData());

    expect(snapshot(tables)).toEqual(before);
    expect(db.prepare('SELECT id, name FROM items').all()).toEqual([{ id: 1, name: 'Heat pump' }]);
    expect(db.prepare('SELECT item_id FROM journal_entries').get()).toEqual({ item_id: 1 });
    const investments = new InvestmentRepository(db, () => TS);
    expect(investments.listGoals()).toEqual(sampleData().investmentGoals);
    expect(investments.listContributions()).toEqual(sampleData().reserveContributions);
    expect(investments.get(1, '2026-12-28')).toMatchObject({
      savedRappen: 20_000,
      remainingRappen: 100_000,
      monthlyReserveRappen: 8_334,
    });
    expect(db.prepare('SELECT COUNT(*) AS count FROM subscription_price_changes').get()).toEqual({
      count: 1,
    });
    expect(db.prepare('SELECT id, invoice_number FROM utility_bills').get()).toEqual({
      id: 7,
      invoice_number: 'INV-1',
    });
    const documents = new DocumentRepository(db, () => TS, testProtection());
    expect(documents.download(1)).toMatchObject({
      document: { name: 'Manual.pdf', itemId: 1, journalEntryId: 1 },
      content: DOCUMENT_CONTENT,
    });
    expect(db.prepare('SELECT name, content FROM documents').get()).not.toMatchObject({
      name: 'Manual.pdf',
      content: DOCUMENT_CONTENT,
    });
    expect(new MaintenanceRepository(db, () => TS).get(1)).toMatchObject({
      title: 'Service heat pump',
      itemId: 1,
      intervalMonths: 12,
      nextDueDate: '2027-01-01',
      lastCompletedDate: '2026-01-01',
    });
    expect(new MeterRepository(db, () => TS).get(1)).toMatchObject({
      commodity: 'electricity',
      valueMilli: 1_234_500,
      readDate: '2026-01-01',
      notes: 'Main meter',
    });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(auth.sessionAccount(token)?.username).toBe('anna');
    expect(auth.credentials('ben')?.account.username).toBe('ben');
    expect(email.get().host).toBe('smtp.example.ch');
  });

  it('keeps documents from older exports and clears only dangling links', () => {
    service.restore(sampleData());
    const legacy: RestorableSharedData = {
      ...sampleData(),
      items: [],
      investmentGoals: [],
      reserveContributions: [],
      journal: [],
      subscriptions: [],
      utilities: [],
    };
    delete legacy.documents;
    delete legacy.maintenance;

    service.restore(legacy);

    const documents = new DocumentRepository(db, () => TS, testProtection());
    expect(documents.list()).toMatchObject([
      { id: 1, name: 'Manual.pdf', itemId: null, journalEntryId: null },
    ]);
    expect(documents.download(1)?.content).toEqual(DOCUMENT_CONTENT);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('keeps maintenance tasks from older exports and clears only dangling item links', () => {
    service.restore(sampleData());
    const legacy: RestorableSharedData = {
      ...sampleData(),
      items: [],
      investmentGoals: [],
      reserveContributions: [],
      journal: [],
      subscriptions: [],
      utilities: [],
      documents: [],
    };
    delete legacy.maintenance;

    service.restore(legacy);

    expect(new MaintenanceRepository(db, () => TS).list()).toMatchObject([
      {
        id: 1,
        title: 'Service heat pump',
        itemId: null,
        nextDueDate: '2027-01-01',
        lastCompletedDate: '2026-01-01',
      },
    ]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('keeps meter readings from older exports', () => {
    service.restore(sampleData());
    const legacy: RestorableSharedData = {
      ...sampleData(),
      items: [],
      investmentGoals: [],
      reserveContributions: [],
      journal: [],
      subscriptions: [],
      utilities: [],
      documents: [],
      maintenance: [],
    };
    delete legacy.meterReadings;

    service.restore(legacy);

    expect(new MeterRepository(db, () => TS).list()).toEqual(sampleData().meterReadings);
  });

  it('replaces meter readings when a current export contains an empty collection', () => {
    service.restore(sampleData());

    service.restore({ ...sampleData(), meterReadings: [] });

    expect(new MeterRepository(db, () => TS).list()).toEqual([]);
  });

  it('keeps goals and contributions from older exports and clears dangling item links', () => {
    service.restore(sampleData());
    const legacy: RestorableSharedData = {
      ...sampleData(),
      items: [],
      journal: [],
      subscriptions: [],
      utilities: [],
      documents: [],
      maintenance: [],
      meterReadings: [],
    };
    delete legacy.investmentGoals;
    delete legacy.reserveContributions;

    service.restore(legacy);

    const investments = new InvestmentRepository(db, () => TS);
    expect(investments.listGoals()).toMatchObject([
      { id: 1, title: 'Replace heat pump', itemId: null, itemName: null },
    ]);
    expect(investments.listContributions()).toEqual(sampleData().reserveContributions);
  });

  it('replaces contributions while preserving goals when only goals are absent', () => {
    service.restore(sampleData());
    const legacy: RestorableSharedData = {
      ...sampleData(),
      reserveContributions: [
        {
          ...sampleData().reserveContributions[0],
          id: 2,
          amountRappen: 50_000,
          contributionDate: '2026-02-01',
        },
      ],
    };
    delete legacy.investmentGoals;

    service.restore(legacy);

    const investments = new InvestmentRepository(db, () => TS);
    expect(investments.listGoals()).toEqual(sampleData().investmentGoals);
    expect(investments.listContributions()).toMatchObject([
      { id: 2, goalId: 1, amountRappen: 50_000 },
    ]);
  });

  it('preserves matching contributions and clears dangling ones when contributions are absent', () => {
    service.restore(sampleData());
    const investments = new InvestmentRepository(db, () => TS);
    investments.createGoal({
      title: 'Old goal',
      itemId: null,
      targetDate: '2027-01-01',
      estimatedCostRappen: 50_000,
      notes: null,
    });
    investments.createContribution(2, {
      amountRappen: 5_000,
      contributionDate: '2026-01-02',
      notes: null,
    });
    const data: RestorableSharedData = {
      ...sampleData(),
      investmentGoals: [{ ...sampleData().investmentGoals[0], title: 'Updated goal' }],
    };
    delete data.reserveContributions;

    service.restore(data);

    expect(investments.listGoals()).toMatchObject([{ id: 1, title: 'Updated goal' }]);
    expect(investments.listContributions()).toMatchObject([{ id: 1, goalId: 1 }]);
  });

  it('clears goals and contributions when current exports contain empty collections', () => {
    service.restore(sampleData());

    service.restore({ ...sampleData(), investmentGoals: [], reserveContributions: [] });

    const investments = new InvestmentRepository(db, () => TS);
    expect(investments.listGoals()).toEqual([]);
    expect(investments.listContributions()).toEqual([]);
  });

  it('rejects an investment goal whose item is missing', () => {
    const data = sampleData();
    data.investmentGoals[0].itemId = 999;

    expect(() => service.restore(data)).toThrow(InvalidSharedDataError);
    expect(db.prepare('SELECT COUNT(*) AS count FROM investment_goals').get()).toEqual({
      count: 0,
    });
  });

  it('rolls back when a contribution refers to a missing preserved goal', () => {
    service.restore(sampleData());
    const data: RestorableSharedData = {
      ...sampleData(),
      reserveContributions: [{ ...sampleData().reserveContributions[0], goalId: 999 }],
    };
    delete data.investmentGoals;
    const tables = ['items', 'investment_goals', 'reserve_contributions', 'users'];
    const before = snapshot(tables);

    expect(() => service.restore(data)).toThrow(InvalidSharedDataError);
    expect(snapshot(tables)).toEqual(before);
  });

  it('rolls back everything when a reference is invalid', () => {
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (99, 'Old', '2020-01-01', 'x', 'x')",
    ).run();
    const data = sampleData();
    data.journal[0].itemId = 999;
    const before = snapshot(['items', 'journal_entries', 'users']);

    expect(() => service.restore(data)).toThrow(InvalidSharedDataError);
    expect(snapshot(['items', 'journal_entries', 'users'])).toEqual(before);
  });

  it('rolls back everything when a maintenance task reference is invalid', () => {
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (99, 'Old', '2020-01-01', 'x', 'x')",
    ).run();
    const data = sampleData();
    data.maintenance[0].itemId = 999;
    const tables = ['items', 'journal_entries', 'documents', 'maintenance_tasks', 'users'];
    const before = snapshot(tables);

    expect(() => service.restore(data)).toThrow(InvalidSharedDataError);
    expect(snapshot(tables)).toEqual(before);
  });

  it('rolls back everything when a meter-reading commodity date is duplicated', () => {
    service.restore(sampleData());
    const data = sampleData();
    data.meterReadings.push({ ...data.meterReadings[0], id: 2 });
    const tables = ['items', 'documents', 'maintenance_tasks', 'meter_readings', 'users'];
    const before = snapshot(tables);

    expect(() => service.restore(data)).toThrow(InvalidSharedDataError);
    expect(snapshot(tables)).toEqual(before);
  });

  it('rejects a document whose size does not match its content', () => {
    const data = sampleData();
    data.documents[0].sizeBytes += 1;

    expect(() => service.restore(data)).toThrow('inconsistent size');
    expect(db.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({ count: 0 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM items').get()).toEqual({ count: 0 });
  });

  it('rejects inconsistent utility-bill metadata before changing data', () => {
    const data = sampleData();
    data.utilities.push({ ...data.utilities[0], id: 2, invoiceNumber: 'OTHER' });
    expect(() => service.restore(data)).toThrow('inconsistent metadata');
    expect(db.prepare('SELECT COUNT(*) AS count FROM items').get()).toEqual({ count: 0 });
  });

  function snapshot(tables: string[]): Record<string, unknown> {
    return Object.fromEntries(
      tables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]),
    );
  }
});
