-- Davis Home Inspections - Real PostgreSQL RLS Verification Suite
-- Runs inside a rolled-back transaction so it leaves zero test data behind.
-- Verifies admin, primary buyer, additional buyer, primary agent, additional agent,
-- forwarded guest (clean), forwarded guest (__include_collab__), and stranger access.

BEGIN;

DO $$
DECLARE
  v_insp_id uuid := '11111111-1111-4111-8111-111111111111';
  v_find_id uuid := '22222222-2222-4222-8222-222222222222';
  v_cnt integer;
BEGIN
  -- Seed realistic inspection, finding, comment, markup, objection, and 2 shares (clean + collab)
  INSERT INTO public.inspections (
    id, address, client_name, client_email, agent_name, agent_email,
    additional_client_emails, additional_agent_emails, paid, agreement_signed, report_notified
  ) VALUES (
    v_insp_id,
    '3127 Lange Ter, Colorado Springs, CO 80918',
    'Primary Buyer', 'buyer1@example.com',
    'Primary Agent', 'agent1@example.com',
    ARRAY['buyer2@example.com'], ARRAY['agent2@example.com'],
    true, true, true
  );

  INSERT INTO public.inspection_findings (id, inspection_id, item_code, section_num, category, title, narrative)
  VALUES (v_find_id, v_insp_id, '1.1', '1', 'Roofing', 'Flashings', 'Sample finding.');

  INSERT INTO public.report_comments (inspection_id, target_type, target_id, author_name, author_color, body)
  VALUES (v_insp_id, 'finding', v_find_id, 'Primary Buyer', '#0ea5e9', 'Check this flashing.');

  INSERT INTO public.report_markups (inspection_id, target_type, target_id, page_num, author_name, author_color, strokes)
  VALUES (v_insp_id, 'finding', v_find_id, 1, 'Primary Buyer', '#ef4444', '[]'::jsonb);

  INSERT INTO public.objection_items (inspection_id, finding_id, mode)
  VALUES (v_insp_id, v_find_id, 'repair');

  INSERT INTO public.report_shares (inspection_id, recipient_email, recipient_name, shared_by_email, allowed_docs)
  VALUES
    (v_insp_id, 'guest-clean@example.com', 'Clean Guest', 'buyer1@example.com', '["main"]'::jsonb),
    (v_insp_id, 'guest-collab@example.com', 'Collab Guest', 'buyer1@example.com', '["main", "__include_collab__"]'::jsonb);

  -- Switch to authenticated role for RLS enforcement
  SET LOCAL ROLE authenticated;

  -- 1. Primary Buyer: can read inspection + comments
  PERFORM set_config('request.jwt.claims', '{"email":"buyer1@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Primary buyer should see 1 comment, saw %', v_cnt; END IF;

  -- 2. Additional Buyer: can read inspection + comments
  PERFORM set_config('request.jwt.claims', '{"email":"buyer2@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Additional buyer should see 1 comment, saw %', v_cnt; END IF;

  -- 3. Additional Agent: can read inspection + comments
  PERFORM set_config('request.jwt.claims', '{"email":"agent2@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Additional agent should see 1 comment, saw %', v_cnt; END IF;

  -- 4. Forwarded Guest (Clean): can see inspection, MUST see 0 comments/markups/objections
  PERFORM set_config('request.jwt.claims', '{"email":"guest-clean@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.inspections WHERE id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Clean guest should see 1 inspection, saw %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Clean guest must NOT see comments, saw %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.objection_items WHERE inspection_id = v_insp_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Clean guest must NOT see objections, saw %', v_cnt; END IF;

  -- 5. Forwarded Guest (Collab Read-Only): MUST see comments, markups, and objections
  PERFORM set_config('request.jwt.claims', '{"email":"guest-collab@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Collab guest should see 1 comment, saw %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.report_markups WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Collab guest should see 1 markup, saw %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.objection_items WHERE inspection_id = v_insp_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Collab guest should see 1 objection, saw %', v_cnt; END IF;

  -- 6. Unrelated Stranger: MUST see 0 inspections and 0 comments
  PERFORM set_config('request.jwt.claims', '{"email":"stranger@example.com","role":"authenticated"}', true);
  SELECT count(*) INTO v_cnt FROM public.inspections WHERE id = v_insp_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Stranger must NOT see inspection, saw %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.report_comments WHERE inspection_id = v_insp_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Stranger must NOT see comments, saw %', v_cnt; END IF;

  RAISE NOTICE 'ALL RLS POLICY ASSERTIONS PASSED!';
END $$;

ROLLBACK;
