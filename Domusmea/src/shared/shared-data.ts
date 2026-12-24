import { PortableDocument } from './documents';
import { Item } from './item';
import { JournalEntry } from './journal';
import { Subscription } from './subscription';
import { UtilityEntry } from './utility';

export const RESTORE_CONFIRMATION = 'RESTORE';
export const MAX_SHARED_DATA_BYTES = 32 * 1024 * 1024;

export interface PortableCollections {
  items: Item[];
  journal: JournalEntry[];
  subscriptions: Subscription[];
  utilities: UtilityEntry[];
  documents: PortableDocument[];
}

export interface PortableData extends PortableCollections {
  format: 'domusmea-shared-data';
  version: 1;
  exportedAt: string;
}

export type RestorableSharedData = Omit<PortableData, 'documents'> & {
  documents?: PortableDocument[];
};

export interface SharedDataRestoreInput {
  confirmation: typeof RESTORE_CONFIRMATION;
  data: RestorableSharedData;
}

export type SharedDataErrorCode = 'invalid-shared-data' | 'shared-data-too-large' | 'restore-busy';

export interface SharedDataError {
  error: SharedDataErrorCode;
  message?: string;
}
