import { z } from 'zod';
import {
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_NAME_MAX_LENGTH,
  DocumentInput,
} from '../../shared/documents';
import { singleLine } from '../text-validation';

const optionalId = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
  .nullish()
  .transform((value) => value ?? null);

const optionalQueryId = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  z.union([
    z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number),
    z.null(),
  ]),
);

export const documentNameSchema = singleLine(DOCUMENT_NAME_MAX_LENGTH).min(1);

export const documentInputSchema = z.strictObject({
  name: documentNameSchema,
  mediaType: z.enum(DOCUMENT_MEDIA_TYPES),
  itemId: optionalId,
  journalEntryId: optionalId,
}) satisfies z.ZodType<DocumentInput, unknown>;

export const documentUploadSchema = z.strictObject({
  name: documentNameSchema,
  itemId: optionalQueryId,
  journalEntryId: optionalQueryId,
});
