-- Database-level security regression tests for the single-owner model.
-- Run with: supabase test db

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.plan(78);

-- pgTAP functions are called while simulating the authenticated role below.
GRANT USAGE ON SCHEMA extensions TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO authenticated;

SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.items'::regclass),
    'RLS enabled on public.items'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'items' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.items'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.items', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.items', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.items', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.items', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.items', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.items', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.items', 'TRIGGER'),
    'anon has no CRUD privileges on public.items'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.items', 'SELECT')
    AND has_table_privilege('authenticated', 'public.items', 'INSERT')
    AND has_table_privilege('authenticated', 'public.items', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.items', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.items', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.items', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.items', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.items'
);
SELECT extensions.policies_are(
    'public',
    'items',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.months'::regclass),
    'RLS enabled on public.months'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'months' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.months'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.months', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.months', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.months', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.months', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.months', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.months', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.months', 'TRIGGER'),
    'anon has no CRUD privileges on public.months'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.months', 'SELECT')
    AND has_table_privilege('authenticated', 'public.months', 'INSERT')
    AND has_table_privilege('authenticated', 'public.months', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.months', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.months', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.months', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.months', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.months'
);
SELECT extensions.policies_are(
    'public',
    'months',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.entries'::regclass),
    'RLS enabled on public.entries'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'entries' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.entries'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.entries', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.entries', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.entries', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.entries', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.entries', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.entries', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.entries', 'TRIGGER'),
    'anon has no CRUD privileges on public.entries'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.entries', 'SELECT')
    AND has_table_privilege('authenticated', 'public.entries', 'INSERT')
    AND has_table_privilege('authenticated', 'public.entries', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.entries', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.entries', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.entries', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.entries', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.entries'
);
SELECT extensions.policies_are(
    'public',
    'entries',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.templates'::regclass),
    'RLS enabled on public.templates'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'templates' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.templates'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.templates', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.templates', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.templates', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.templates', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.templates', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.templates', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.templates', 'TRIGGER'),
    'anon has no CRUD privileges on public.templates'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.templates', 'SELECT')
    AND has_table_privilege('authenticated', 'public.templates', 'INSERT')
    AND has_table_privilege('authenticated', 'public.templates', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.templates', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.templates', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.templates', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.templates', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.templates'
);
SELECT extensions.policies_are(
    'public',
    'templates',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.reminders'::regclass),
    'RLS enabled on public.reminders'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'reminders' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.reminders'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.reminders', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.reminders', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.reminders', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.reminders', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.reminders', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.reminders', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.reminders', 'TRIGGER'),
    'anon has no CRUD privileges on public.reminders'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.reminders', 'SELECT')
    AND has_table_privilege('authenticated', 'public.reminders', 'INSERT')
    AND has_table_privilege('authenticated', 'public.reminders', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.reminders', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.reminders', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.reminders', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.reminders', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.reminders'
);
SELECT extensions.policies_are(
    'public',
    'reminders',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.incomings'::regclass),
    'RLS enabled on public.incomings'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'incomings' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.incomings'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.incomings', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.incomings', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.incomings', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.incomings', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.incomings', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.incomings', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.incomings', 'TRIGGER'),
    'anon has no CRUD privileges on public.incomings'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.incomings', 'SELECT')
    AND has_table_privilege('authenticated', 'public.incomings', 'INSERT')
    AND has_table_privilege('authenticated', 'public.incomings', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.incomings', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.incomings', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.incomings', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.incomings', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.incomings'
);
SELECT extensions.policies_are(
    'public',
    'incomings',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.incoming_senders'::regclass),
    'RLS enabled on public.incoming_senders'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'incoming_senders' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.incoming_senders'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.incoming_senders', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.incoming_senders', 'TRIGGER'),
    'anon has no CRUD privileges on public.incoming_senders'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.incoming_senders', 'SELECT')
    AND has_table_privilege('authenticated', 'public.incoming_senders', 'INSERT')
    AND has_table_privilege('authenticated', 'public.incoming_senders', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.incoming_senders', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.incoming_senders', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.incoming_senders', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.incoming_senders', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.incoming_senders'
);
SELECT extensions.policies_are(
    'public',
    'incoming_senders',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.deleted_records'::regclass),
    'RLS enabled on public.deleted_records'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'deleted_records' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.deleted_records'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.deleted_records', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.deleted_records', 'TRIGGER'),
    'anon has no CRUD privileges on public.deleted_records'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.deleted_records', 'SELECT')
    AND has_table_privilege('authenticated', 'public.deleted_records', 'INSERT')
    AND has_table_privilege('authenticated', 'public.deleted_records', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.deleted_records', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.deleted_records', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.deleted_records', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.deleted_records', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.deleted_records'
);
SELECT extensions.policies_are(
    'public',
    'deleted_records',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.works'::regclass),
    'RLS enabled on public.works'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'works' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.works'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.works', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.works', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.works', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.works', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.works', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.works', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.works', 'TRIGGER'),
    'anon has no CRUD privileges on public.works'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.works', 'SELECT')
    AND has_table_privilege('authenticated', 'public.works', 'INSERT')
    AND has_table_privilege('authenticated', 'public.works', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.works', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.works', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.works', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.works', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.works'
);
SELECT extensions.policies_are(
    'public',
    'works',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.app_settings'::regclass),
    'RLS enabled on public.app_settings'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'app_settings' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.app_settings'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.app_settings', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.app_settings', 'TRIGGER'),
    'anon has no CRUD privileges on public.app_settings'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.app_settings', 'SELECT')
    AND has_table_privilege('authenticated', 'public.app_settings', 'INSERT')
    AND has_table_privilege('authenticated', 'public.app_settings', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.app_settings', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.app_settings', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.app_settings', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.app_settings', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.app_settings'
);
SELECT extensions.policies_are(
    'public',
    'app_settings',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);

SELECT extensions.ok(
    NOT EXISTS (
        SELECT 1
          FROM public.app_settings
         WHERE COALESCE(settings_json, '{}'::jsonb) ? 'ai_api_key'
    ),
    'legacy AI API keys are removed from cloud settings'
);

SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'entries'
           AND column_name = 'isStorno'
           AND data_type = 'boolean'
           AND column_default = 'false'
    ),
    'entries.isStorno exists as BOOLEAN DEFAULT FALSE'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'incomings'
           AND column_name = 'isStorno'
           AND data_type = 'boolean'
           AND column_default = 'false'
    ),
    'incomings.isStorno exists as BOOLEAN DEFAULT FALSE'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'plugin_fuel_logs'
           AND column_name = 'paymentMethod'
           AND data_type = 'text'
           AND column_default LIKE '%Kártya%'
    ),
    'plugin_fuel_logs.paymentMethod exists as TEXT DEFAULT Kártya'
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.plugin_fuel_logs'::regclass),
    'RLS enabled on public.plugin_fuel_logs'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'plugin_fuel_logs' AND column_name = 'owner_id'
    ),
    'owner_id exists on public.plugin_fuel_logs'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.plugin_fuel_logs', 'TRIGGER'),
    'anon has no CRUD privileges on public.plugin_fuel_logs'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'SELECT')
    AND has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'INSERT')
    AND has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.plugin_fuel_logs', 'TRIGGER'),
    'authenticated has only the required CRUD access on public.plugin_fuel_logs'
);
SELECT extensions.policies_are(
    'public',
    'plugin_fuel_logs',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);
