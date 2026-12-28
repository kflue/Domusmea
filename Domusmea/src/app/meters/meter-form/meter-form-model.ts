import { MeterReading, MeterReadingInput, MeteredCommodity } from '../../../shared/meters';
import { milliToAmountText, parseAmount } from '../../shared/amount-input';

export interface MeterFormModel {
  commodity: MeteredCommodity;
  value: string;
  readDate: string;
  notes: string;
}

export function newMeterForm(today: string): MeterFormModel {
  return { commodity: 'electricity', value: '', readDate: today, notes: '' };
}

export function toFormModel(reading: MeterReading): MeterFormModel {
  return {
    commodity: reading.commodity,
    value: milliToAmountText(reading.valueMilli),
    readDate: reading.readDate,
    notes: reading.notes ?? '',
  };
}

export function toMeterReadingInput(model: MeterFormModel): MeterReadingInput {
  const valueMilli = parseAmount(model.value);
  if (typeof valueMilli !== 'number') {
    throw new Error('Invalid meter reading.');
  }
  return {
    commodity: model.commodity,
    valueMilli,
    readDate: model.readDate,
    notes: model.notes.trim() || null,
  };
}
