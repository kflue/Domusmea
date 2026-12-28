import express, { Router } from 'express';
import { analyzeMeterReadings, MeterList } from '../../shared/meters';
import { jsonErrors, validationError } from '../api-errors';
import { withId } from '../route-params';
import { meterReadingInputSchema } from './meter-input';
import { DuplicateMeterReadingError, MeterRepository } from './meter-repository';

export function createMetersRouter(repository: () => MeterRepository): Router {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  router.get('/', (_req, res) => {
    const readings = repository().list();
    res.json({ readings, insights: analyzeMeterReadings(readings) } satisfies MeterList);
  });

  router.get('/:id', (req, res) => {
    const reading = withId(req.params.id, (id) => repository().get(id));
    if (!reading) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.json(reading);
  });

  router.post('/', (req, res, next) => {
    const input = meterReadingInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      res.status(201).json(repository().create(input.data));
    } catch (error) {
      if (error instanceof DuplicateMeterReadingError) {
        res.status(400).json(duplicateError());
        return;
      }
      next(error);
    }
  });

  router.put('/:id', (req, res, next) => {
    const input = meterReadingInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      const reading = withId(req.params.id, (id) => repository().update(id, input.data));
      if (!reading) {
        res.status(404).json({ error: 'not-found' });
        return;
      }
      res.json(reading);
    } catch (error) {
      if (error instanceof DuplicateMeterReadingError) {
        res.status(400).json(duplicateError());
        return;
      }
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

function duplicateError() {
  return {
    error: 'invalid',
    fields: { readDate: ['A reading already exists for this commodity and date.'] },
  };
}
