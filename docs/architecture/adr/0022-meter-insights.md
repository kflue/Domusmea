# ADR 0022: Meter readings and consumption insights

- Status: accepted
- Date: 2026-12-28
- Extends [ADR 0004](0004-money-and-dates.md),
  [ADR 0011](0011-utility-bills-and-charts.md) and
  [ADR 0019](0019-field-encryption-and-shared-data.md)

## Context

Utility bills describe irregular billing periods and costs, but they do not provide a continuous
meter history. Home owners need cumulative readings at their own dates, consumption normalized
across different interval lengths, a forward estimate and warnings about unusual usage or possible
entry errors. These derived figures must use the existing commodity labels and units and must not
become a second, conflicting billing ledger.

## Decision

- **Storage**: migration 12 adds `meter_readings` for electricity, water and waste water. Garbage
  remains a flat fee and has no meter reading. A reading stores a cumulative non-negative value in
  thousandths of the existing commodity unit, an ISO reading date, optional notes and timestamps.
  One reading per commodity and date is enforced in SQLite. Values and notes remain plaintext shared
  building data under ADR 0019.
- **Permissions**: `/api/meters` uses the existing `finance:read` and `finance:write` permissions.
  Owner and Member can manage readings; Viewer has read-only access. Angular write routes use
  `permissionGuard('finance:write')`, write controls are hidden from read-only users, and the API
  enforces the same permissions.
- **Consumption**: shared code sorts each commodity by reading date and subtracts consecutive
  cumulative values. Each period stores its endpoints, day count, exact amount and daily rate, so
  intervals of different lengths are comparable. A negative difference is retained as a visible
  period but excluded from forecasts and high/low baselines.
- **Forecast**: at least two valid periods are required. The median daily rate of up to the last six
  valid periods is multiplied by 30 and 365 and rounded to thousandths. The median limits the effect
  of individual unusual periods. This is an unadjusted baseline, not a seasonal or weather-aware
  prediction and not a billed amount.
- **Anomalies**: a meter decrease always produces a `meter-decrease` warning. For other periods, at
  least three earlier valid periods and a positive median are required. Against the median of up to
  six earlier valid daily rates, usage above 150% is `high` and usage below 50% is `low`; values
  exactly at either threshold are not flagged. A zero median does not produce high/low warnings.
- **Derived API**: `GET /api/meters` returns the stored readings and derived per-commodity periods,
  forecasts and anomalies. Derived values are not stored in SQLite and are recalculated after every
  create, update, delete or restore.
- **User interface**: `/meters` provides reading CRUD, newest-first history, consumption and daily
  averages, 30-day and annual forecast cards, and an anomaly list with actual and earlier median
  daily rates. The form accepts up to three decimal places and explains duplicate commodity dates.
- **Portable exports**: current version-1 shared-data exports add a `meterReadings` array. Restore
  validates reading ids and unique commodity dates and replaces the collection in the same
  transaction as other included collections. The array is optional for older exports; when absent,
  existing readings are preserved. A present empty array clears the collection.

## Consequences

- Forecasts and anomalies are transparent heuristics, not proof of a leak, defect or incorrect
  entry. Users must be able to inspect the underlying readings and correct them.
- Meter replacements can intentionally cause a decrease; the warning remains visible so the event
  is not silently treated as normal consumption.
- Reading dates are user-supplied calendar dates and do not depend on the server's current date or
  time zone.
- The deployment remains single-writer, consistent with the existing shared-data design.
