import { addMonths } from '../../../shared/calendar';
import { InvestmentGoal, InvestmentGoalInput } from '../../../shared/investments';
import { parseChf, rappenToChfText } from '../../shared/chf-input';

export interface InvestmentFormModel {
  title: string;
  itemId: string;
  targetDate: string;
  estimatedCost: string;
  notes: string;
}

export function newInvestmentForm(today: string): InvestmentFormModel {
  return {
    title: '',
    itemId: '',
    targetDate: addMonths(today, 12),
    estimatedCost: '',
    notes: '',
  };
}

export function toFormModel(goal: InvestmentGoal): InvestmentFormModel {
  return {
    title: goal.title,
    itemId: goal.itemId === null ? '' : String(goal.itemId),
    targetDate: goal.targetDate,
    estimatedCost: rappenToChfText(goal.estimatedCostRappen),
    notes: goal.notes ?? '',
  };
}

export function toInvestmentGoalInput(model: InvestmentFormModel): InvestmentGoalInput {
  const estimatedCostRappen = parseChf(model.estimatedCost);
  if (typeof estimatedCostRappen !== 'number' || estimatedCostRappen <= 0) {
    throw new Error('Invalid estimated cost.');
  }
  return {
    title: model.title.trim(),
    itemId: model.itemId ? Number(model.itemId) : null,
    targetDate: model.targetDate,
    estimatedCostRappen,
    notes: model.notes.trim() || null,
  };
}
