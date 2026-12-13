-- Single-owner data isolation for Koltseg-Web.
-- Owner: felhosip@gmail.com (10a6f030-ed87-4e7a-971c-53785e0be9aa)
--
-- Existing application rows are preserved and assigned to the sole
-- provisioned owner. The migration locks every known application table before
-- changing ownership, so no concurrent write can escape the owner assignment.
-- The owner Auth account must exist before this migration is deployed.

DO $$
DECLARE
    v_required_tables TEXT[] := ARRAY[
        'items', 'months', 'entries', 'templates', 'reminders',
        'incomings', 'incoming_senders', 'deleted_records', 'works',
        'app_settings', 'plugin_fuel_logs', 'plugin_records'
    ];
    v_all_tables TEXT[] := ARRAY[
        'items', 'months', 'entries', 'templates', 'reminders',
        'incomings', 'incoming_senders', 'deleted_records', 'works',
        'app_settings', 'plugin_fuel_logs', 'plugin_records',
        'plugin_shopping_list', 'plugin_quick_notes',
        'plugin_mileage_saved_trips', 'plugin_calc_history'
    ];
    v_table TEXT;
    v_unexpected TEXT[];
    v_owner_id CONSTANT UUID := '10a6f030-ed87-4e7a-971c-53785e0be9aa'::uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_owner_id) THEN
        RAISE EXCEPTION
            'Owner-scope migration stopped: provisioned Auth user % does not exist',
            v_owner_id;
    END IF;

    SELECT array_agg(tablename ORDER BY tablename)
      INTO v_unexpected
      FROM pg_tables
     WHERE schemaname = 'public'
       AND NOT (tablename = ANY(v_all_tables));

    IF v_unexpected IS NOT NULL THEN
        RAISE EXCEPTION
            'Owner-scope migration stopped: unexpected public tables require an explicit ownership decision: %',
            array_to_string(v_unexpected, ', ');
    END IF;

    FOREACH v_table IN ARRAY v_required_tables LOOP
        IF to_regclass(format('public.%I', v_table)) IS NULL THEN
            RAISE EXCEPTION
                'Owner-scope migration stopped: required table public.% is missing',
                v_table;
        END IF;
    END LOOP;

    -- Supabase CLI executes each migration file transactionally. Acquire
    -- ACCESS EXCLUSIVE locks in a stable order before checking emptiness; these
    -- locks remain held through the owner-column DDL below and block concurrent
    -- INSERT/UPDATE/DELETE until the migration commits.
    FOR v_table IN
        SELECT unnest(v_all_tables) AS table_name
        ORDER BY table_name
    LOOP
        IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
            EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE', v_table);
        END IF;
    END LOOP;

    -- Existing rows are intentionally retained. The ADD COLUMN ... DEFAULT
    -- statements below assign them to the one owner after these locks are held.
    -- The migration runner wraps this complete file in one transaction, so the
    -- locks survive both DO blocks and all ownership/policy DDL until COMMIT.
END
$;

-- The eleven standard application tables and any legacy plugin tables that
-- still exist in a deployment are tied to the one provisioned Auth user.
DO $$
DECLARE
    v_tables TEXT[] := ARRAY[
        'items', 'months', 'entries', 'templates', 'reminders',
        'incomings', 'incoming_senders', 'deleted_records', 'works',
        'app_settings', 'plugin_fuel_logs',
        'plugin_shopping_list', 'plugin_quick_notes',
        'plugin_mileage_saved_trips', 'plugin_calc_history'
    ];
    v_table TEXT;
BEGIN
    FOREACH v_table IN ARRAY v_tables LOOP
        IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
            EXECUTE format(
                'ALTER TABLE public.%I
                   ADD COLUMN owner_id UUID NOT NULL
                   DEFAULT %L::uuid
                   REFERENCES auth.users(id) ON DELETE RESTRICT',
                v_table, '10a6f030-ed87-4e7a-971c-53785e0be9aa'
            );

            EXECUTE format(
                'CREATE INDEX IF NOT EXISTS %I ON public.%I (owner_id)',
                'idx_' || v_table || '_owner_id', v_table
            );
        END IF;
    END LOOP;
END
$$;

