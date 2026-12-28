import { daysBetween } from './calendar';

export const METERED_COMMODITIES = ['electricity', 'water', 'wastewater'] as const;
export type MeteredCommodity = (typeof METERED_COMMODITIES)[number];
export const MAX_METER_VALUE_MILLI = 1_000_000_000_000;
export const METER_NOTES_MAX_LENGTH = 1_000;
export const METER_FORECAST_PERIODS = 6;
export const METER_ANOMALY_BASELINE_PERIODS = 3;
export const METER_ANOMALY_THRESHOLD = 0.5;

export interface MeterReadingInput {
  commodity: MeteredCommodity;
  valueMilli: number;
  readDate: string;
  notes: string | null;
}

export interface MeterReading extends MeterReadingInput {
  id: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConsumptionPeriod {
  readingId: number;
  previousReadingId: number;
  fromDate: string;
  toDate: string;
  amountMilli: number;
  days: number;
  dailyMilli: number;
}

export interface MeterForecast {
  forecast30DaysMilli: number;
  forecast365DaysMilli: number;
  medianDailyMilli: number;
  periodCount: number;
}

export type MeterAnomalyKind = 'high' | 'low' | 'meter-decrease';

export interface MeterAnomaly {
  readingId: number;
  kind: MeterAnomalyKind;
  fromDate: string;
  toDate: string;
  amountMilli: number;
  actualDailyMilli: number;
  expectedDailyMilli: number | null;
}

export interface MeterInsight {
  commodity: MeteredCommodity;
  periods: ConsumptionPeriod[];
  forecast: MeterForecast | null;
  anomalies: MeterAnomaly[];
}

export interface MeterList {
  readings: MeterReading[];
  insights: MeterInsight[];
}

export function analyzeMeterReadings(readings: readonly MeterReading[]): MeterInsight[] {
  return METERED_COMMODITIES.map((commodity) => {
    const own = readings
      .filter((reading) => reading.commodity === commodity)
      .sort((a, b) => a.readDate.localeCompare(b.readDate) || a.id - b.id);
    const periods = consumptionPeriods(own);
    return {
      commodity,
      periods,
      forecast: meterForecast(periods),
      anomalies: meterAnomalies(periods),
    };
  });
}

function consumptionPeriods(readings: readonly MeterReading[]): ConsumptionPeriod[] {
  const periods: ConsumptionPeriod[] = [];
  for (let index = 1; index < readings.length; index++) {
    const previous = readings[index - 1];
    const current = readings[index];
    const days = daysBetween(previous.readDate, current.readDate);
    if (days <= 0) {
      continue;
    }
    const amountMilli = current.valueMilli - previous.valueMilli;
    periods.push({
      readingId: current.id,
      previousReadingId: previous.id,
      fromDate: previous.readDate,
      toDate: current.readDate,
      amountMilli,
      days,
      dailyMilli: amountMilli / days,
    });
  }
  return periods;
}

function meterForecast(periods: readonly ConsumptionPeriod[]): MeterForecast | null {
  const valid = periods.filter((period) => period.amountMilli >= 0).slice(-METER_FORECAST_PERIODS);
  if (valid.length < 2) {
    return null;
  }
  const medianDailyMilli = median(valid.map((period) => period.dailyMilli));
  return {
    forecast30DaysMilli: Math.round(medianDailyMilli * 30),
    forecast365DaysMilli: Math.round(medianDailyMilli * 365),
    medianDailyMilli,
    periodCount: valid.length,
  };
}

function meterAnomalies(periods: readonly ConsumptionPeriod[]): MeterAnomaly[] {
  const anomalies: MeterAnomaly[] = [];
  for (let index = 0; index < periods.length; index++) {
    const period = periods[index];
    if (period.amountMilli < 0) {
      anomalies.push({ ...anomalyBase(period), kind: 'meter-decrease', expectedDailyMilli: null });
      continue;
    }
    const baseline = periods
      .slice(0, index)
      .filter((candidate) => candidate.amountMilli >= 0)
      .slice(-METER_FORECAST_PERIODS);
    if (baseline.length < METER_ANOMALY_BASELINE_PERIODS) {
      continue;
    }
    const expectedDailyMilli = median(baseline.map((candidate) => candidate.dailyMilli));
    if (expectedDailyMilli <= 0) {
      continue;
    }
    const kind =
      period.dailyMilli > expectedDailyMilli * (1 + METER_ANOMALY_THRESHOLD)
        ? 'high'
        : period.dailyMilli < expectedDailyMilli * (1 - METER_ANOMALY_THRESHOLD)
          ? 'low'
          : null;
    if (kind) {
      anomalies.push({ ...anomalyBase(period), kind, expectedDailyMilli });
    }
  }
  return anomalies;
}

function anomalyBase(period: ConsumptionPeriod): Omit<MeterAnomaly, 'kind' | 'expectedDailyMilli'> {
  return {
    readingId: period.readingId,
    fromDate: period.fromDate,
    toDate: period.toDate,
    amountMilli: period.amountMilli,
    actualDailyMilli: period.dailyMilli,
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
