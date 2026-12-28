import express, { Router } from 'express';
import { InvestmentPlannerList } from '../../shared/investments';
import { jsonErrors, validationError } from '../api-errors';
import { withId } from '../route-params';
import { investmentGoalInputSchema, reserveContributionInputSchema } from './investment-input';
import { InvalidInvestmentReferenceError, InvestmentRepository } from './investment-repository';

export function createInvestmentsRouter(
  repository: () => InvestmentRepository,
  today: () => string,
): Router {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  router.get('/', (_req, res) => {
    const currentDate = today();
    res.json({
      today: currentDate,
      goals: repository().list(currentDate),
      items: repository().itemOptions(),
    } satisfies InvestmentPlannerList);
  });

  router.get('/:id', (req, res) => {
    const plan = withId(req.params.id, (id) => repository().get(id, today()));
    if (!plan) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.json(plan);
  });

  router.post('/', (req, res, next) => {
    const input = investmentGoalInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      const goal = repository().createGoal(input.data);
      res.status(201).json(repository().get(goal.id, today()));
    } catch (error) {
      if (error instanceof InvalidInvestmentReferenceError) {
        res.status(400).json(invalidItemError());
        return;
      }
      next(error);
    }
  });

  router.put('/:id', (req, res, next) => {
    const input = investmentGoalInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    try {
      const goal = withId(req.params.id, (id) => repository().updateGoal(id, input.data));
      if (!goal) {
        res.status(404).json({ error: 'not-found' });
        return;
      }
      res.json(repository().get(goal.id, today()));
    } catch (error) {
      if (error instanceof InvalidInvestmentReferenceError) {
        res.status(400).json(invalidItemError());
        return;
      }
      next(error);
    }
  });

  router.delete('/:id', (req, res) => {
    const deleted = withId(req.params.id, (id) => repository().deleteGoal(id));
    res.status(deleted ? 204 : 404).end();
  });

  router.post('/:id/contributions', (req, res) => {
    const input = reserveContributionInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    const contribution = withId(req.params.id, (goalId) =>
      repository().createContribution(goalId, input.data),
    );
    if (!contribution) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.status(201).json(repository().get(contribution.goalId, today()));
  });

  router.put('/:id/contributions/:contributionId', (req, res) => {
    const input = reserveContributionInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json(validationError(input.error));
      return;
    }
    const contribution = withId(req.params.id, (goalId) =>
      withId(req.params.contributionId, (contributionId) =>
        repository().updateContribution(goalId, contributionId, input.data),
      ),
    );
    if (!contribution) {
      res.status(404).json({ error: 'not-found' });
      return;
    }
    res.json(repository().get(contribution.goalId, today()));
  });

  router.delete('/:id/contributions/:contributionId', (req, res) => {
    const deleted = withId(req.params.id, (goalId) =>
      withId(req.params.contributionId, (contributionId) =>
        repository().deleteContribution(goalId, contributionId),
      ),
    );
    res.status(deleted ? 204 : 404).end();
  });

  router.use(jsonErrors);
  return router;
}

function invalidItemError() {
  return { error: 'invalid', fields: { itemId: ['Unknown item'] } };
}
