-- Tamper-evident revision history for public.analyses.
-- Safe to run more than once. Run in the Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.analysis_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_id uuid NOT NULL,
  user_id uuid NOT NULL,
  revision integer NOT NULL,
  action text NOT NULL CHECK (action IN ('baseline', 'create', 'update', 'delete')),
  changed_fields text[] NOT NULL DEFAULT '{}'::text[],
  snapshot jsonb NOT NULL,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now(),
  prev_hash text,
  row_hash text NOT NULL,
  UNIQUE (analysis_id, revision)
);

CREATE INDEX IF NOT EXISTS analysis_revisions_user_idx
  ON public.analysis_revisions (user_id, changed_at DESC);

-- Append-only from the app's point of view: users may only READ their own history.
ALTER TABLE public.analysis_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.analysis_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.analysis_revisions TO authenticated;
GRANT SELECT ON public.analysis_revisions TO service_role;

DROP POLICY IF EXISTS "Users select own analysis revisions" ON public.analysis_revisions;
CREATE POLICY "Users select own analysis revisions"
  ON public.analysis_revisions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Checksum linking each entry to the previous one (a hash chain).
CREATE OR REPLACE FUNCTION public.analysis_revision_hash(
  p_prev text,
  p_analysis uuid,
  p_revision integer,
  p_action text,
  p_changed_at timestamptz,
  p_snapshot jsonb
) RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT encode(
    sha256(convert_to(
      coalesce(p_prev, '') || '|' || p_analysis::text || '|' || p_revision::text || '|' || p_action || '|' ||
      to_char(p_changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || p_snapshot::text,
      'UTF8')),
    'hex')
$function$;

-- Records every create / change / delete of an analysis.
CREATE OR REPLACE FUNCTION public.record_analysis_revision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row jsonb;
  v_old jsonb;
  v_action text;
  v_fields text[] := '{}'::text[];
  v_analysis uuid;
  v_user uuid;
  v_prev text;
  v_rev integer;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'create';
    v_row := to_jsonb(NEW);
    v_analysis := NEW.id;
    v_user := NEW.user_id;
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'update';
    v_row := to_jsonb(NEW);
    v_old := to_jsonb(OLD);
    v_analysis := NEW.id;
    v_user := NEW.user_id;
    SELECT coalesce(array_agg(n.key ORDER BY n.key), '{}'::text[])
      INTO v_fields
      FROM jsonb_each(v_row) AS n
     WHERE n.value IS DISTINCT FROM (v_old -> n.key);
    -- Ignore saves that change nothing except the timestamp.
    IF cardinality(array_remove(v_fields, 'updated_at')) = 0 THEN
      RETURN NEW;
    END IF;
  ELSE
    v_action := 'delete';
    v_row := to_jsonb(OLD);
    v_analysis := OLD.id;
    v_user := OLD.user_id;
  END IF;

  SELECT r.row_hash, r.revision
    INTO v_prev, v_rev
    FROM public.analysis_revisions r
   WHERE r.analysis_id = v_analysis
   ORDER BY r.revision DESC
   LIMIT 1;
  v_rev := coalesce(v_rev, 0) + 1;

  INSERT INTO public.analysis_revisions
    (analysis_id, user_id, revision, action, changed_fields, snapshot, changed_by, changed_at, prev_hash, row_hash)
  VALUES
    (v_analysis, v_user, v_rev, v_action, v_fields, v_row, auth.uid(), v_now, v_prev,
     public.analysis_revision_hash(v_prev, v_analysis, v_rev, v_action, v_now, v_row));

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS analyses_record_revision ON public.analyses;
CREATE TRIGGER analyses_record_revision
  AFTER INSERT OR UPDATE OR DELETE ON public.analyses
  FOR EACH ROW EXECUTE FUNCTION public.record_analysis_revision();

-- Re-computes the chain and reports whether it is intact (runs with the caller's access).
CREATE OR REPLACE FUNCTION public.verify_analysis_history(p_analysis_id uuid)
RETURNS TABLE (revisions integer, intact boolean, first_bad_revision integer)
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  r record;
  v_prev text := NULL;
  v_count integer := 0;
BEGIN
  revisions := 0;
  intact := true;
  first_bad_revision := NULL;
  FOR r IN
    SELECT ar.*
      FROM public.analysis_revisions ar
     WHERE ar.analysis_id = p_analysis_id
     ORDER BY ar.revision
  LOOP
    v_count := v_count + 1;
    IF r.revision <> v_count
       OR r.prev_hash IS DISTINCT FROM v_prev
       OR r.row_hash <> public.analysis_revision_hash(
            r.prev_hash, r.analysis_id, r.revision, r.action, r.changed_at, r.snapshot) THEN
      intact := false;
      first_bad_revision := r.revision;
      EXIT;
    END IF;
    v_prev := r.row_hash;
  END LOOP;
  revisions := v_count;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_analysis_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_analysis_history(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.analysis_revision_hash(text, uuid, integer, text, timestamptz, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.analysis_revision_hash(text, uuid, integer, text, timestamptz, jsonb) TO authenticated, service_role;

-- One-time baseline for runs that existed before this migration.
DO $backfill$
DECLARE
  a record;
  v_now timestamptz;
  v_row jsonb;
BEGIN
  FOR a IN SELECT * FROM public.analyses ORDER BY created_at LOOP
    IF NOT EXISTS (SELECT 1 FROM public.analysis_revisions WHERE analysis_id = a.id) THEN
      v_now := clock_timestamp();
      v_row := to_jsonb(a);
      INSERT INTO public.analysis_revisions
        (analysis_id, user_id, revision, action, changed_fields, snapshot, changed_by, changed_at, prev_hash, row_hash)
      VALUES
        (a.id, a.user_id, 1, 'baseline', '{}'::text[], v_row, NULL, v_now, NULL,
         public.analysis_revision_hash(NULL, a.id, 1, 'baseline', v_now, v_row));
    END IF;
  END LOOP;
END
$backfill$;
