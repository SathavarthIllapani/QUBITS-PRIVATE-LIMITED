-- Run AFTER 01_migration.sql. Everything is rolled back.
-- An "error" that starts with SELFTEST OK means the history works.
DO $selftest$
DECLARE
  v_id uuid;
  v_n integer;
  v_ok boolean;
BEGIN
  INSERT INTO public.analyses (user_id, file_name, storage_path)
  VALUES ('00000000-0000-0000-0000-00000000aaaa', 'selftest.pdf', 'selftest/selftest.pdf')
  RETURNING id INTO v_id;

  UPDATE public.analyses SET status = 'reviewed', calculator_id = 'assay-as-is', updated_at = now() WHERE id = v_id;
  UPDATE public.analyses SET updated_at = now() WHERE id = v_id;  -- no real change: must NOT be recorded
  DELETE FROM public.analyses WHERE id = v_id;

  SELECT h.revisions, h.intact INTO v_n, v_ok FROM public.verify_analysis_history(v_id) h;

  IF v_n IS DISTINCT FROM 3 OR v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'SELFTEST FAILED: revisions=% (expected 3), intact=%', v_n, v_ok;
  END IF;
  RAISE EXCEPTION 'SELFTEST OK: 3 revisions recorded, hash chain intact (test data rolled back)';
END
$selftest$;
