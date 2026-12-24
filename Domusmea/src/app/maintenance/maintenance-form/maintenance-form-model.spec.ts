import { MaintenanceTask } from '../../../shared/maintenance';
import { newMaintenanceForm, toFormModel, toMaintenanceInput } from './maintenance-form-model';

describe('maintenance form model conversion', () => {
  const task: MaintenanceTask = {
    id: 3,
    title: 'Service heat pump',
    itemId: 7,
    itemName: 'Heat pump',
    intervalMonths: 12,
    nextDueDate: '2027-01-31',
    lastCompletedDate: '2026-01-31',
    notes: 'Annual service',
    active: true,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  };

  it('round-trips a task through the form', () => {
    const model = toFormModel(task);
    expect(model).toMatchObject({ itemId: '7', intervalMonths: 12, active: true });

    const { id, itemName, lastCompletedDate, createdAt, updatedAt, ...input } = task;
    expect(toMaintenanceInput(model)).toEqual(input);
  });

  it('starts a yearly active task and converts blank optional fields', () => {
    const model = {
      ...newMaintenanceForm('2026-11-01'),
      title: '  Clean gutter  ',
      notes: '  ',
    };
    expect(model.intervalMonths).toBe(12);
    expect(model.active).toBe(true);
    expect(toMaintenanceInput(model)).toEqual({
      title: 'Clean gutter',
      itemId: null,
      intervalMonths: 12,
      nextDueDate: '2026-11-01',
      notes: null,
      active: true,
    });
  });
});
