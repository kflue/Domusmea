import { z } from 'zod';
import {
  MAINTENANCE_INTERVAL_MAX_MONTHS,
  MAINTENANCE_INTERVAL_MIN_MONTHS,
  MAINTENANCE_NOTES_MAX_LENGTH,
  MAINTENANCE_TEXT_MAX_LENGTH,
  MaintenanceInput,
} from '../../shared/maintenance';
import { optionalMultiLine, singleLine } from '../text-validation';

export const maintenanceInputSchema = z.strictObject({
  title: singleLine(MAINTENANCE_TEXT_MAX_LENGTH).min(1),
  itemId: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .nullish()
    .transform((value) => value ?? null),
  intervalMonths: z
    .number()
    .int()
    .min(MAINTENANCE_INTERVAL_MIN_MONTHS)
    .max(MAINTENANCE_INTERVAL_MAX_MONTHS),
  nextDueDate: z.iso.date(),
  notes: optionalMultiLine(MAINTENANCE_NOTES_MAX_LENGTH),
  active: z.boolean(),
}) satisfies z.ZodType<MaintenanceInput, unknown>;

export const maintenanceCompleteInputSchema = z.strictObject({
  completedDate: z.iso.date().optional(),
});
