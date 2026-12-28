import { MAX_INVESTMENT_RAPPEN } from '../../shared/investments';
import { parseChf } from '../shared/chf-input';

export function positiveChfError(text: string, requiredMessage: string) {
  const amount = parseChf(text);
  if (amount === null) {
    return { kind: 'required', message: requiredMessage };
  }
  if (amount === undefined || amount <= 0) {
    return {
      kind: 'amount',
      message: 'Enter a positive CHF amount with at most two decimal places.',
    };
  }
  return amount > MAX_INVESTMENT_RAPPEN
    ? { kind: 'max', message: 'The amount is too large.' }
    : undefined;
}
