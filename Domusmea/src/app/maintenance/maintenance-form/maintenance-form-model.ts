import { MaintenanceInput, MaintenanceTask } from '../../../shared/maintenance';

export interface MaintenanceFormModel {
  title: string;
  itemId: string;
  intervalMonths: number;
  nextDueDate: string;
  notes: string;
  active: boolean;
}

export function newMaintenanceForm(today: string): MaintenanceFormModel {
  return {
    title: '',
    itemId: '',
    intervalMonths: 12,
    nextDueDate: today,
    notes: '',
    active: true,
  };
}

export function toFormModel(task: MaintenanceTask): MaintenanceFormModel {
  return {
    title: task.title,
    itemId: task.itemId === null ? '' : String(task.itemId),
    intervalMonths: task.intervalMonths,
    nextDueDate: task.nextDueDate,
    notes: task.notes ?? '',
    active: task.active,
  };
}

export function toMaintenanceInput(model: MaintenanceFormModel): MaintenanceInput {
  return {
    title: model.title.trim(),
    itemId: model.itemId ? Number(model.itemId) : null,
    intervalMonths: model.intervalMonths,
    nextDueDate: model.nextDueDate,
    notes: model.notes.trim() || null,
    active: model.active,
  };
}
