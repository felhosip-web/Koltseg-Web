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

The migration stops if an unexpected public table appears, a required table is missing, or any application table already contains rows. This prevents silently assigning unknown records to the owner. The live database was read-only audited immediately before this PR and all 16 known tables contained zero rows.

## SQL privileges and future tables

- `anon` loses all table privileges.
- `authenticated` receives only SELECT, INSERT, UPDATE, and DELETE, subject to owner RLS.
- Default privileges for new public tables, functions, and sequences are revoked from PUBLIC, anon, and authenticated. New objects must receive reviewed explicit grants and RLS policies.

## Credentials

The AI API key remains in local browser storage only. It is no longer included in `app_settings.settings_json`, and an old cloud-side `ai_api_key` is ignored and rewritten out of the settings row on the next sync.

Supabase publishable keys are public client identifiers, not database passwords. Never put a Supabase secret/service-role key in the browser or repository.

## Migration history and deployment order

At the time this PR was prepared, the live Supabase migration history contained only:

1. `20260712222340_init_schema`
2. `20260814000000_add_item_id_month`
3. `20261007000000_add_plugin_records`

The repository also contains four unapplied migrations:

- `20261022000000_add_op_id_and_schema_version.sql`
- `20261028000000_add_stale_write_and_tombstone_protection.sql`
- `20261101000000_add_incomings_currency.sql`
- `20261102000000_add_incomings_created_at.sql`

The existing `.github/workflows/supabase-deploy.yml` runs `supabase db push` on pushes to `main` when migration files change. Therefore, merging this PR will cause the deploy workflow to apply the four older pending migrations first, followed by the owner-scope migration. Review this complete ordered chain before approving a merge.

No live database changes were made while preparing this PR. Do not manually run the migration or merge this PR until the complete migration chain has passed local database tests and the deployment plan has been reviewed.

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
