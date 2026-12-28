import { addMonths } from './calendar';

export const INVESTMENT_TEXT_MAX_LENGTH = 180;
export const INVESTMENT_NOTES_MAX_LENGTH = 1_000;
export const MAX_INVESTMENT_RAPPEN = 100_000_000;
export const INVESTMENT_DUE_SOON_MONTHS = 6;

export type InvestmentStatus = 'planned' | 'due-soon' | 'overdue' | 'fully-funded';

export interface InvestmentItemOption {
  id: number;
  name: string;
}

export interface InvestmentGoalInput {
  title: string;
  itemId: number | null;
  targetDate: string;
  estimatedCostRappen: number;
  notes: string | null;
}

export interface InvestmentGoal extends InvestmentGoalInput {
  id: number;
  itemName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReserveContributionInput {
  amountRappen: number;
  contributionDate: string;
  notes: string | null;
}

export interface ReserveContribution extends ReserveContributionInput {
  id: number;
  goalId: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentPlan extends InvestmentGoal {
  contributions: ReserveContribution[];
  savedRappen: number;
  remainingRappen: number;
  monthlyReserveRappen: number;
  monthsRemaining: number;
  progressPercent: number;
  status: InvestmentStatus;
}

export interface InvestmentPlannerList {
  today: string;
  goals: InvestmentPlan[];
  items: InvestmentItemOption[];
}

export function buildInvestmentPlan(
  goal: InvestmentGoal,
  contributions: readonly ReserveContribution[],
  today: string,
): InvestmentPlan {
  const own = contributions
    .filter((contribution) => contribution.goalId === goal.id)
    .sort((a, b) => b.contributionDate.localeCompare(a.contributionDate) || b.id - a.id);
  const savedRappen = own.reduce((sum, contribution) => sum + contribution.amountRappen, 0);
  const remainingRappen = Math.max(0, goal.estimatedCostRappen - savedRappen);
  const monthsRemaining = Math.max(0, calendarMonthsBetween(today, goal.targetDate));
  const monthlyReserveRappen =
    remainingRappen === 0 ? 0 : Math.ceil(remainingRappen / Math.max(1, monthsRemaining));
  const status: InvestmentStatus =
    remainingRappen === 0
      ? 'fully-funded'
      : goal.targetDate < today
        ? 'overdue'
        : goal.targetDate <= addMonths(today, INVESTMENT_DUE_SOON_MONTHS)
          ? 'due-soon'
          : 'planned';
  return {
    ...goal,
    contributions: own,
    savedRappen,
    remainingRappen,
    monthlyReserveRappen,
    monthsRemaining,
    progressPercent: Math.min(
      100,
      Math.round((savedRappen / goal.estimatedCostRappen) * 1000) / 10,
    ),
    status,
  };
}

function calendarMonthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split('-').map(Number);
  const [toYear, toMonth] = to.split('-').map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
}
