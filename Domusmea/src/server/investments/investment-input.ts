import { z } from 'zod';
import {
  INVESTMENT_NOTES_MAX_LENGTH,
  INVESTMENT_TEXT_MAX_LENGTH,
  InvestmentGoalInput,
  MAX_INVESTMENT_RAPPEN,
  ReserveContributionInput,
} from '../../shared/investments';
import { optionalMultiLine, singleLine } from '../text-validation';

export const investmentGoalInputSchema = z.strictObject({
  title: singleLine(INVESTMENT_TEXT_MAX_LENGTH).min(1),
  itemId: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .nullish()
    .transform((value) => value ?? null),
  targetDate: z.iso.date(),
  estimatedCostRappen: z.number().int().positive().max(MAX_INVESTMENT_RAPPEN),
  notes: optionalMultiLine(INVESTMENT_NOTES_MAX_LENGTH),
}) satisfies z.ZodType<InvestmentGoalInput, unknown>;

export const reserveContributionInputSchema = z.strictObject({
  amountRappen: z.number().int().positive().max(MAX_INVESTMENT_RAPPEN),
  contributionDate: z.iso.date(),
  notes: optionalMultiLine(INVESTMENT_NOTES_MAX_LENGTH),
}) satisfies z.ZodType<ReserveContributionInput, unknown>;
