-- Reconcile three columns present in the canonical initial schema but
-- Explicit transaction is required: Supabase CLI does not wrap migration files.
BEGIN;
-- missing from the hosted database. Keep the original column names, types,
-- and defaults so existing application queries continue to work unchanged.
--
-- Adding a column with a constant DEFAULT also initializes existing rows
-- without rewriting application data. This file is run transactionally by
-- Supabase CLI; the locks prevent concurrent writes during the schema change.

LOCK TABLE public.entries, public.incomings, public.plugin_fuel_logs
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.entries
    ADD COLUMN IF NOT EXISTS "isStorno" BOOLEAN DEFAULT FALSE;

ALTER TABLE public.incomings
    ADD COLUMN IF NOT EXISTS "isStorno" BOOLEAN DEFAULT FALSE;

ALTER TABLE public.plugin_fuel_logs
    ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT DEFAULT 'Kártya';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'entries'
           AND column_name = 'isStorno'
           AND data_type = 'boolean'
    ) THEN
        RAISE EXCEPTION 'Schema reconciliation failed: public.entries."isStorno" must be BOOLEAN';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'incomings'
           AND column_name = 'isStorno'
           AND data_type = 'boolean'
    ) THEN
        RAISE EXCEPTION 'Schema reconciliation failed: public.incomings."isStorno" must be BOOLEAN';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'plugin_fuel_logs'
           AND column_name = 'paymentMethod'
           AND data_type = 'text'
    ) THEN
        RAISE EXCEPTION 'Schema reconciliation failed: public.plugin_fuel_logs."paymentMethod" must be TEXT';
    END IF;
END
$$;

COMMIT;
