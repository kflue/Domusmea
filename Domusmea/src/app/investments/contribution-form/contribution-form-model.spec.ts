import { describe, expect, it } from 'vitest';
import { ReserveContribution } from '../../../shared/investments';
import {
  newContributionForm,
  toFormModel,
  toReserveContributionInput,
} from './contribution-form-model';

describe('contribution form model conversion', () => {
  const contribution: ReserveContribution = {
    id: 3,
    goalId: 1,
    amountRappen: 20_000,
    contributionDate: '2026-01-01',
    notes: 'First reserve',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('round-trips a contribution through the form', () => {
    const model = toFormModel(contribution);
    expect(model).toEqual({
      amount: '200.00',
      contributionDate: '2026-01-01',
      notes: 'First reserve',
    });
    const { id, goalId, createdAt, updatedAt, ...input } = contribution;
    expect(toReserveContributionInput(model)).toEqual(input);
  });

  it('starts today and converts CHF input with trimmed notes', () => {
    const model = { ...newContributionForm('2026-12-28'), amount: "1'000.50", notes: '  ' };
    expect(toReserveContributionInput(model)).toEqual({
      amountRappen: 100_050,
      contributionDate: '2026-12-28',
      notes: null,
    });
  });

  it('rejects a non-positive contribution', () => {
    expect(() =>
      toReserveContributionInput({ ...newContributionForm('2026-12-28'), amount: '0' }),
    ).toThrow('Invalid reserve contribution.');
  });
});
