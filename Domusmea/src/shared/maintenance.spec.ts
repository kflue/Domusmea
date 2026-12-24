import { describe, expect, it } from 'vitest';
import { formatMaintenanceInterval, maintenanceStatus, nextMaintenanceDate } from './maintenance';

describe('maintenance recurrence', () => {
  it('advances at least one interval when completed early', () => {
    expect(nextMaintenanceDate('2026-12-01', 12, '2026-11-01')).toBe('2027-12-01');
  });

  it('catches up overdue occurrences without losing the schedule', () => {
    expect(nextMaintenanceDate('2024-01-31', 1, '2024-05-15')).toBe('2024-05-29');
    expect(nextMaintenanceDate('2025-01-01', 12, '2026-11-01')).toBe('2027-01-01');
  });

  it('clamps short months and leap years', () => {
    expect(nextMaintenanceDate('2024-01-31', 1, '2024-01-01')).toBe('2024-02-29');
    expect(nextMaintenanceDate('2023-01-31', 1, '2023-01-01')).toBe('2023-02-28');
  });

  it('rejects a non-positive interval', () => {
    expect(() => nextMaintenanceDate('2026-01-01', 0, '2026-01-01')).toThrow(RangeError);
  });
});

describe('maintenanceStatus', () => {
  const today = '2026-11-01';

  it('distinguishes paused, overdue, today, due soon and scheduled', () => {
    expect(maintenanceStatus({ active: false, nextDueDate: '2020-01-01' }, today)).toBe('paused');
    expect(maintenanceStatus({ active: true, nextDueDate: '2026-10-31' }, today)).toBe('overdue');
    expect(maintenanceStatus({ active: true, nextDueDate: today }, today)).toBe('due-today');
    expect(maintenanceStatus({ active: true, nextDueDate: '2026-12-01' }, today)).toBe('due-soon');
    expect(maintenanceStatus({ active: true, nextDueDate: '2026-12-02' }, today)).toBe('scheduled');
  });
});

describe('formatMaintenanceInterval', () => {
  it('formats common and custom intervals', () => {
    expect(formatMaintenanceInterval(1)).toBe('Monthly');
    expect(formatMaintenanceInterval(12)).toBe('Yearly');
    expect(formatMaintenanceInterval(24)).toBe('2 years');
    expect(formatMaintenanceInterval(6)).toBe('6 months');
  });
});
