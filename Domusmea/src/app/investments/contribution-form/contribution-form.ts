import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { DEFAULT_TIME_ZONE, todayIn } from '../../../shared/format';
import { INVESTMENT_NOTES_MAX_LENGTH, InvestmentPlan } from '../../../shared/investments';
import { FieldErrors } from '../../shared/field-errors';
import { InvestmentsApi } from '../investments-api';
import { positiveChfError } from '../positive-chf-validation';
import {
  newContributionForm,
  toFormModel,
  toReserveContributionInput,
} from './contribution-form-model';

@Component({
  selector: 'app-contribution-form',
  imports: [FormField, RouterLink, FieldErrors],
  templateUrl: './contribution-form.html',
})
export class ContributionForm {
  private readonly api = inject(InvestmentsApi);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly contributionId = input<string>();

  protected readonly existing = httpResource<InvestmentPlan>(() => {
    const id = this.id();
    return `/api/investments/${encodeURIComponent(id)}`;
  });
  protected readonly isEdit = computed(() => this.contributionId() !== undefined);
  protected readonly existingContribution = computed(() => {
    const id = this.contributionId();
    return id === undefined
      ? undefined
      : this.existing.value()?.contributions.find((contribution) => contribution.id === Number(id));
  });
  protected readonly notFound = computed(
    () => this.isEdit() && this.existing.hasValue() && !this.existingContribution(),
  );
  protected readonly model = linkedSignal(() => {
    const contribution = this.existingContribution();
    return contribution
      ? toFormModel(contribution)
      : newContributionForm(todayIn(DEFAULT_TIME_ZONE));
  });
  protected readonly contributionForm = form(this.model, (path) => {
    validate(path.amount, ({ value }) =>
      positiveChfError(value(), 'Enter the reserve contribution.'),
    );
    validate(path.contributionDate, ({ value }) =>
      value() ? undefined : { kind: 'required', message: 'Enter the contribution date.' },
    );
    maxLength(path.notes, INVESTMENT_NOTES_MAX_LENGTH, {
      message: `Use at most ${INVESTMENT_NOTES_MAX_LENGTH} characters.`,
    });
  });
  protected readonly saveError = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    submit(this.contributionForm, async () => {
      this.saveError.set('');
      const input = toReserveContributionInput(this.model());
      const goalId = Number(this.id());
      const contributionId = this.contributionId();
      try {
        await (contributionId === undefined
          ? this.api.createContribution(goalId, input)
          : this.api.updateContribution(goalId, Number(contributionId), input));
        await this.router.navigate(['/investments']);
      } catch (error) {
        this.saveError.set(
          error instanceof HttpErrorResponse && error.status === 400
            ? 'The reserve contribution was rejected. Please check the entries.'
            : 'The reserve contribution could not be saved. Please try again.',
        );
      }
    });
  }
}
