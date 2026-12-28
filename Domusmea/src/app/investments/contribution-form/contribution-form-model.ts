import { ReserveContribution, ReserveContributionInput } from '../../../shared/investments';
import { parseChf, rappenToChfText } from '../../shared/chf-input';

export interface ContributionFormModel {
  amount: string;
  contributionDate: string;
  notes: string;
}

export function newContributionForm(today: string): ContributionFormModel {
  return { amount: '', contributionDate: today, notes: '' };
}

export function toFormModel(contribution: ReserveContribution): ContributionFormModel {
  return {
    amount: rappenToChfText(contribution.amountRappen),
    contributionDate: contribution.contributionDate,
    notes: contribution.notes ?? '',
  };
}

export function toReserveContributionInput(model: ContributionFormModel): ReserveContributionInput {
  const amountRappen = parseChf(model.amount);
  if (typeof amountRappen !== 'number' || amountRappen <= 0) {
    throw new Error('Invalid reserve contribution.');
  }
  return {
    amountRappen,
    contributionDate: model.contributionDate,
    notes: model.notes.trim() || null,
  };
}
