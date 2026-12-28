import express, { Router } from 'express';
import { MaintenanceError, MaintenanceList } from '../../shared/maintenance';
import { jsonErrors, validationError } from '../api-errors';
import { withId } from '../route-params';
import { maintenanceCompleteInputSchema, maintenanceInputSchema } from './maintenance-input';
import { InvalidMaintenanceReferenceError, MaintenanceRepository } from './maintenance-repository';

export function createMaintenanceRouter(
  repository: () => MaintenanceRepository,
  today: () => string,
): Router {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  router.get('/', (_req, res) => {
    res.json({
      today: today(),
      tasks: repository().list(),
      items: repository().itemOptions(),
    } satisfies MaintenanceList);
  });

  router.get('/:id', (req, res) => {
    const task = withId(req.params.id, (id) => repository().get(id));
    if (!task) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.json(task);
  });

  router.post('/', (req, res, next) => {
    const input = maintenanceInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      res.status(201).json(repository().create(input.data));
    } catch (error) {
      if (error instanceof InvalidMaintenanceReferenceError) {
        res.status(400).json({ error: 'invalid', fields: { itemId: ['Unknown item'] } });
        return;
      }
      next(error);
    }
  });

  router.put('/:id', (req, res, next) => {
    const input = maintenanceInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      const task = withId(req.params.id, (id) => repository().update(id, input.data));
      if (!task) {
        res.status(404).json({ error: 'not-found' });
        return;
      }
      res.json(task);
    } catch (error) {
      if (error instanceof InvalidMaintenanceReferenceError) {
        res.status(400).json({ error: 'invalid', fields: { itemId: ['Unknown item'] } });
        return;
      }
      next(error);
    }
  });

  router.post('/:id/complete', (req, res, next) => {
    const input = maintenanceCompleteInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      const result = withId(req.params.id, (id) =>
        repository().complete(id, input.data.completedDate ?? today()),
      );
      if (result === 'paused') {
        res.status(409).json({ error: 'task-paused' } satisfies MaintenanceError);
        return;
      }
      if (!result) {
        res.status(404).json({ error: 'not-found' });
        return;
      }
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', (req, res) => {
    const deleted = withId(req.params.id, (id) => repository().delete(id));
    res.status(deleted ? 204 : 404).end();
  });

  router.use(jsonErrors);
  return router;
}
