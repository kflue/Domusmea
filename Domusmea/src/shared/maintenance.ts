import { addDays, addMonths } from './calendar';

export const MAINTENANCE_DUE_SOON_DAYS = 30;
export const MAINTENANCE_INTERVAL_MIN_MONTHS = 1;
export const MAINTENANCE_INTERVAL_MAX_MONTHS = 120;
export const MAINTENANCE_TEXT_MAX_LENGTH = 180;
export const MAINTENANCE_NOTES_MAX_LENGTH = 2_000;

export type MaintenanceStatus = 'paused' | 'overdue' | 'due-today' | 'due-soon' | 'scheduled';

export interface MaintenanceItemOption {
  id: number;
  name: string;
}

export interface MaintenanceInput {
  title: string;
  itemId: number | null;
  intervalMonths: number;
  nextDueDate: string;
  notes: string | null;
  active: boolean;
}

export interface MaintenanceTask extends MaintenanceInput {
  id: number;
  itemName: string | null;
  lastCompletedDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceList {
  today: string;
  tasks: MaintenanceTask[];
  items: MaintenanceItemOption[];
}

export interface MaintenanceCompleteInput {
  completedDate?: string;
}

export interface MaintenanceError {
  error: 'task-paused';
}

export function nextMaintenanceDate(
  dueDate: string,
  intervalMonths: number,
  completedDate: string,
): string {
  if (!Number.isInteger(intervalMonths) || intervalMonths <= 0) {
    throw new RangeError('The maintenance interval must be a positive integer.');
  }
  let next = addMonths(dueDate, intervalMonths);
  while (next <= completedDate) {
    next = addMonths(next, intervalMonths);
  }
  return next;
}

export function maintenanceStatus(
  task: Pick<MaintenanceTask, 'active' | 'nextDueDate'>,
  today: string,
): MaintenanceStatus {
  if (!task.active) {
    return 'paused';
  }
  if (task.nextDueDate < today) {
    return 'overdue';
  }
  if (task.nextDueDate === today) {
    return 'due-today';
  }
  return task.nextDueDate <= addDays(today, MAINTENANCE_DUE_SOON_DAYS) ? 'due-soon' : 'scheduled';
}

export function formatMaintenanceInterval(months: number): string {
  if (months === 1) {
    return 'Monthly';
  }
  if (months === 12) {
    return 'Yearly';
  }
  if (months % 12 === 0) {
    const years = months / 12;
    return `${years} years`;
  }
  return `${months} months`;
}
