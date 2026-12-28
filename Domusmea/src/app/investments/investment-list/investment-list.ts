import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatChf, formatDate } from '../../../shared/format';
import { InvestmentPlan, InvestmentStatus, ReserveContribution } from '../../../shared/investments';
import { AuthApi } from '../../auth/auth-api';
import { ConfirmDelete } from '../../shared/confirm-delete';
import { InvestmentsApi } from '../investments-api';

@Component({
  selector: 'app-investment-list',
  imports: [RouterLink, ConfirmDelete],
  templateUrl: './investment-list.html',
})
export class InvestmentListPage {
  private readonly api = inject(InvestmentsApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthApi);

  protected readonly list = this.api.list;
  protected readonly goals = computed(() => (this.list.hasValue() ? this.list.value().goals : []));
  protected readonly canWrite = computed(() => this.auth.can('items:write'));
  protected readonly deleteError = signal('');
  protected readonly formatChf = formatChf;
  protected readonly formatDate = formatDate;

  protected statusLabel(status: InvestmentStatus): string {
    const labels: Record<InvestmentStatus, string> = {
      planned: 'Planned',
      'due-soon': 'Due soon',
      overdue: 'Overdue',
      'fully-funded': 'Fully funded',
    };
    return labels[status];
  }

  protected statusClass(status: InvestmentStatus): string {
    const classes: Record<InvestmentStatus, string> = {
      planned: 'bg-blue-100 text-blue-800',
      'due-soon': 'bg-yellow-100 text-yellow-800',
      overdue: 'bg-red-100 text-red-800',
      'fully-funded': 'bg-green-100 text-green-800',
    };
    return `inline-block rounded px-2 py-1 text-sm whitespace-nowrap ${classes[status]}`;
  }

  protected reserveLabel(plan: InvestmentPlan): string {
    return plan.status === 'overdue' ? 'Catch-up reserve' : 'Monthly reserve';
  }

  protected contributionName(contribution: ReserveContribution): string {
    return `Reserve ${formatDate(contribution.contributionDate)}`;
  }

  protected async deleteGoal(plan: InvestmentPlan): Promise<void> {
    this.deleteError.set('');
    try {
      await this.api.deleteGoal(plan.id);
      afterNextRender(() => this.document.getElementById('investments-heading')?.focus(), {
        injector: this.injector,
      });
    } catch {
      this.deleteError.set(`“${plan.title}” could not be deleted. Please try again.`);
    }
  }

  protected async deleteContribution(
    plan: InvestmentPlan,
    contribution: ReserveContribution,
  ): Promise<void> {
    this.deleteError.set('');
    try {
      await this.api.deleteContribution(plan.id, contribution.id);
      afterNextRender(() => this.document.getElementById(`goal-${plan.id}`)?.focus(), {
        injector: this.injector,
      });
    } catch {
      this.deleteError.set(
        `“${this.contributionName(contribution)}” could not be deleted. Please try again.`,
      );
    }
  }
}
