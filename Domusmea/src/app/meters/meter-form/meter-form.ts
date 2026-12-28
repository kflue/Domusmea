import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { DEFAULT_TIME_ZONE, todayIn } from '../../../shared/format';
import {
  MAX_METER_VALUE_MILLI,
  METER_NOTES_MAX_LENGTH,
  METERED_COMMODITIES,
  MeterReading,
} from '../../../shared/meters';
import { COMMODITY_INFO } from '../../../shared/utility';
import { parseAmount } from '../../shared/amount-input';
import { FieldErrors } from '../../shared/field-errors';
import { MetersApi } from '../meters-api';
import { newMeterForm, toFormModel, toMeterReadingInput } from './meter-form-model';

@Component({
  selector: 'app-meter-form',
  imports: [FormField, RouterLink, FieldErrors],
  templateUrl: './meter-form.html',
})
export class MeterForm {
  private readonly api = inject(MetersApi);
  private readonly router = inject(Router);

  readonly id = input<string>();

  protected readonly existing = httpResource<MeterReading>(() => {
    const id = this.id();
    return id ? `/api/meters/${encodeURIComponent(id)}` : undefined;
  });
  protected readonly isEdit = computed(() => this.id() !== undefined);
  protected readonly commodities = METERED_COMMODITIES.map((value) => ({
    value,
    label: COMMODITY_INFO[value].label,
  }));
  protected readonly selectedUnit = computed(() => COMMODITY_INFO[this.model().commodity].unit);
  protected readonly model = linkedSignal(() =>
    this.existing.hasValue()
      ? toFormModel(this.existing.value())
      : newMeterForm(todayIn(DEFAULT_TIME_ZONE)),
  );
  protected readonly meterForm = form(this.model, (path) => {
    validate(path.value, ({ value }) => {
      const parsed = parseAmount(value());
      if (parsed === null) {
        return { kind: 'required', message: 'Enter the meter reading.' };
      }
      if (parsed === undefined) {
        return {
          kind: 'amount',
          message: 'Enter a non-negative amount with at most three decimal places.',
        };
      }
      return parsed > MAX_METER_VALUE_MILLI
        ? { kind: 'max', message: 'The meter reading is too large.' }
        : undefined;
    });
    validate(path.readDate, ({ value }) =>
      value() ? undefined : { kind: 'required', message: 'Enter the reading date.' },
    );
    maxLength(path.notes, METER_NOTES_MAX_LENGTH, {
      message: `Use at most ${METER_NOTES_MAX_LENGTH} characters.`,
    });
  });
  protected readonly saveError = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    submit(this.meterForm, async () => {
      this.saveError.set('');
      const input = toMeterReadingInput(this.model());
      const id = this.existing.value()?.id;
      try {
        await (id === undefined ? this.api.create(input) : this.api.update(id, input));
        await this.router.navigate(['/meters']);
      } catch (error) {
        this.saveError.set(
          error instanceof HttpErrorResponse && error.status === 400
            ? 'The reading was rejected. Check the entries; each commodity allows only one reading per date.'
            : 'The meter reading could not be saved. Please try again.',
        );
      }
    });
  }
}
