import { z } from 'zod';
import {
  BACKUP_PASSPHRASE_MAX_LENGTH,
  BACKUP_PASSPHRASE_MIN_LENGTH,
  MAX_BACKUP_BYTES,
  RESTORE_CONFIRMATION,
} from '../../shared/backup';

const passphrase = z.string().min(BACKUP_PASSPHRASE_MIN_LENGTH).max(BACKUP_PASSPHRASE_MAX_LENGTH);

export const backupDownloadInputSchema = z.object({ passphrase }).strict();

export const backupRestoreInputSchema = z
  .object({
    passphrase,
    confirmation: z.literal(RESTORE_CONFIRMATION),
    data: z
      .string()
      .min(1)
      .max(Math.ceil(MAX_BACKUP_BYTES / 3) * 4 + 4)
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  })
  .strict();
