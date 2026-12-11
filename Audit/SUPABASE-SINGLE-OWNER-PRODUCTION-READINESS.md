# Supabase single-owner production readiness audit

- Repository: `felhosip-web/Koltseg-Web`
- Base branch: `main`
- Base SHA: `62913d994d9fc8b58ee4ef51f75638014073d6b8`
- Audit date: 2026-12-11
- Scope: read-only inspection of repository code and live Supabase metadata
- Live database changes: none
- Production data observed: all 16 public tables currently report 0 rows

## Intended operating model

This is a single-owner application. The target is one authenticated owner account, not a multi-user product. The browser must use only a Supabase publishable key; no service-role or secret key may enter frontend code. Every application-data table must be inaccessible to anonymous requests and restricted to the authenticated owner. Public sign-up should be disabled after the one owner account is provisioned.

## Verified live database state

- PostgreSQL 17, EU region; project is active.
- 16 public tables; RLS is enabled on all 16.
- All 16 tables currently report zero rows.
- Applied migration history:
  - `20260712222340_init_schema`
  - `20260814000000_add_item_id_month`
  - `20261007000000_add_plugin_records`
- Repository also contains two migrations absent from remote history:
  - `20261022000000_add_op_id_and_schema_version.sql`
  - `20261028000000_add_stale_write_and_tombstone_protection.sql`
- `plugin_records` is missing `schema_version`, `op_id`, and their indexes on the live database.
- The tombstone/stale-write trigger set from the 20261028 migration is absent.
- Existing remote schema has drift from repository migrations: UUID-vs-TEXT primary key types in several tables and missing columns including `entries.isStorno`, `incomings.isStorno`, and `plugin_fuel_logs.paymentMethod`. Four legacy plugin tables exist remotely but are not created by the current migration chain.
- 15 tables have permissive `FOR ALL USING (true) WITH CHECK (true)` policies. Combined with anon grants, these policies expose data to unauthenticated clients.
- `plugin_records` instead has an authenticated-only policy based on `auth.uid() = user_id`; current app code does not establish an Auth session.
- Security advisor warning: `public.delete_item_cascade()` has a mutable search_path.

## Verified application-code findings

- `CloudSync.init()` creates the Supabase client with `persistSession: true`, but no sign-in/session lifecycle was found in the inspected application code. Session persistence alone does not authenticate a user.
- Sync pushes and pulls core tables directly through the browser client.
- `SyncService` currently includes `ai_api_key` in the `app_settings.settings_json` payload. This must be removed from cloud sync. It must remain local-only; never migrate or upload this secret.
- The current audit document describes permissive RLS as acceptable for BYOK. That is not a safe production boundary: a publishable key is expected to be public, so database access must be secured by Auth and RLS.
- `plugin_records` has an owner policy, but without an authenticated session plugin sync is not expected to work reliably.

## Required implementation plan

1. **Freeze the schema contract.** Reconcile the live schema with the complete repository migration chain. Do not blindly replay the old initial migration or run `db push` while migration history and schema differ.
2. **Single-owner authentication.** Add a clear login/logout/session-restoration flow using Supabase Auth. Do not introduce user-facing open registration. Provision one owner account and disable public sign-ups in project Auth settings.
3. **Owner-scoped data model.** Add an owner UUID column to every application-data table (reuse `user_id` for `plugin_records`), enforce non-null ownership for new writes, and create SELECT/INSERT/UPDATE/DELETE policies restricted to `(select auth.uid()) = owner_id`. Include UPDATE `WITH CHECK`. Anonymous access must be denied.
4. **Sync hardening.** Wait for a valid session before cloud sync; handle expired sessions and sign-out; prevent cross-account/anonymous writes; preserve offline queue behavior; never silently treat authorization failures as successful sync.
5. **Secret hygiene.** Remove AI API keys and any other credentials from `app_settings` cloud payload and from remote settings on any future migration if such values exist. Keep API secrets local-only.
6. **Migration repair.** Build a forward-only, idempotent migration based on a verified schema diff. Add missing columns/indexes/triggers and resolve legacy tables/type drift deliberately. Do not rewrite already-applied migration files.
7. **Database hardening.** Fix function search_path, review grants, indexes, trigger correctness, and tombstone ownership/locking.
8. **Verification.** Add automated tests for anonymous denial, owner CRUD, cross-owner denial, session restoration, offline/online queue recovery, tombstone/stale-write behavior, and secret exclusion. Run app tests/build and Supabase security/performance advisors before production.
9. **Operational readiness.** Document backup/restore, migration procedure, account recovery, and a pre-release checklist.

## Release blockers

- Permissive anonymous access on 15 tables.
- No application Auth flow despite an authenticated-only plugin table.
- AI API key included in cloud settings payload.
- Live schema/migration-history drift.
- Missing durable-sync and tombstone migrations in remote history.
- Mutable search_path warning on a public trigger function.

## Safety boundary for this work

All changes should be developed on a feature branch and delivered through a PR. Do not change `main`, do not merge without explicit owner approval, and do not apply schema changes to the live Supabase project until the forward migration has been reviewed, tested against a staging/development database, and a backup/rollback plan is agreed. The current audit did not modify the live database.
