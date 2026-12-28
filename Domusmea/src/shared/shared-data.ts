import { PortableDocument } from './documents';
import { Item } from './item';
import { InvestmentGoal, ReserveContribution } from './investments';
import { JournalEntry } from './journal';
import { MaintenanceTask } from './maintenance';
import { MeterReading } from './meters';
import { Subscription } from './subscription';
import { UtilityEntry } from './utility';

export const RESTORE_CONFIRMATION = 'RESTORE';
export const MAX_SHARED_DATA_BYTES = 32 * 1024 * 1024;

export interface PortableCollections {
  items: Item[];
  investmentGoals: InvestmentGoal[];
  reserveContributions: ReserveContribution[];
  journal: JournalEntry[];
  subscriptions: Subscription[];
  utilities: UtilityEntry[];
  documents: PortableDocument[];
  maintenance: MaintenanceTask[];
  meterReadings: MeterReading[];
}

export interface PortableData extends PortableCollections {
  format: 'domusmea-shared-data';
  version: 1;
  exportedAt: string;
}

export type RestorableSharedData = Omit<
  PortableData,
  'documents' | 'maintenance' | 'meterReadings' | 'investmentGoals' | 'reserveContributions'
> & {
  documents?: PortableDocument[];
  maintenance?: MaintenanceTask[];
  meterReadings?: MeterReading[];
  investmentGoals?: InvestmentGoal[];
  reserveContributions?: ReserveContribution[];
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
