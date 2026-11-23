-- Stops recording history but KEEPS the existing history table.
DROP TRIGGER IF EXISTS analyses_record_revision ON public.analyses;

-- To remove everything (this deletes all recorded history), also run:
-- DROP FUNCTION IF EXISTS public.verify_analysis_history(uuid);
-- DROP FUNCTION IF EXISTS public.record_analysis_revision();
-- DROP FUNCTION IF EXISTS public.analysis_revision_hash(text, uuid, integer, text, timestamptz, jsonb);
-- DROP TABLE IF EXISTS public.analysis_revisions;
