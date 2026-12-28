import { DatabaseSync } from 'node:sqlite';
import {
  buildInvestmentPlan,
  InvestmentGoal,
  InvestmentGoalInput,
  InvestmentItemOption,
  InvestmentPlan,
  ReserveContribution,
  ReserveContributionInput,
} from '../../shared/investments';

interface GoalRow {
  id: number;
  title: string;
  item_id: number | null;
  item_name: string | null;
  target_date: string;
  estimated_cost_rappen: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface ContributionRow {
  id: number;
  goal_id: number;
  amount_rappen: number;
  contribution_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const GOAL_COLUMNS = `g.id, g.title, g.item_id, i.name AS item_name, g.target_date,
  g.estimated_cost_rappen, g.notes, g.created_at, g.updated_at`;
const GOAL_FROM = 'FROM investment_goals g LEFT JOIN items i ON i.id = g.item_id';

export class InvalidInvestmentReferenceError extends Error {}

export class InvestmentRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string,
  ) {}

  list(today: string): InvestmentPlan[] {
    const contributions = this.listContributions();
    return this.listGoals().map((goal) => buildInvestmentPlan(goal, contributions, today));
  }

  listGoals(): InvestmentGoal[] {
    return this.goals();
  }

  listContributions(): ReserveContribution[] {
    return this.contributions();
  }

  get(id: number, today: string): InvestmentPlan | undefined {
    const goal = this.goal(id);
    return goal && buildInvestmentPlan(goal, this.contributions(id), today);
  }

  itemOptions(): InvestmentItemOption[] {
    return this.db
      .prepare('SELECT id, name FROM items ORDER BY name COLLATE NOCASE, id')
      .all()
      .map((row) => {
        const item = row as unknown as InvestmentItemOption;
        return { id: item.id, name: item.name };
      });
  }

