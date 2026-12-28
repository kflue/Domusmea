import { describe, expect, it } from 'vitest';
import { buildInvestmentPlan, InvestmentGoal, ReserveContribution } from './investments';

const TS = '2026-01-01T00:00:00.000Z';
const GOAL: InvestmentGoal = {
  id: 1,
  title: 'Replace heat pump',
  itemId: 7,
  itemName: 'Heat pump',
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: null,
  createdAt: TS,
  updatedAt: TS,
};

function contribution(
  id: number,
  amountRappen: number,
  contributionDate: string,
  goalId = 1,
): ReserveContribution {
  return { id, goalId, amountRappen, contributionDate, notes: null, createdAt: TS, updatedAt: TS };
}

describe('investment reserve planning', () => {
  it('calculates savings, remaining cost, monthly reserve and progress', () => {
    const plan = buildInvestmentPlan(
      GOAL,
      [contribution(1, 20_000, '2026-01-01'), contribution(2, 30_000, '2026-02-01')],
      '2026-12-28',
    );

    expect(plan).toMatchObject({
      savedRappen: 50_000,
      remainingRappen: 70_000,
      monthsRemaining: 12,
      monthlyReserveRappen: 5_834,
      progressPercent: 41.7,
      status: 'planned',
    });
    expect(plan.contributions.map((entry) => entry.id)).toEqual([2, 1]);
  });

  it('marks goals due within six calendar months', () => {
    const plan = buildInvestmentPlan({ ...GOAL, targetDate: '2027-03-31' }, [], '2026-12-28');

    expect(plan).toMatchObject({
      monthsRemaining: 3,
      monthlyReserveRappen: 40_000,
      progressPercent: 0,
      status: 'due-soon',
    });
  });

  it('requires the remaining amount as catch-up for an overdue goal', () => {
    const plan = buildInvestmentPlan(
      { ...GOAL, targetDate: '2026-11-30' },
      [contribution(1, 10_000, '2026-01-01')],
      '2026-12-28',
    );

    expect(plan).toMatchObject({
      savedRappen: 10_000,
      remainingRappen: 110_000,
      monthsRemaining: 0,
      monthlyReserveRappen: 110_000,
      status: 'overdue',
    });
  });

  it('caps progress and remaining reserve at fully funded, including overfunding', () => {
    const plan = buildInvestmentPlan(
      { ...GOAL, targetDate: '2026-11-30' },
      [contribution(1, 150_000, '2026-01-01')],
      '2026-12-28',
    );

    expect(plan).toMatchObject({
      savedRappen: 150_000,
      remainingRappen: 0,
      monthlyReserveRappen: 0,
      progressPercent: 100,
      status: 'fully-funded',
    });
  });

  it('uses one reserve period for a target later in the current month', () => {
    const plan = buildInvestmentPlan({ ...GOAL, targetDate: '2026-12-31' }, [], '2026-12-28');

    expect(plan).toMatchObject({
      monthsRemaining: 0,
      monthlyReserveRappen: 120_000,
      status: 'due-soon',
    });
  });

  it('includes only contributions belonging to the goal', () => {
    const plan = buildInvestmentPlan(
      GOAL,
      [contribution(1, 20_000, '2026-01-01'), contribution(2, 90_000, '2026-01-02', 99)],
      '2026-12-28',
    );

    expect(plan.savedRappen).toBe(20_000);
    expect(plan.contributions.map((entry) => entry.id)).toEqual([1]);
  });
});
