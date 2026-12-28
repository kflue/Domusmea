import { z } from 'zod';
import {
  MAX_METER_VALUE_MILLI,
  METER_NOTES_MAX_LENGTH,
  METERED_COMMODITIES,
  MeterReadingInput,
} from '../../shared/meters';
import { optionalMultiLine } from '../text-validation';

export const meterReadingInputSchema = z.strictObject({
  commodity: z.enum(METERED_COMMODITIES),
  valueMilli: z.number().int().min(0).max(MAX_METER_VALUE_MILLI),
  readDate: z.iso.date(),
  notes: optionalMultiLine(METER_NOTES_MAX_LENGTH),
}) satisfies z.ZodType<MeterReadingInput, unknown>;
