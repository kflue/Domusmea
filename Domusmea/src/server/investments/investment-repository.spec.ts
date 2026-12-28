import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvestmentGoalInput, ReserveContributionInput } from '../../shared/investments';
import { openDatabase } from '../db';
import { InvalidInvestmentReferenceError, InvestmentRepository } from './investment-repository';

const TS = '2026-12-28T10:00:00.000Z';
const TODAY = '2026-12-28';
const GOAL: InvestmentGoalInput = {
  title: 'Replace heat pump',
  itemId: 1,
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: 'Offer expected in spring',
};
const CONTRIBUTION: ReserveContributionInput = {
  amountRappen: 20_000,
  contributionDate: '2026-01-01',
  notes: 'First reserve',
};

describe('InvestmentRepository', () => {
  let db: DatabaseSync;
  let repository: InvestmentRepository;

  beforeEach(() => {
    db = openDatabase(':memory:');
    db.prepare(
      "INSERT INTO items (id, name, purchase_date, created_at, updated_at) VALUES (1, 'Heat pump', '2020-01-01', 'x', 'x')",
    ).run();
    repository = new InvestmentRepository(db, () => TS);
  });

  afterEach(() => db.close());

  it('plans goals and contributions with derived reserve figures', () => {
    const goal = repository.createGoal(GOAL);
    expect(goal).toMatchObject({ id: 1, itemName: 'Heat pump', createdAt: TS });
    expect(repository.itemOptions()).toEqual([{ id: 1, name: 'Heat pump' }]);
    expect(repository.get(1, TODAY)).toMatchObject({
      savedRappen: 0,
      remainingRappen: 120_000,
      monthlyReserveRappen: 10_000,
      status: 'planned',
    });

    repository.createContribution(1, CONTRIBUTION);
    repository.createContribution(1, {
      ...CONTRIBUTION,
      amountRappen: 30_000,
      contributionDate: '2026-02-01',
    });
    expect(repository.list(TODAY)[0]).toMatchObject({
      savedRappen: 50_000,
      remainingRappen: 70_000,
      monthlyReserveRappen: 5_834,
      progressPercent: 41.7,
    });
    expect(repository.get(1, TODAY)?.contributions.map((entry) => entry.id)).toEqual([2, 1]);

    repository.updateContribution(1, 2, { ...CONTRIBUTION, amountRappen: 40_000 });
    expect(repository.get(1, TODAY)).toMatchObject({
      savedRappen: 60_000,
      monthlyReserveRappen: 5_000,
    });
    expect(repository.updateContribution(99, 2, CONTRIBUTION)).toBeUndefined();
    expect(repository.deleteContribution(99, 2)).toBe(false);
    expect(repository.deleteContribution(1, 2)).toBe(true);

    repository.updateGoal(1, { ...GOAL, title: 'Install new heat pump', itemId: null });
    expect(repository.get(1, TODAY)).toMatchObject({
      title: 'Install new heat pump',
      itemId: null,
    });
    expect(repository.deleteGoal(1)).toBe(true);
    expect(repository.deleteGoal(1)).toBe(false);
    expect(db.prepare('SELECT COUNT(*) AS count FROM reserve_contributions').get()).toEqual({
      count: 0,
    });
  });

  it('rejects unknown item links', () => {
    expect(() => repository.createGoal({ ...GOAL, itemId: 99 })).toThrow(
      InvalidInvestmentReferenceError,
    );
    repository.createGoal(GOAL);
    expect(() => repository.updateGoal(1, { ...GOAL, itemId: 99 })).toThrow(
      InvalidInvestmentReferenceError,
    );
  });

  it('keeps a goal and its contributions when the linked item is deleted', () => {
    repository.createGoal(GOAL);
    repository.createContribution(1, CONTRIBUTION);
    db.prepare('DELETE FROM items WHERE id = 1').run();

    expect(repository.get(1, TODAY)).toMatchObject({
      itemId: null,
      itemName: null,
      savedRappen: 20_000,
    });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
