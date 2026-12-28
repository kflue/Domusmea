import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  InvestmentGoalInput,
  InvestmentPlannerList,
  InvestmentPlan,
  ReserveContributionInput,
} from '../../shared/investments';

export const INVESTMENTS_URL = '/api/investments';

@Service()
export class InvestmentsApi {
  private readonly http = inject(HttpClient);

  readonly list = httpResource<InvestmentPlannerList>(() => INVESTMENTS_URL);

  async createGoal(input: InvestmentGoalInput): Promise<InvestmentPlan> {
    const plan = await firstValueFrom(this.http.post<InvestmentPlan>(INVESTMENTS_URL, input));
    this.list.reload();
    return plan;
  }

  async updateGoal(id: number, input: InvestmentGoalInput): Promise<InvestmentPlan> {
    const plan = await firstValueFrom(
      this.http.put<InvestmentPlan>(`${INVESTMENTS_URL}/${id}`, input),
    );
    this.list.reload();
    return plan;
  }

  async deleteGoal(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${INVESTMENTS_URL}/${id}`));
    this.list.reload();
  }

  async createContribution(
    goalId: number,
    input: ReserveContributionInput,
  ): Promise<InvestmentPlan> {
    const plan = await firstValueFrom(
      this.http.post<InvestmentPlan>(`${INVESTMENTS_URL}/${goalId}/contributions`, input),
    );
    this.list.reload();
    return plan;
  }

  async updateContribution(
    goalId: number,
    contributionId: number,
    input: ReserveContributionInput,
  ): Promise<InvestmentPlan> {
    const plan = await firstValueFrom(
      this.http.put<InvestmentPlan>(
        `${INVESTMENTS_URL}/${goalId}/contributions/${contributionId}`,
        input,
      ),
    );
    this.list.reload();
    return plan;
  }

  async deleteContribution(goalId: number, contributionId: number): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${INVESTMENTS_URL}/${goalId}/contributions/${contributionId}`),
    );
    this.list.reload();
  }
}
