# ADR 0023: Investment and reserve planner

- Status: accepted
- Date: 2026-12-28
- Extends [ADR 0004](0004-money-and-dates.md),
  [ADR 0013](0013-finance-dashboard-and-sources.md),
  [ADR 0014](0014-investments-on-finance-dashboard.md) and
  [ADR 0019](0019-field-encryption-and-shared-data.md)

## Context

Home owners need to plan major purchases before they become actual item acquisitions and track how
much money has already been reserved for them. The finance dashboard already treats actual item
purchases as capex. A separate planning ledger must therefore provide forecasts without counting
the same expenditure twice.

## Decision

- **Storage**: migration 13 adds `investment_goals` and `reserve_contributions`. A goal stores a
  title, optional item link, target date, positive estimated cost in integer Rappen, optional notes
  and timestamps. A contribution stores its goal, positive amount, calendar date, optional notes
  and timestamps. Deleting an item clears the goal link; deleting a goal cascades to its
  contributions. Goal and contribution data remain plaintext shared building data under ADR 0019.
- **No double counting**: goals and contributions are planning records, not purchases or expenses.
  They do not register a finance-dashboard source. Actual capex continues to come only from
  `items.purchase_date` and `items.cost_rappen` as defined by ADR 0014.
- **Reserve calculation**: shared code sums a goal's contributions as `savedRappen`. The remaining
  amount is `max(0, estimatedCostRappen - savedRappen)`. `monthsRemaining` is the nonnegative
  calendar-month difference between today and the target month, ignoring the day of month. Unless
  fully funded, the monthly reserve is `ceil(remainingRappen / max(1, monthsRemaining))`; a fully
  funded goal needs `0`. Overdue goals therefore show the full remaining amount as a catch-up
  reserve. Progress is capped at 100 and rounded to one decimal place. Overfunding does not create
  a negative remaining amount or reserve.
- **Statuses**: `fully-funded` takes precedence when no amount remains. Otherwise a target before
  today is `overdue`, a target no later than six calendar months after today is `due-soon`, and all
  other targets are `planned`. Derived values are recalculated by the API and are not stored.
- **Permissions**: `/api/investments` uses the existing `items:read` and `items:write` permissions.
  Owner and Member can manage goals and contributions; Viewer has read-only access. Angular write
  routes use `permissionGuard('items:write')`, write controls are hidden from read-only users, and
  the API enforces the same permissions.
- **User interface**: `/investments` shows estimated cost, saved and remaining amounts, the monthly
  or catch-up reserve, target date, status, progress and newest-first contribution history. Separate
  forms manage goals and contributions with positive CHF amounts of at most two decimal places.
- **Portable exports**: current version-1 shared-data exports add `investmentGoals` and
  `reserveContributions` arrays. Restore validates ids and references and replaces included
  collections in the same transaction as other shared data, deleting contributions before goals.
  Each array is optional for older exports and is handled independently: an absent collection is
  preserved, while a present empty array clears it. If goals are absent but contributions are
  present, existing goals are preserved and contributions are replaced. If contributions are absent
  but goals are present, existing contributions are preserved except for those whose goals disappear.
  Dangling optional item links are cleared when goals are preserved.

## Consequences

- The reserve is a deterministic saving guideline, not a financial forecast, interest calculation or
  commitment to purchase. Users can change the estimate, target date and contributions at any time.
- Calendar-month arithmetic makes the monthly amount stable within a month; the target day does not
  create fractional months. Fully funded and overdue goals remain visible with their actual dates.
- Existing exports remain restorable, and restoring newer exports does not require a format-version
  increase because the new collections are additive.
