import { z } from 'zod';
import { Item } from '../../shared/item';
import { JournalEntry } from '../../shared/journal';
import { PortableData, RESTORE_CONFIRMATION } from '../../shared/shared-data';
import { Subscription } from '../../shared/subscription';
import { UtilityEntry } from '../../shared/utility';
import { itemInputSchema } from '../items/item-input';
import { journalEntryInputSchema } from '../journal/journal-input';
import { subscriptionInputSchema } from '../subscriptions/subscription-input';
import { utilityEntryInputSchema } from '../utilities/utility-input';

const metadataSchema = z.strictObject({
  id: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const envelopeSchema = z.strictObject({
  format: z.literal('domusmea-shared-data'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  items: z.array(z.unknown()).max(100_000),
  journal: z.array(z.unknown()).max(100_000),
  subscriptions: z.array(z.unknown()).max(100_000),
  utilities: z.array(z.unknown()).max(100_000),
});

export const sharedDataRestoreInputSchema = z.strictObject({
  confirmation: z.literal(RESTORE_CONFIRMATION),
  data: z.unknown(),
});

export function parsePortableData(value: unknown): PortableData {
  const envelope = envelopeSchema.parse(value);
  return {
    ...envelope,
    items: envelope.items.map(parseItem),
    journal: envelope.journal.map(parseJournalEntry),
    subscriptions: envelope.subscriptions.map(parseSubscription),
    utilities: envelope.utilities.map(parseUtilityEntry),
  };
}

function parseItem(value: unknown): Item {
  const record = asRecord(value);
  const input = itemInputSchema.parse(omit(record, ['id', 'createdAt', 'updatedAt']));
  return { ...input, ...metadata(record) } as Item;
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
