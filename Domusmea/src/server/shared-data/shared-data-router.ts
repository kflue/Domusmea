import express, { Response, Router } from 'express';
import { z } from 'zod';
import {
  PortableCollections,
  RestorableSharedData,
  SharedDataError,
} from '../../shared/shared-data';
import { jsonErrors, validationError } from '../api-errors';
import { parsePortableData, sharedDataRestoreInputSchema } from './shared-data-input';
import { InvalidSharedDataError, SharedDataService } from './shared-data-service';

interface SharedDataRouterServices {
  service: () => SharedDataService;
  collections: () => PortableCollections;
  today: () => string;
}

export function createSharedDataRouter(services: SharedDataRouterServices): Router {
  const router = express.Router();
  let restoreRunning = false;

  router.get('/export', (_req, res) => {
    const data = services.service().createExport(services.collections());
    res.set('Cache-Control', 'no-store');
    res.attachment(`domusmea-${services.today()}.json`);
    res.json(data);
  });

  router.post('/restore', express.json({ limit: '36mb' }), (req, res, next) => {
    const input = sharedDataRestoreInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    let data: RestorableSharedData;
    try {
      data = parsePortableData(input.data.data);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json(validationError(error));
        return;
      }
      next(error);
      return;
    }
    if (restoreRunning) {
      res.status(429).json({ error: 'restore-busy' } satisfies SharedDataError);
      return;
    }
    restoreRunning = true;
    try {
      services.service().restore(data);
      res.status(204).end();
    } catch (error) {
      if (error instanceof InvalidSharedDataError) {
        res.status(400).json({
          error: 'invalid-shared-data',
          message: error.message,
        } satisfies SharedDataError);
        return;
      }
      next(error);
    } finally {
      restoreRunning = false;
    }
  });

  router.use((error: unknown, _req: express.Request, res: Response, next: express.NextFunction) => {
    if ((error as { type?: string })?.type === 'entity.too.large') {
      res.status(413).json({ error: 'shared-data-too-large' } satisfies SharedDataError);
      return;
    }
    jsonErrors(error, _req, res, next);
  });
  return router;
}
