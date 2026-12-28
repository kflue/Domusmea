import { describe, expect, it } from 'vitest';
import { MeterReading } from '../../../shared/meters';
import { newMeterForm, toFormModel, toMeterReadingInput } from './meter-form-model';

describe('meter form model conversion', () => {
  const reading: MeterReading = {
    id: 3,
    commodity: 'water',
    valueMilli: 1_234_500,
    readDate: '2026-12-01',
    notes: 'Main meter',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  it('round-trips a reading through the form', () => {
    const model = toFormModel(reading);
    expect(model).toEqual({
      commodity: 'water',
      value: '1234.5',
      readDate: '2026-12-01',
      notes: 'Main meter',
    });
    const { id, createdAt, updatedAt, ...input } = reading;
    expect(toMeterReadingInput(model)).toEqual(input);
  });

  it('starts with electricity today and trims optional notes', () => {
    const model = { ...newMeterForm('2026-12-28'), value: "1'234.125", notes: '  ' };
    expect(toMeterReadingInput(model)).toEqual({
      commodity: 'electricity',
      valueMilli: 1_234_125,
      readDate: '2026-12-28',
      notes: null,
    });
  });

  it('rejects an invalid amount during conversion', () => {
    expect(() => toMeterReadingInput({ ...newMeterForm('2026-12-28'), value: '-1' })).toThrow(
      'Invalid meter reading.',
    );
  });
});
