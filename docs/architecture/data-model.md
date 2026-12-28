# Data model

The SQLite schema after migration 13 (`Domusmea/src/server/db.ts`). Money is integer Rappen,
calendar dates `YYYY-MM-DD` and timestamps ISO 8601 UTC, all stored as `TEXT` or `INTEGER` (ADR
0004). Capex is derived from `items.purchase_date` and `items.cost_rappen`; no totals are stored.
Investment goals and reserve contributions are planning data and do not feed dashboard capex (ADR
0023). Shared feature data remains plaintext except for encrypted credentials, sensitive operational
fields, and document names and contents as described in ADR 0019 and ADR 0020.

```mermaid
erDiagram
  ITEMS ||--o{ JOURNAL_ENTRIES : "repaired by"
  ITEMS ||--o{ MAINTENANCE_TASKS : "maintained by"
  ITEMS ||--o{ DOCUMENTS : "documented by"
  ITEMS ||--o{ INVESTMENT_GOALS : "planned for"
  INVESTMENT_GOALS ||--o{ RESERVE_CONTRIBUTIONS : "funded by"
  JOURNAL_ENTRIES ||--o{ DOCUMENTS : "supported by"
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  ROLES ||--o{ USERS : "assigned to"
  USERS ||--o{ SESSIONS : "signed in with"
  USERS ||--o{ SIGN_INS : "recorded in"
  SUBSCRIPTIONS ||--o{ SUBSCRIPTION_PRICE_CHANGES : "priced by"
  UTILITY_BILLS ||--|{ UTILITY_ENTRIES : contains

  ITEMS {
    integer id PK
    text name
    text category "appliance, building-part or NULL (Other)"
    text purchase_date "NOT NULL; capex year, future = planned"
    integer cost_rappen "nullable"
    text warranty_expires "nullable"
    text manufacturer
    text model
    text serial_number
    text seller
    text warranty_notified_at "ADR 0003"
    text created_at
    text updated_at
  }
  JOURNAL_ENTRIES {
    integer id PK
    text date "repair date; opex month"
    text title
    integer cost_rappen "nullable"
    text contractor
    text notes
    integer item_id FK "nullable, ON DELETE SET NULL"
    text created_at
    text updated_at
  }
  DOCUMENTS {
    integer id PK
    text name "AES-GCM encrypted"
    text media_type "PDF, PNG, JPEG or WebP"
    integer size_bytes "1 to 10485760"
    integer item_id FK "nullable, ON DELETE SET NULL"
    integer journal_entry_id FK "nullable, ON DELETE SET NULL"
    blob content "AES-GCM encrypted binary envelope"
    text created_at
    text updated_at
  }
  MAINTENANCE_TASKS {
    integer id PK
    text title
    integer item_id FK "nullable, ON DELETE SET NULL"
    integer interval_months "1 to 120 calendar months"
    text next_due_date
    text last_completed_date "nullable"
    text notes "nullable"
    integer active "0 = paused, 1 = active"
    text created_at
    text updated_at
  }
  METER_READINGS {
    integer id PK
    text commodity "electricity, water or wastewater"
    integer value_milli "cumulative thousandths of the unit"
    text read_date "UNIQUE with commodity"
    text notes "nullable"
    text created_at
    text updated_at
  }
  INVESTMENT_GOALS {
    integer id PK
    text title
    integer item_id FK "nullable, ON DELETE SET NULL"
    text target_date
    integer estimated_cost_rappen "1 to 100000000"
    text notes "nullable"
    text created_at
    text updated_at
  }
  RESERVE_CONTRIBUTIONS {
    integer id PK
    integer goal_id FK "ON DELETE CASCADE"
    integer amount_rappen "1 to 100000000"
    text contribution_date
    text notes "nullable"
    text created_at
    text updated_at
  }
  SUBSCRIPTIONS {
    integer id PK
    text name
    text interval "monthly or annual"
    integer cost_rappen
    text start_date
    text end_date "nullable"
    integer notice_months "nullable"
    text cancel_reminded_for "ADR 0010"
    text created_at
    text updated_at
  }
  SUBSCRIPTION_PRICE_CHANGES {
    integer subscription_id PK, FK
    text valid_from PK
    integer cost_rappen
  }
  UTILITY_BILLS {
    integer id PK
    text invoice_number
    text notes
    text created_at
    text updated_at
  }
  UTILITY_ENTRIES {
    integer id PK
    integer bill_id FK "ON DELETE CASCADE"
    text commodity
    text period_from
    text period_to
    integer amount_milli "nullable"
    integer cost_rappen
    integer fixed_fee_rappen
    text created_at
    text updated_at
  }
  ROLES {
    integer id PK
    text name UK
  }
  ROLE_PERMISSIONS {
    integer role_id PK, FK
    text permission PK
  }
  USERS {
    integer id PK
    text username UK "AES-GCM encrypted"
    text username_lookup "keyed HMAC blind index"
    text password_hash "encrypted scrypt hash"
    integer role_id FK
    integer must_change_credentials
    integer setup_local_only "only public default setup"
    text created_at
    text updated_at
  }
  SESSIONS {
    text token_hash PK "AES-GCM encrypted verifier"
    text token_lookup "keyed HMAC blind index"
    integer user_id FK
    text created_at
    text last_seen_at
  }
  SIGN_INS {
    integer id PK
    integer user_id FK
    text signed_in_at
    text address "AES-GCM encrypted"
    text forwarded_for "AES-GCM encrypted, nullable"
  }
  EMAIL_SETTINGS {
    integer id PK "always 1"
    text smtp_host "AES-GCM encrypted"
    integer smtp_port
    text smtp_security
    text smtp_username "AES-GCM encrypted"
    text smtp_password "encrypted, ADR 0006 and 0019"
    text from_address "AES-GCM encrypted"
    text recipients "encrypted JSON array"
    text updated_at
  }
```

Indexes: `items_warranty_pending`, `journal_entries_date`, `journal_entries_item`,
`documents_item`, `documents_journal_entry`, `maintenance_tasks_due`, `maintenance_tasks_item`,
`meter_readings_commodity_date`, `investment_goals_target`, `investment_goals_item`,
`reserve_contributions_goal`, `sessions_user`, `sessions_token_lookup`, `users_username_lookup`,
`sign_ins_user`, `utility_entries_commodity`, `utility_entries_bill`.
