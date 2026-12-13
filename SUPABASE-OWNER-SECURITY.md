# Koltseg-Web – single-owner Supabase security

## Owner identity

- Application owner: `felhosip@gmail.com`
- Supabase Auth UUID: `10a6f030-ed87-4e7a-971c-53785e0be9aa`
- Public sign-up is not part of the product. The browser login gate is an additional check; PostgreSQL RLS is the actual data-access boundary.

## Database ownership model

The migration `20261212120000_owner_scoped_rls.sql` secures every known application table in the exposed `public` schema:

- Core tables: `items`, `months`, `entries`, `templates`, `reminders`, `incomings`, `incoming_senders`, `deleted_records`, `works`, `app_settings`, `plugin_fuel_logs`.
- Plugin storage: `plugin_records`, which retains its existing `user_id` column.
- Legacy tables, when present: `plugin_shopping_list`, `plugin_quick_notes`, `plugin_mileage_saved_trips`, `plugin_calc_history`.

All other tables use a non-null `owner_id` UUID referencing `auth.users(id)`. The owner ID is set by a database default and cannot be changed through client writes. `plugin_records.user_id` is likewise non-null and owner-bound.

Each table has separate SELECT, INSERT, UPDATE, and DELETE policies. Every policy checks both the row owner and the fixed owner UUID. This deliberately prevents another authenticated account from creating or accessing its own separate dataset.

The migration stops if an unexpected public table appears, a required table is missing, or the provisioned owner Auth account is absent. It acquires ACCESS EXCLUSIVE locks on all known application tables before changing ownership. Existing rows are preserved and assigned to the single owner by the owner_id default; existing plugin_records rows are explicitly rebound to that owner. Both migrations explicitly use BEGIN/COMMIT because the Supabase CLI does not wrap migration files in transactions. This keeps the ACCESS EXCLUSIVE locks held through ownership assignment, policy installation, and schema reconciliation.

## SQL privileges and future tables

- `anon` loses all table privileges.
- `authenticated` receives only SELECT, INSERT, UPDATE, and DELETE, subject to owner RLS.
- Default privileges for new public tables, functions, and sequences are revoked from PUBLIC, anon, and authenticated. New objects must receive reviewed explicit grants and RLS policies.

## Credentials

The AI API key remains in local browser storage only and is excluded from all new cloud settings snapshots. The owner migration also removes any legacy `ai_api_key` property from existing `app_settings.settings_json` rows, using a timestamp that passes the stale-write/tombstone trigger. A read-only production audit found that a legacy key property was still present while permissive anonymous policies existed; treat the provider key as potentially exposed and rotate it in the provider dashboard. The key value was not read or copied.

Supabase publishable keys are public client identifiers, not database passwords. Never put a Supabase secret/service-role key in the browser or repository.

## Migration history and deployment order

The latest read-only check of the hosted project shows these seven migrations recorded as applied:

1. `20260712222340_init_schema`
2. `20260814000000_add_item_id_month`
3. `20261007000000_add_plugin_records`
4. `20261022000000_add_op_id_and_schema_version`
5. `20261028000000_add_stale_write_and_tombstone_protection`
6. `20261101000000_add_incomings_currency`
7. `20261102000000_add_incomings_created_at`

The four later repository migration files are therefore **not pending** and must not be duplicated or manually re-applied. A read-only schema check also confirmed the expected `plugin_records.schema_version`, `plugin_records.op_id`, their indexes, `incomings.currency`, `incomings.created_at`, and the stale-write triggers.

The hosted schema was missing three columns that are present in the canonical initial schema. The follow-up migration `20261213143000_reconcile_legacy_schema_columns.sql` restores them without changing existing application code or replacing any rows: `entries.isStorno BOOLEAN DEFAULT FALSE`, `incomings.isStorno BOOLEAN DEFAULT FALSE`, and `plugin_fuel_logs.paymentMethod TEXT DEFAULT 'Kártya'`. It takes ACCESS EXCLUSIVE locks on the three affected tables, uses `ADD COLUMN IF NOT EXISTS`, and verifies the resulting column types before commit. Existing records receive the documented defaults; no existing values or records are deleted. The pgTAP suite checks all three definitions.

The hosted database is no longer empty. The latest read-only count found existing rows in `items`, `entries`, `deleted_records`, and `app_settings`. The owner migration is designed to preserve those rows, assign them to the provisioned single owner under table locks, and remove any legacy cloud AI key. It aborts if an unexpected public table appears, a required table is missing, or the owner Auth account is absent.

The existing `.github/workflows/supabase-deploy.yml` runs `supabase db push` on pushes to `main` when migration files change. Because the seven historical migrations are already recorded as applied, a deployment should skip them and apply only the pending owner-scope and schema-reconciliation migrations, in timestamp order. Preview the exact deployment plan before merge.

No live database changes were made during this audit or patch preparation. Do not manually run the owner migration or merge this PR until the local database test suite and deployment plan have passed review.

## Auth Dashboard action required

The repository's local Supabase config sets `enable_signup = false`. This does not change the hosted project's Auth settings. In the Supabase Dashboard, disable public sign-ups for the production project. Keep the existing owner account enabled and retain an accessible recovery email.

## Verification

Run locally:

```bash
supabase start
supabase test db
supabase stop
```

The pgTAP suite checks RLS, ownership columns, grants, the exact policy set on all migration-managed tables, legacy-table protection when those tables exist, and cross-user isolation for core and plugin records.

After deployment, verify the live project with read-only queries:

```sql
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
order by table_name, grantee, privilege_type;

select table_name, column_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and column_name in ('owner_id', 'user_id')
order by table_name, column_name;
```

A successful build alone is not proof of database security; the SQL test suite and post-deployment checks are required.