-- plugin_records already has user_id. Preserve its rows but bind all
-- existing records to the sole application owner before enforcing NOT NULL.
UPDATE public.plugin_records
   SET user_id = '10a6f030-ed87-4e7a-971c-53785e0be9aa'::uuid
 WHERE user_id IS DISTINCT FROM '10a6f030-ed87-4e7a-971c-53785e0be9aa'::uuid;

ALTER TABLE public.plugin_records
    ALTER COLUMN user_id SET DEFAULT '10a6f030-ed87-4e7a-971c-53785e0be9aa'::uuid;

ALTER TABLE public.plugin_records
    ALTER COLUMN user_id SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conrelid = 'public.plugin_records'::regclass
           AND conname = 'plugin_records_user_id_fkey'
    ) THEN
        ALTER TABLE public.plugin_records
            ADD CONSTRAINT plugin_records_user_id_fkey
            FOREIGN KEY (user_id)
            REFERENCES auth.users(id)
            ON DELETE RESTRICT;
    END IF;
END
$;

-- Remove any legacy AI credential from cloud settings during the same
-- transaction that installs owner-only access. Advance updated_at beyond both
-- the current row and any tombstone so the stale-write trigger cannot suppress
-- this security cleanup.
UPDATE public.app_settings AS settings
   SET settings_json = COALESCE(settings.settings_json, '{}'::jsonb) - 'ai_api_key',
       updated_at = GREATEST(
           COALESCE(settings.updated_at, '-infinity'::timestamptz),
           NOW(),
           COALESCE((
               SELECT MAX(tombstone.deleted_at)
                 FROM public.deleted_records AS tombstone
                WHERE tombstone.table_name = 'app_settings'
                  AND tombstone.record_id = settings.id
           ), '-infinity'::timestamptz)
       ) + INTERVAL '1 millisecond'
 WHERE COALESCE(settings.settings_json, '{}'::jsonb) ? 'ai_api_key';

-- Remove every previous policy (including permissive legacy policies), then
-- recreate four explicit operation policies for the single owner only.
DO $$
DECLARE
    v_tables TEXT[] := ARRAY[
        'items', 'months', 'entries', 'templates', 'reminders',
        'incomings', 'incoming_senders', 'deleted_records', 'works',
        'app_settings', 'plugin_fuel_logs', 'plugin_records',
        'plugin_shopping_list', 'plugin_quick_notes',
        'plugin_mileage_saved_trips', 'plugin_calc_history'
    ];
    v_table TEXT;
    v_owner_column TEXT;
    v_policy RECORD;
    v_owner_id CONSTANT UUID := '10a6f030-ed87-4e7a-971c-53785e0be9aa'::uuid;
    v_predicate TEXT;
BEGIN
    FOREACH v_table IN ARRAY v_tables LOOP
        IF to_regclass(format('public.%I', v_table)) IS NULL THEN
            CONTINUE;
        END IF;

        v_owner_column := CASE
            WHEN v_table = 'plugin_records' THEN 'user_id'
            ELSE 'owner_id'
        END;

        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);

        FOR v_policy IN
            SELECT policyname
              FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = v_table
        LOOP
            EXECUTE format('DROP POLICY %I ON public.%I', v_policy.policyname, v_table);
        END LOOP;

        v_predicate := format(
            '%I = %L::uuid AND (select auth.uid()) = %L::uuid',
            v_owner_column, v_owner_id::text, v_owner_id::text
        );

        EXECUTE format(
            'CREATE POLICY owner_select ON public.%I FOR SELECT TO authenticated USING (%s)',
            v_table, v_predicate
        );
        EXECUTE format(
            'CREATE POLICY owner_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
            v_table, v_predicate
        );
        EXECUTE format(
            'CREATE POLICY owner_update ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
            v_table, v_predicate, v_predicate
        );
        EXECUTE format(
            'CREATE POLICY owner_delete ON public.%I FOR DELETE TO authenticated USING (%s)',
            v_table, v_predicate
        );

        -- RLS and SQL privileges are separate controls. Remove all client
        -- privileges first, then grant only the four operations the app uses.
        EXECUTE format(
            'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',
            v_table
        );
        EXECUTE format(
            'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',
            v_table
        );
    END LOOP;
END
$$;

-- Future objects in public must be opt-in: a new table/function/sequence
-- receives no client-role privileges until its own reviewed migration grants
-- the minimum required access and enables suitable RLS.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- PostgreSQL grants function EXECUTE to PUBLIC globally by default. The
-- schema-less revoke closes that default for functions in every schema.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
