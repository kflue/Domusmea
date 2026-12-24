import express, { Response, Router } from 'express';
import { BackupError, PortableCollections } from '../../shared/backup';
import { jsonErrors, validationError } from '../api-errors';
import { clearSessionCookie } from '../auth/access-control';
import { backupDownloadInputSchema, backupRestoreInputSchema } from './backup-input';
import { InvalidBackupError } from './backup-crypto';
import { BackupService, BackupTooLargeError } from './backup-service';

interface BackupRouterServices {
  backup: () => BackupService;
  collections: () => PortableCollections;
  today: () => string;
  secureCookies?: boolean;
}

export function createBackupRouter(services: BackupRouterServices): Router {
  const router = express.Router();
  let operationRunning = false;
  const beginOperation = (res: Response): boolean => {
    if (operationRunning) {
      res.status(429).json({ error: 'backup-busy' } satisfies BackupError);
      return false;
    }
    operationRunning = true;
    return true;
  };

  router.get('/export', (_req, res) => {
    const data = services.backup().createExport(services.collections());
    res.set('Cache-Control', 'no-store');
    res.attachment(`domusmea-${services.today()}.json`);
    res.json(data);
  });

  router.post('/download', express.json({ limit: '16kb' }), async (req, res, next) => {
    const input = backupDownloadInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    if (!beginOperation(res)) {
      return;
    }
    try {
      const data = await services.backup().createEncryptedBackup(input.data.passphrase);
      res.set('Cache-Control', 'no-store');
      res.attachment(`domusmea-${services.today()}.dmbackup`);
      res.type('application/octet-stream').send(data);
    } catch (error) {
      backupError(error, res, next);
    } finally {
      operationRunning = false;
    }
  });

  router.post('/restore', express.json({ limit: '96mb' }), async (req, res, next) => {
    const input = backupRestoreInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    const data = Buffer.from(input.data.data, 'base64');
    if (data.toString('base64') !== input.data.data) {
      res.status(400).json({ error: 'invalid-backup' } satisfies BackupError);
      return;
    }
    if (!beginOperation(res)) {
      return;
    }
    try {
      await services.backup().restoreEncryptedBackup(data, input.data.passphrase);
      clearSessionCookie(req, res, services.secureCookies);
      res.status(204).end();
    } catch (error) {
      backupError(error, res, next);
    } finally {
      operationRunning = false;
    }
  });

  router.use(jsonErrors);
  return router;
}

function backupError(error: unknown, res: Response, next: (error: unknown) => void): void {
  if (error instanceof BackupTooLargeError) {
    res.status(413).json({ error: 'backup-too-large' } satisfies BackupError);
    return;
  }
  if (error instanceof InvalidBackupError) {
    res.status(400).json({
      error: 'invalid-backup',
      message: error.message,
    } satisfies BackupError);
    return;
  }
  next(error);
}
