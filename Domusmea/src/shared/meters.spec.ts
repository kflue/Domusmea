import { describe, expect, it } from 'vitest';
import { analyzeMeterReadings, MeterReading, MeteredCommodity } from './meters';

const TS = '2026-01-01T00:00:00.000Z';

function reading(
  id: number,
  commodity: MeteredCommodity,
  readDate: string,
  valueMilli: number,
): MeterReading {
  return { id, commodity, readDate, valueMilli, notes: null, createdAt: TS, updatedAt: TS };
}

describe('meter insights', () => {
  it('returns empty insights for every metered commodity', () => {
    expect(analyzeMeterReadings([])).toEqual([
      { commodity: 'electricity', periods: [], forecast: null, anomalies: [] },
      { commodity: 'water', periods: [], forecast: null, anomalies: [] },
      { commodity: 'wastewater', periods: [], forecast: null, anomalies: [] },
    ]);
    expect(analyzeMeterReadings([reading(1, 'electricity', '2026-01-01', 1_000_000)])[0]).toEqual({
      commodity: 'electricity',
      periods: [],
      forecast: null,
      anomalies: [],
    });
  });

  it('normalizes consumption by days and forecasts from the median daily rate', () => {
    const insights = analyzeMeterReadings([
      reading(3, 'electricity', '2026-01-21', 1_150_000),
      reading(1, 'electricity', '2026-01-01', 1_000_000),
      reading(2, 'electricity', '2026-01-11', 1_100_000),
    ]);

    expect(insights[0].periods).toEqual([
      {
        readingId: 2,
        previousReadingId: 1,
        fromDate: '2026-01-01',
        toDate: '2026-01-11',
        amountMilli: 100_000,
        days: 10,
        dailyMilli: 10_000,
      },
      {
        readingId: 3,
        previousReadingId: 2,
        fromDate: '2026-01-11',
        toDate: '2026-01-21',
        amountMilli: 50_000,
        days: 10,
        dailyMilli: 5_000,
      },
    ]);
    expect(insights[0].forecast).toEqual({
      forecast30DaysMilli: 225_000,
      forecast365DaysMilli: 2_737_500,
      medianDailyMilli: 7_500,
      periodCount: 2,
    });
  });

  it('uses only the last six valid periods for the forecast', () => {
    const readings = Array.from({ length: 9 }, (_, index) =>
      reading(index + 1, 'water', `2026-01-0${index + 1}`, index === 1 ? 900_000 : index * 10_000),
    );
    const insight = analyzeMeterReadings(readings)[1];

    expect(insight.forecast).toMatchObject({ periodCount: 6, medianDailyMilli: 10_000 });
  });

  it('flags high and low daily consumption against three earlier periods', () => {
    const readings = [
      ...[1, 2, 3, 4].map((day) =>
        reading(day, 'electricity', `2026-01-0${day}`, (day - 1) * 10_000),
      ),
      reading(5, 'electricity', '2026-01-05', 50_000),
      ...[1, 2, 3, 4].map((day) =>
        reading(day + 10, 'water', `2026-01-0${day}`, (day - 1) * 10_000),
      ),
      reading(15, 'water', '2026-01-05', 32_000),
    ];
    const insights = analyzeMeterReadings(readings);

    expect(insights[0].anomalies).toEqual([
      expect.objectContaining({ readingId: 5, kind: 'high', expectedDailyMilli: 10_000 }),
    ]);
    expect(insights[1].anomalies).toEqual([
      expect.objectContaining({ readingId: 15, kind: 'low', expectedDailyMilli: 10_000 }),
    ]);
  });

  it('does not flag values exactly at the fifty percent thresholds', () => {
    const readings = [
      ...[1, 2, 3, 4].map((day) =>
        reading(day, 'electricity', `2026-01-0${day}`, (day - 1) * 10_000),
      ),
      reading(5, 'electricity', '2026-01-05', 45_000),
      reading(6, 'electricity', '2026-01-06', 50_000),
    ];

    expect(analyzeMeterReadings(readings)[0].anomalies).toEqual([]);
  });

  it('flags a meter decrease and excludes that period from the forecast', () => {
    const insights = analyzeMeterReadings([
      reading(1, 'electricity', '2026-01-01', 100_000),
      reading(2, 'electricity', '2026-01-02', 120_000),
      reading(3, 'electricity', '2026-01-03', 110_000),
      reading(4, 'electricity', '2026-01-04', 130_000),
      reading(5, 'electricity', '2026-01-05', 150_000),
    ]);

    expect(insights[0].anomalies).toEqual([
      expect.objectContaining({
        readingId: 3,
        kind: 'meter-decrease',
        amountMilli: -10_000,
        expectedDailyMilli: null,
      }),
    ]);
    expect(insights[0].forecast).toMatchObject({
      forecast30DaysMilli: 600_000,
      medianDailyMilli: 20_000,
      periodCount: 3,
    });
  });
});
