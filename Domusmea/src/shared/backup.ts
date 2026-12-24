import { Item } from './item';
import { JournalEntry } from './journal';
import { Subscription } from './subscription';
import { UtilityEntry } from './utility';

export const BACKUP_PASSPHRASE_MIN_LENGTH = 12;
export const BACKUP_PASSPHRASE_MAX_LENGTH = 256;
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
export const RESTORE_CONFIRMATION = 'RESTORE';

export interface BackupDownloadInput {
  passphrase: string;
}

export interface BackupRestoreInput extends BackupDownloadInput {
  confirmation: typeof RESTORE_CONFIRMATION;
  data: string;
}

export interface PortableCollections {
  items: Item[];
  journal: JournalEntry[];
  subscriptions: Subscription[];
  utilities: UtilityEntry[];
}

export interface PortableData extends PortableCollections {
  format: 'domusmea-portable-data';
  version: 1;
  exportedAt: string;
}

export type BackupErrorCode = 'invalid-backup' | 'backup-too-large' | 'backup-busy';

export interface BackupError {
  error: BackupErrorCode;
  message?: string;
}
