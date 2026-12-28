import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, max, maxLength, min, submit, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { DEFAULT_TIME_ZONE, todayIn } from '../../../shared/format';
import {
  MAINTENANCE_INTERVAL_MAX_MONTHS,
  MAINTENANCE_INTERVAL_MIN_MONTHS,
  MAINTENANCE_NOTES_MAX_LENGTH,
  MAINTENANCE_TEXT_MAX_LENGTH,
  MaintenanceTask,
} from '../../../shared/maintenance';
import { FieldErrors } from '../../shared/field-errors';
import { MaintenanceApi } from '../maintenance-api';
import { newMaintenanceForm, toFormModel, toMaintenanceInput } from './maintenance-form-model';

const INTERVAL_MESSAGE = `Enter a whole number from ${MAINTENANCE_INTERVAL_MIN_MONTHS} to ${MAINTENANCE_INTERVAL_MAX_MONTHS} months.`;

@Component({
  selector: 'app-maintenance-form',
  imports: [FormField, RouterLink, FieldErrors],
  templateUrl: './maintenance-form.html',
})
export class MaintenanceForm {
  private readonly api = inject(MaintenanceApi);
  private readonly router = inject(Router);

  readonly id = input<string>();

  protected readonly existing = httpResource<MaintenanceTask>(() => {
    const id = this.id();
    return id ? `/api/maintenance/${encodeURIComponent(id)}` : undefined;
  });
  protected readonly list = this.api.list;
  protected readonly isEdit = computed(() => this.id() !== undefined);
  protected readonly itemOptions = computed(() => {
    const options = (this.list.hasValue() ? this.list.value().items : []).map((item) => ({
      id: String(item.id),
      name: item.name,
    }));
    const task = this.existing.value();
    if (task && task.itemId !== null) {
      if (!options.some((option) => option.id === String(task.itemId))) {
        options.push({ id: String(task.itemId), name: task.itemName ?? 'Linked item' });
      }
    }
    return options.sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly model = linkedSignal(() =>
    this.existing.hasValue()
      ? toFormModel(this.existing.value())
      : newMaintenanceForm(todayIn(DEFAULT_TIME_ZONE)),
  );
  protected readonly maintenanceForm = form(this.model, (path) => {
    validate(path.title, ({ value }) =>
      value().trim() ? undefined : { kind: 'required', message: 'Describe the maintenance task.' },
    );
    maxLength(path.title, MAINTENANCE_TEXT_MAX_LENGTH, {
      message: `Use at most ${MAINTENANCE_TEXT_MAX_LENGTH} characters.`,
    });
    min(path.intervalMonths, MAINTENANCE_INTERVAL_MIN_MONTHS, { message: INTERVAL_MESSAGE });
    max(path.intervalMonths, MAINTENANCE_INTERVAL_MAX_MONTHS, { message: INTERVAL_MESSAGE });
    validate(path.intervalMonths, ({ value }) =>
      Number.isInteger(value()) ? undefined : { kind: 'interval', message: INTERVAL_MESSAGE },
    );
    validate(path.nextDueDate, ({ value }) =>
      value() ? undefined : { kind: 'required', message: 'Enter the next due date.' },
    );
    maxLength(path.notes, MAINTENANCE_NOTES_MAX_LENGTH, {
      message: `Use at most ${MAINTENANCE_NOTES_MAX_LENGTH} characters.`,
    });
  });
  protected readonly saveError = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    submit(this.maintenanceForm, async () => {
      this.saveError.set('');
      const input = toMaintenanceInput(this.model());
      const id = this.existing.value()?.id;
      try {
        await (id === undefined ? this.api.create(input) : this.api.update(id, input));
        await this.router.navigate(['/maintenance']);
      } catch (error) {
        this.saveError.set(
          error instanceof HttpErrorResponse && error.status === 400
            ? 'The maintenance task was rejected by the server. Please check the entries.'
            : 'The maintenance task could not be saved. Please try again.',
        );
      }
    });
  }
}
