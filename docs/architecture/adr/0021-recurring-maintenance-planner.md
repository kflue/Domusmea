# ADR 0021: Recurring maintenance planner

- Status: accepted
- Date: 2026-12-24
- Extends [ADR 0004](0004-money-and-dates.md),
  [ADR 0019](0019-field-encryption-and-shared-data.md) and
  [ADR 0020](0020-encrypted-house-file-documents.md)

## Context

Home owners need to remember recurring service, inspections and cleaning independently of the
historical repair journal. A task can concern the whole building or one appliance or building part.
The planner must remain useful after early or late completion and must fit the existing shared-data
and role model without encrypting ordinary building information.

## Decision

- **Storage**: migration 11 adds `maintenance_tasks` with a title, optional item link, interval in
  calendar months, next due date, last completion date, notes, active flag and timestamps. Deleting
  an item sets only the task's item link to null. Maintenance data remains plaintext shared building
  data under ADR 0019.
- **Recurrence**: intervals are whole numbers from 1 to 120 months. Month addition clamps to the end
  of a shorter month, so 31 January plus one month is 29 February in a leap year and 28 February
  otherwise. Completion advances from the previous due date, not from the completion date. It always
  advances at least one interval and then catches up overdue periods until the next due date is after
  the completion date. This preserves the schedule after both early and late completion.
- **Completion**: `POST /api/maintenance/:id/complete` accepts an optional ISO completion date and
  uses the server's current calendar date otherwise. The actual completion date is stored as
  `last_completed_date`. Completing a paused task returns HTTP 409 with `task-paused`.
- **Statuses**: the UI derives `paused`, `overdue`, `due-today`, `due-soon` and `scheduled` from the
  active flag, next due date and server date. Due soon means the next 30 calendar days. No reminder
  email or other background job is added in this feature.
- **Permissions**: migration 11 derives `maintenance:read` and `maintenance:write` from the
  corresponding journal permissions. Owner and Member can manage tasks; Viewer has read-only access.
  Write controls are hidden from read-only users, form routes use `permissionGuard`, and the API
  enforces the permissions independently.
- **User interface**: `/maintenance` lists tasks by due date with status, interval, item, notes and
  completion history. It supports an optional completion date, creation, editing, pausing and
  confirmed deletion. Item choices come from the maintenance list response rather than a separate
  item-permission request.
- **Portable exports**: current version-1 shared-data exports add a `maintenance` array. Restore
  validates task ids and item references and replaces the collection in the same transaction as the
  other included collections. The array is optional when parsing older exports; if absent, existing
  tasks are preserved and only dangling item links are cleared. A present empty array still replaces
  the collection.

## Consequences

- Recurrence is calculated in shared code and covered for month ends, leap years, early completion
  and overdue catch-up. Changing the interval or next due date through editing explicitly replaces
  the schedule.
- The planner does not send notifications. Email reminders can be added later without changing the
  stored recurrence rule.
- Maintenance tasks are included in confidential portable exports but are not separately encrypted
  in SQLite. Accounts, roles, sessions and email settings remain outside these exports.
- The deployment remains single-writer, consistent with ADR 0019 and ADR 0020.