  createGoal(input: InvestmentGoalInput): InvestmentGoal {
    this.assertItem(input.itemId);
    const now = this.now();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO investment_goals
           (title, item_id, target_date, estimated_cost_rappen, notes, created_at, updated_at)
         VALUES (:title, :itemId, :targetDate, :estimatedCostRappen, :notes, :now, :now)`,
      )
      .run({ ...goalParams(input), now });
    return this.goal(Number(lastInsertRowid)) as InvestmentGoal;
  }

  updateGoal(id: number, input: InvestmentGoalInput): InvestmentGoal | undefined {
    if (!this.db.prepare('SELECT 1 FROM investment_goals WHERE id = ?').get(id)) {
      return undefined;
    }
    this.assertItem(input.itemId);
    this.db
      .prepare(
        `UPDATE investment_goals SET title = :title, item_id = :itemId, target_date = :targetDate,
           estimated_cost_rappen = :estimatedCostRappen, notes = :notes, updated_at = :now
         WHERE id = :id`,
      )
      .run({ ...goalParams(input), now: this.now(), id });
    return this.goal(id);
  }

  deleteGoal(id: number): boolean {
    return this.db.prepare('DELETE FROM investment_goals WHERE id = ?').run(id).changes > 0;
  }

  createContribution(
    goalId: number,
    input: ReserveContributionInput,
  ): ReserveContribution | undefined {
    if (!this.db.prepare('SELECT 1 FROM investment_goals WHERE id = ?').get(goalId)) {
      return undefined;
    }
    const now = this.now();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO reserve_contributions
           (goal_id, amount_rappen, contribution_date, notes, created_at, updated_at)
         VALUES (:goalId, :amountRappen, :contributionDate, :notes, :now, :now)`,
      )
      .run({ ...contributionParams(input), goalId, now });
    return this.contribution(Number(lastInsertRowid));
  }

  updateContribution(
    goalId: number,
    contributionId: number,
    input: ReserveContributionInput,
  ): ReserveContribution | undefined {
    const { changes } = this.db
      .prepare(
        `UPDATE reserve_contributions SET amount_rappen = :amountRappen,
           contribution_date = :contributionDate, notes = :notes, updated_at = :now
         WHERE id = :id AND goal_id = :goalId`,
      )
      .run({ ...contributionParams(input), now: this.now(), id: contributionId, goalId });
    return changes ? this.contribution(contributionId) : undefined;
  }

  deleteContribution(goalId: number, contributionId: number): boolean {
    return (
      this.db
        .prepare('DELETE FROM reserve_contributions WHERE id = ? AND goal_id = ?')
        .run(contributionId, goalId).changes > 0
    );
  }

  insertRestoredGoal(goal: InvestmentGoal): void {
    this.db
      .prepare(
        `INSERT INTO investment_goals
           (id, title, item_id, target_date, estimated_cost_rappen, notes, created_at, updated_at)
         VALUES (:id, :title, :itemId, :targetDate, :estimatedCostRappen, :notes, :createdAt, :updatedAt)`,
      )
      .run({
        ...goalParams(goal),
        id: goal.id,
        createdAt: goal.createdAt,
        updatedAt: goal.updatedAt,
      });
  }

  insertRestoredContribution(contribution: ReserveContribution): void {
    this.db
      .prepare(
        `INSERT INTO reserve_contributions
           (id, goal_id, amount_rappen, contribution_date, notes, created_at, updated_at)
         VALUES (:id, :goalId, :amountRappen, :contributionDate, :notes, :createdAt, :updatedAt)`,
      )
      .run({
        ...contributionParams(contribution),
        id: contribution.id,
        goalId: contribution.goalId,
        createdAt: contribution.createdAt,
        updatedAt: contribution.updatedAt,
      });
  }

  private goals(): InvestmentGoal[] {
    const rows = this.db
      .prepare(
        `SELECT ${GOAL_COLUMNS} ${GOAL_FROM}
         ORDER BY g.target_date, g.title COLLATE NOCASE, g.id`,
      )
      .all() as unknown as GoalRow[];
    return rows.map(toGoal);
  }

  private goal(id: number): InvestmentGoal | undefined {
    const row = this.db.prepare(`SELECT ${GOAL_COLUMNS} ${GOAL_FROM} WHERE g.id = ?`).get(id) as
      GoalRow | undefined;
    return row && toGoal(row);
  }

  private contributions(goalId?: number): ReserveContribution[] {
    const rows = this.db
      .prepare(
        `SELECT id, goal_id, amount_rappen, contribution_date, notes, created_at, updated_at
         FROM reserve_contributions
         ${goalId === undefined ? '' : 'WHERE goal_id = ?'}
         ORDER BY contribution_date DESC, id DESC`,
      )
      .all(...(goalId === undefined ? [] : [goalId])) as unknown as ContributionRow[];
    return rows.map(toContribution);
  }

  private contribution(id: number): ReserveContribution | undefined {
    const row = this.db
      .prepare(
        `SELECT id, goal_id, amount_rappen, contribution_date, notes, created_at, updated_at
         FROM reserve_contributions WHERE id = ?`,
      )
      .get(id) as ContributionRow | undefined;
    return row && toContribution(row);
  }

  private assertItem(itemId: number | null): void {
    if (itemId !== null && !this.db.prepare('SELECT 1 FROM items WHERE id = ?').get(itemId)) {
      throw new InvalidInvestmentReferenceError('Unknown item');
    }
  }
}

function goalParams(input: InvestmentGoalInput): Record<string, string | number | null> {
  return {
    title: input.title,
    itemId: input.itemId,
    targetDate: input.targetDate,
    estimatedCostRappen: input.estimatedCostRappen,
    notes: input.notes,
  };
}

function contributionParams(
  input: ReserveContributionInput,
): Record<string, string | number | null> {
  return {
    amountRappen: input.amountRappen,
    contributionDate: input.contributionDate,
    notes: input.notes,
  };
}

function toGoal(row: GoalRow): InvestmentGoal {
  return {
    id: row.id,
    title: row.title,
    itemId: row.item_id,
    itemName: row.item_name,
    targetDate: row.target_date,
    estimatedCostRappen: row.estimated_cost_rappen,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toContribution(row: ContributionRow): ReserveContribution {
  return {
    id: row.id,
    goalId: row.goal_id,
    amountRappen: row.amount_rappen,
    contributionDate: row.contribution_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
