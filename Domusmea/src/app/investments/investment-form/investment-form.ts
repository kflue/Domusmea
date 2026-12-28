import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { DEFAULT_TIME_ZONE, todayIn } from '../../../shared/format';
import {
  INVESTMENT_NOTES_MAX_LENGTH,
  INVESTMENT_TEXT_MAX_LENGTH,
  InvestmentPlan,
} from '../../../shared/investments';
import { FieldErrors } from '../../shared/field-errors';
import { InvestmentsApi } from '../investments-api';
import { positiveChfError } from '../positive-chf-validation';
import { newInvestmentForm, toFormModel, toInvestmentGoalInput } from './investment-form-model';

@Component({
  selector: 'app-investment-form',
  imports: [FormField, RouterLink, FieldErrors],
  templateUrl: './investment-form.html',
})
export class InvestmentForm {
  private readonly api = inject(InvestmentsApi);
  private readonly router = inject(Router);

  readonly id = input<string>();

  protected readonly existing = httpResource<InvestmentPlan>(() => {
    const id = this.id();
    return id ? `/api/investments/${encodeURIComponent(id)}` : undefined;
  });
  protected readonly list = this.api.list;
  protected readonly isEdit = computed(() => this.id() !== undefined);
  protected readonly itemOptions = computed(() => {
    const options = (this.list.hasValue() ? this.list.value().items : []).map((item) => ({
      id: String(item.id),
      name: item.name,
    }));
    const goal = this.existing.value();
    if (
      goal &&
      goal.itemId !== null &&
      !options.some((option) => option.id === String(goal.itemId))
    ) {
      options.push({ id: String(goal.itemId), name: goal.itemName ?? 'Linked item' });
    }
    return options.sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly model = linkedSignal(() =>
    this.existing.hasValue()
      ? toFormModel(this.existing.value())
      : newInvestmentForm(todayIn(DEFAULT_TIME_ZONE)),
  );
  protected readonly investmentForm = form(this.model, (path) => {
    validate(path.title, ({ value }) =>
      value().trim() ? undefined : { kind: 'required', message: 'Enter the investment goal.' },
    );
    maxLength(path.title, INVESTMENT_TEXT_MAX_LENGTH, {
      message: `Use at most ${INVESTMENT_TEXT_MAX_LENGTH} characters.`,
    });
    validate(path.targetDate, ({ value }) =>
      value() ? undefined : { kind: 'required', message: 'Enter the target date.' },
    );
    validate(path.estimatedCost, ({ value }) =>
      positiveChfError(value(), 'Enter the estimated cost.'),
    );
    maxLength(path.notes, INVESTMENT_NOTES_MAX_LENGTH, {
      message: `Use at most ${INVESTMENT_NOTES_MAX_LENGTH} characters.`,
    });
  });
  protected readonly saveError = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    submit(this.investmentForm, async () => {
      this.saveError.set('');
      const input = toInvestmentGoalInput(this.model());
      const id = this.existing.value()?.id;
      try {
        await (id === undefined ? this.api.createGoal(input) : this.api.updateGoal(id, input));
        await this.router.navigate(['/investments']);
      } catch (error) {
        this.saveError.set(
          error instanceof HttpErrorResponse && error.status === 400
            ? 'The investment goal was rejected. Please check the entries and item link.'
            : 'The investment goal could not be saved. Please try again.',
        );
      }
    });
  }
}
