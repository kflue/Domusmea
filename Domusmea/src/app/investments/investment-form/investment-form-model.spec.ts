import { describe, expect, it } from 'vitest';
import { InvestmentGoal } from '../../../shared/investments';
import { newInvestmentForm, toFormModel, toInvestmentGoalInput } from './investment-form-model';

describe('investment form model conversion', () => {
  const goal: InvestmentGoal = {
    id: 1,
    title: 'Replace heat pump',
    itemId: 7,
    itemName: 'Heat pump',
    targetDate: '2027-12-31',
    estimatedCostRappen: 120_000,
    notes: 'Planned replacement',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('round-trips a goal through the form', () => {
    const model = toFormModel(goal);
    expect(model).toEqual({
      title: 'Replace heat pump',
      itemId: '7',
      targetDate: '2027-12-31',
      estimatedCost: '1200.00',
      notes: 'Planned replacement',
    });
    const { id, itemName, createdAt, updatedAt, ...input } = goal;
    expect(toInvestmentGoalInput(model)).toEqual(input);
  });

  it('defaults to one year ahead and converts CHF input', () => {
    const model = {
      ...newInvestmentForm('2026-12-28'),
      title: '  New roof  ',
      estimatedCost: "12'000.50",
      notes: '  ',
    };
    expect(model.targetDate).toBe('2027-12-28');
    expect(toInvestmentGoalInput(model)).toEqual({
      title: 'New roof',
      itemId: null,
      targetDate: '2027-12-28',
      estimatedCostRappen: 1_200_050,
      notes: null,
    });
  });

  it('rejects a non-positive estimated cost', () => {
    expect(() =>
      toInvestmentGoalInput({ ...newInvestmentForm('2026-12-28'), estimatedCost: '0' }),
    ).toThrow('Invalid estimated cost.');
  });
});
