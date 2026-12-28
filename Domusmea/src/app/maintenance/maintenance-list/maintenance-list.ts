import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatDate } from '../../../shared/format';
import {
  MaintenanceStatus,
  MaintenanceTask,
  formatMaintenanceInterval,
  maintenanceStatus,
} from '../../../shared/maintenance';
import { AuthApi } from '../../auth/auth-api';
import { ConfirmDelete } from '../../shared/confirm-delete';
import { MaintenanceApi } from '../maintenance-api';

@Component({
  selector: 'app-maintenance-list',
  imports: [RouterLink, ConfirmDelete],
  templateUrl: './maintenance-list.html',
})
export class MaintenanceListPage {
  private readonly api = inject(MaintenanceApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthApi);

  protected readonly list = this.api.list;
  protected readonly tasks = computed(() => (this.list.hasValue() ? this.list.value().tasks : []));
  protected readonly today = computed(() => (this.list.hasValue() ? this.list.value().today : ''));
  protected readonly completionDate = signal('');
  protected readonly completing = signal<number | null>(null);
  protected readonly error = signal('');
  protected readonly actionStatus = signal('');
  protected readonly formatDate = formatDate;
  protected readonly formatInterval = formatMaintenanceInterval;
  protected readonly statusLabels: Record<MaintenanceStatus, string> = {
    paused: 'Paused',
    overdue: 'Overdue',
    'due-today': 'Due today',
    'due-soon': 'Due soon',
    scheduled: 'Scheduled',
  };

  protected statusOf(task: MaintenanceTask): MaintenanceStatus {
    return maintenanceStatus(task, this.today());
  }

  protected statusClass(status: MaintenanceStatus): string {
    const classes: Record<MaintenanceStatus, string> = {
      paused: 'bg-gray-100 text-gray-700',
      overdue: 'bg-red-100 text-red-800',
      'due-today': 'bg-orange-100 text-orange-800',
      'due-soon': 'bg-yellow-100 text-yellow-800',
      scheduled: 'bg-green-100 text-green-800',
    };
    return `inline-block rounded px-2 py-1 text-sm whitespace-nowrap ${classes[status]}`;
  }

  protected async complete(task: MaintenanceTask): Promise<void> {
    this.error.set('');
    this.actionStatus.set('');
    this.completing.set(task.id);
    try {
      const updated = await this.api.complete(task.id, this.completionDate() || this.today());
      this.actionStatus.set(
        `“${task.title}” was completed. The next due date is ${formatDate(updated.nextDueDate)}.`,
      );
    } catch (error) {
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 409
          ? `“${task.title}” is paused. Activate it before completing it.`
          : `“${task.title}” could not be completed. Please try again.`,
      );
    } finally {
      this.completing.set(null);
    }
  }

  protected async delete(task: MaintenanceTask): Promise<void> {
    this.error.set('');
    this.actionStatus.set('');
    try {
      await this.api.delete(task.id);
      this.actionStatus.set(`“${task.title}” was deleted.`);
      afterNextRender(() => this.document.getElementById('maintenance-heading')?.focus(), {
        injector: this.injector,
      });
    } catch {
      this.error.set(`“${task.title}” could not be deleted. Please try again.`);
    }
  }
}
