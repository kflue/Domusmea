import { z } from 'zod';
import { MAX_DOCUMENT_BYTES, PortableDocument } from '../../shared/documents';
import { Item } from '../../shared/item';
import { InvestmentGoal, ReserveContribution } from '../../shared/investments';
import { JournalEntry } from '../../shared/journal';
import { MaintenanceTask } from '../../shared/maintenance';
import { MeterReading } from '../../shared/meters';
import { RestorableSharedData, RESTORE_CONFIRMATION } from '../../shared/shared-data';
import { Subscription } from '../../shared/subscription';
import { UtilityEntry } from '../../shared/utility';
import { documentInputSchema } from '../documents/document-input';
import { itemInputSchema } from '../items/item-input';
import {
  investmentGoalInputSchema,
  reserveContributionInputSchema,
} from '../investments/investment-input';
import { journalEntryInputSchema } from '../journal/journal-input';
import { maintenanceInputSchema } from '../maintenance/maintenance-input';
import { meterReadingInputSchema } from '../meters/meter-input';
import { subscriptionInputSchema } from '../subscriptions/subscription-input';
import { utilityEntryInputSchema } from '../utilities/utility-input';

const metadataSchema = z.strictObject({
  id: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const portableDocumentFieldsSchema = z.strictObject({
  sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES),
  contentBase64: z
    .base64()
    .min(4)
    .max(4 * Math.ceil(MAX_DOCUMENT_BYTES / 3)),
});

const envelopeSchema = z.strictObject({
  format: z.literal('domusmea-shared-data'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  items: z.array(z.unknown()).max(100_000),
  investmentGoals: z.array(z.unknown()).max(100_000).optional(),
  reserveContributions: z.array(z.unknown()).max(100_000).optional(),
  journal: z.array(z.unknown()).max(100_000),
  subscriptions: z.array(z.unknown()).max(100_000),
  utilities: z.array(z.unknown()).max(100_000),
  documents: z.array(z.unknown()).max(100_000).optional(),
  maintenance: z.array(z.unknown()).max(100_000).optional(),
  meterReadings: z.array(z.unknown()).max(100_000).optional(),
});

export const sharedDataRestoreInputSchema = z.strictObject({
  confirmation: z.literal(RESTORE_CONFIRMATION),
  data: z.unknown(),
});

export function parsePortableData(value: unknown): RestorableSharedData {
  const {
    documents,
    maintenance,
    meterReadings,
    investmentGoals,
    reserveContributions,
    ...envelope
  } = envelopeSchema.parse(value);
  return {
    ...envelope,
    items: envelope.items.map(parseItem),
    ...(investmentGoals !== undefined
      ? { investmentGoals: investmentGoals.map(parseInvestmentGoal) }
      : {}),
    ...(reserveContributions !== undefined
      ? { reserveContributions: reserveContributions.map(parseReserveContribution) }
      : {}),
    journal: envelope.journal.map(parseJournalEntry),
    subscriptions: envelope.subscriptions.map(parseSubscription),
    utilities: envelope.utilities.map(parseUtilityEntry),
    ...(documents !== undefined ? { documents: documents.map(parseDocument) } : {}),
    ...(maintenance !== undefined ? { maintenance: maintenance.map(parseMaintenance) } : {}),
    ...(meterReadings !== undefined ? { meterReadings: meterReadings.map(parseMeterReading) } : {}),
  };
}

function parseItem(value: unknown): Item {
  const record = asRecord(value);
  const input = itemInputSchema.parse(omit(record, ['id', 'createdAt', 'updatedAt']));
  return { ...input, ...metadata(record) } as Item;
}

function parseInvestmentGoal(value: unknown): InvestmentGoal {
  const record = asRecord(value);
  const input = investmentGoalInputSchema.parse(
    omit(record, ['id', 'itemName', 'createdAt', 'updatedAt']),
  );
  return {
    ...input,
    ...metadata(record),
    itemName: typeof record['itemName'] === 'string' ? record['itemName'] : null,
  };
}

function parseReserveContribution(value: unknown): ReserveContribution {
  const record = asRecord(value);
  const input = reserveContributionInputSchema.parse(
    omit(record, ['id', 'goalId', 'createdAt', 'updatedAt']),
  );
  return {
    ...input,
    goalId: z.number().int().positive().parse(record['goalId']),
    ...metadata(record),
  };
}

function parseJournalEntry(value: unknown): JournalEntry {
  const record = asRecord(value);
  const input = journalEntryInputSchema.parse(
    omit(record, ['id', 'itemName', 'createdAt', 'updatedAt']),
  );
  return {
    ...input,
    ...metadata(record),
    itemName: typeof record['itemName'] === 'string' ? record['itemName'] : null,
  } as JournalEntry;
}

function parseSubscription(value: unknown): Subscription {
  const record = asRecord(value);
  const input = subscriptionInputSchema.parse(omit(record, ['id', 'createdAt', 'updatedAt']));
  return { ...input, ...metadata(record) } as Subscription;
}

function parseUtilityEntry(value: unknown): UtilityEntry {
  const record = asRecord(value);
  const input = utilityEntryInputSchema.parse(
    omit(record, ['id', 'billId', 'createdAt', 'updatedAt']),
  );
  return {
    ...input,
    invoiceNumber: input.invoiceNumber ?? null,
    notes: input.notes ?? null,
    billId: z.number().int().positive().parse(record['billId']),
    ...metadata(record),
  } as UtilityEntry;
}

function parseMaintenance(value: unknown): MaintenanceTask {
  const record = asRecord(value);
  const input = maintenanceInputSchema.parse(
    omit(record, ['id', 'itemName', 'lastCompletedDate', 'createdAt', 'updatedAt']),
  );
  return {
    ...input,
    ...metadata(record),
    itemName: typeof record['itemName'] === 'string' ? record['itemName'] : null,
    lastCompletedDate: z.iso.date().nullable().parse(record['lastCompletedDate']),
  };
}

function parseMeterReading(value: unknown): MeterReading {
  const record = asRecord(value);
  const input = meterReadingInputSchema.parse(omit(record, ['id', 'createdAt', 'updatedAt']));
  return { ...input, ...metadata(record) };
}

function parseDocument(value: unknown): PortableDocument {
  const record = asRecord(value);
  const input = documentInputSchema.parse(
    omit(record, ['id', 'sizeBytes', 'contentBase64', 'createdAt', 'updatedAt']),
  );
  const fields = portableDocumentFieldsSchema.parse(pick(record, ['sizeBytes', 'contentBase64']));
  return { ...input, ...metadata(record), ...fields };
}

function metadata(record: Record<string, unknown>): z.infer<typeof metadataSchema> {
  return metadataSchema.parse(pick(record, ['id', 'createdAt', 'updatedAt']));
}

function asRecord(value: unknown): Record<string, unknown> {
  return z.record(z.string(), z.unknown()).parse(value);
}

function pick(record: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map((key) => [key, record[key]]));
}

function omit(record: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
}