SELECT extensions.ok(
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.plugin_records'::regclass),
    'RLS enabled on public.plugin_records'
);
SELECT extensions.ok(
    EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'plugin_records' AND column_name = 'user_id'
    ) AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'plugin_records' AND column_name = 'user_id'
           AND is_nullable = 'NO'
    ),
    'plugin_records.user_id exists and is NOT NULL'
);
SELECT extensions.ok(
    NOT has_table_privilege('anon', 'public.plugin_records', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.plugin_records', 'TRIGGER'),
    'anon has no CRUD privileges on public.plugin_records'
);
SELECT extensions.ok(
    has_table_privilege('authenticated', 'public.plugin_records', 'SELECT')
    AND has_table_privilege('authenticated', 'public.plugin_records', 'INSERT')
    AND has_table_privilege('authenticated', 'public.plugin_records', 'UPDATE')
    AND has_table_privilege('authenticated', 'public.plugin_records', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.plugin_records', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.plugin_records', 'REFERENCES')
    AND NOT has_table_privilege('authenticated', 'public.plugin_records', 'TRIGGER'),
    'authenticated has the required CRUD access on public.plugin_records'
);
SELECT extensions.policies_are(
    'public',
    'plugin_records',
    ARRAY['owner_delete', 'owner_insert', 'owner_select', 'owner_update']
);

-- Legacy tables are present in the production database but are not created by
-- the current migration chain. If one exists, it must receive the same guard.
SELECT extensions.ok(
    to_regclass('public.plugin_shopping_list') IS NULL OR (
        (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.plugin_shopping_list'))
        AND EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'plugin_shopping_list' AND column_name = 'owner_id'
        )
        AND NOT has_table_privilege('anon', 'public.plugin_shopping_list', 'SELECT')
        AND (SELECT count(*) = 4 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'plugin_shopping_list'
                AND policyname IN ('owner_select', 'owner_insert', 'owner_update', 'owner_delete'))
    ),
    'legacy table public.plugin_shopping_list is secured if present'
);
SELECT extensions.ok(
    to_regclass('public.plugin_quick_notes') IS NULL OR (
        (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.plugin_quick_notes'))
        AND EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'plugin_quick_notes' AND column_name = 'owner_id'
        )
        AND NOT has_table_privilege('anon', 'public.plugin_quick_notes', 'SELECT')
        AND (SELECT count(*) = 4 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'plugin_quick_notes'
                AND policyname IN ('owner_select', 'owner_insert', 'owner_update', 'owner_delete'))
    ),
    'legacy table public.plugin_quick_notes is secured if present'
);
SELECT extensions.ok(
    to_regclass('public.plugin_mileage_saved_trips') IS NULL OR (
        (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.plugin_mileage_saved_trips'))
        AND EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'plugin_mileage_saved_trips' AND column_name = 'owner_id'
        )
        AND NOT has_table_privilege('anon', 'public.plugin_mileage_saved_trips', 'SELECT')
        AND (SELECT count(*) = 4 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'plugin_mileage_saved_trips'
                AND policyname IN ('owner_select', 'owner_insert', 'owner_update', 'owner_delete'))
    ),
    'legacy table public.plugin_mileage_saved_trips is secured if present'
);
SELECT extensions.ok(
    to_regclass('public.plugin_calc_history') IS NULL OR (
        (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.plugin_calc_history'))
        AND EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'plugin_calc_history' AND column_name = 'owner_id'
        )
        AND NOT has_table_privilege('anon', 'public.plugin_calc_history', 'SELECT')
        AND (SELECT count(*) = 4 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'plugin_calc_history'
                AND policyname IN ('owner_select', 'owner_insert', 'owner_update', 'owner_delete'))
    ),
    'legacy table public.plugin_calc_history is secured if present'
);

-- Add test identities and fixtures inside this transaction only.
INSERT INTO auth.users (id, email)
VALUES
    ('10a6f030-ed87-4e7a-971c-53785e0be9aa', 'felhosip@gmail.com'),
    ('20000000-0000-4000-8000-000000000002', 'rls-outsider@example.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.items (id, name, owner_id)
VALUES ('30000000-0000-4000-8000-000000000001', 'owner fixture', '10a6f030-ed87-4e7a-971c-53785e0be9aa');

INSERT INTO public.plugin_records
    (id, plugin_id, collection, record_key, data, user_id)
VALUES
    ('rls-owner-fixture', 'rls-test', 'rls-test', 'owner-fixture', '{}'::jsonb, '10a6f030-ed87-4e7a-971c-53785e0be9aa');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10a6f030-ed87-4e7a-971c-53785e0be9aa', true);

SELECT extensions.is(
    (SELECT count(*)::integer FROM public.items WHERE id = '30000000-0000-4000-8000-000000000001'),
    1,
    'the owner can read an owned core record'
);
SELECT extensions.is(
    (SELECT count(*)::integer FROM public.plugin_records WHERE id = 'rls-owner-fixture'),
    1,
    'the owner can read an owned plugin record'
);
SELECT extensions.lives_ok(
    $$INSERT INTO public.items (id, name) VALUES ('30000000-0000-4000-8000-000000000003', 'owner insert')$$,
    'the owner can insert a core record using the owner default'
);
SELECT extensions.lives_ok(
    $sql$INSERT INTO public.plugin_records (id, plugin_id, collection, record_key, data)
      VALUES ('rls-owner-insert', 'rls-test', 'rls-test', 'owner-insert', '{}'::jsonb)$sql$,
    'the owner can insert a plugin record using the owner default'
);

SELECT set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);

SELECT extensions.throws_ok(
    $sql$INSERT INTO public.items (id, name, owner_id)
      VALUES ('30000000-0000-4000-8000-000000000004', 'outsider insert', '20000000-0000-4000-8000-000000000002')$sql$,
    '42501',
    NULL,
    'an outsider cannot insert a core record with an explicit owner_id'
);
SELECT extensions.throws_ok(
    $sql$INSERT INTO public.plugin_records (id, plugin_id, collection, record_key, data, user_id)
      VALUES ('rls-outsider-insert', 'rls-test', 'rls-test', 'outsider-insert', '{}'::jsonb, '20000000-0000-4000-8000-000000000002')$sql$,
    '42501',
    NULL,
    'an outsider cannot insert a plugin record with an explicit user_id'
);

SELECT extensions.is(
    (SELECT count(*)::integer FROM public.items),
    0,
    'a different authenticated user cannot read core records'
);
SELECT extensions.is(
    (SELECT count(*)::integer FROM public.plugin_records),
    0,
    'a different authenticated user cannot read plugin records'
);
-- RLS filters unauthorized UPDATE and DELETE statements to zero affected rows.
-- Execute them as the outsider, then verify as the database test owner that the
-- original fixture still exists and its value was not changed.
UPDATE public.items
   SET name = 'unauthorized update'
 WHERE id = '30000000-0000-4000-8000-000000000001';

DELETE FROM public.items
 WHERE id = '30000000-0000-4000-8000-000000000001';

RESET ROLE;

SELECT extensions.is(
    (SELECT count(*)::integer FROM public.items
      WHERE id = '30000000-0000-4000-8000-000000000001'
        AND name = 'owner fixture'),
    1,
    'a different authenticated user cannot update the owner record'
);
SELECT extensions.is(
    (SELECT count(*)::integer FROM public.items
      WHERE id = '30000000-0000-4000-8000-000000000001'),
    1,
    'a different authenticated user cannot delete the owner record'
);
SELECT * FROM extensions.finish();
ROLLBACK;
