-- Keep each Driver module completion and its immutable audit event in one transaction.
-- Also permit safe idempotent retries to repair completions created before this migration.
CREATE UNIQUE INDEX training_audit_completion_idempotency_idx
 ON public.training_audit_events ((details->>'completion_id'))
 WHERE event_type = 'module_read_and_understood_acknowledged'
   AND details ? 'completion_id';

CREATE OR REPLACE FUNCTION public.record_driver_training_completion(
 p_driver_user_id uuid,
 p_course_id uuid,
 p_module_id uuid,
 p_acknowledgement_id uuid,
 p_course_version text,
 p_module_content_sha256 text,
 p_acknowledgement_sha256 text,
 p_course_key text,
 p_module_key text
)
RETURNS TABLE(completion_id uuid, completed_at timestamptz, inserted boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
 v_completion_id uuid;
 v_completed_at timestamptz;
 v_inserted boolean := false;
 v_existing_acknowledgement_id uuid;
 v_existing_content_hash text;
BEGIN
 -- Verify that the supplied immutable acknowledgement belongs to this exact
 -- driver, course, module and content/acknowledgement version.
 PERFORM 1
 FROM public.training_acknowledgements a
 JOIN public.training_modules m ON m.id = a.module_id AND m.course_id = a.course_id
 JOIN public.training_courses c ON c.id = a.course_id
 WHERE a.id = p_acknowledgement_id
   AND a.driver_user_id = p_driver_user_id
   AND a.course_id = p_course_id
   AND a.module_id = p_module_id
   AND a.course_version = p_course_version
   AND a.module_content_sha256 = p_module_content_sha256
   AND a.acknowledgement_sha256 = p_acknowledgement_sha256
   AND c.course_key = p_course_key
   AND c.version = p_course_version
   AND m.module_key = p_module_key
   AND m.mandatory = true
   AND m.active = true;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'training acknowledgement does not match completion request'
     USING ERRCODE = '23514';
 END IF;

 INSERT INTO public.training_module_completions(
   driver_user_id, course_id, module_id, acknowledgement_id,
   course_version, module_content_sha256
 )
 VALUES (
   p_driver_user_id, p_course_id, p_module_id, p_acknowledgement_id,
   p_course_version, p_module_content_sha256
 )
 ON CONFLICT (driver_user_id, module_id, course_version) DO NOTHING
 RETURNING id, training_module_completions.completed_at
 INTO v_completion_id, v_completed_at;
 v_inserted := FOUND;

 IF NOT v_inserted THEN
   SELECT id, completed_at, acknowledgement_id, module_content_sha256
   INTO v_completion_id, v_completed_at, v_existing_acknowledgement_id, v_existing_content_hash
   FROM public.training_module_completions
   WHERE driver_user_id = p_driver_user_id
     AND module_id = p_module_id
     AND course_version = p_course_version;
   IF NOT FOUND THEN
     RAISE EXCEPTION 'completion conflict could not be resolved'
       USING ERRCODE = '40001';
   END IF;
   IF v_existing_acknowledgement_id <> p_acknowledgement_id
      OR v_existing_content_hash <> p_module_content_sha256 THEN
     RAISE EXCEPTION 'existing completion does not match acknowledgement'
       USING ERRCODE = '23514';
   END IF;
 END IF;

 -- The unique expression index makes this insert idempotent. Because this
 -- function runs in one PostgreSQL transaction, a failed audit insert also
 -- rolls back a newly inserted completion.
 INSERT INTO public.training_audit_events(
   actor_user_id, driver_user_id, event_type, course_key, course_version,
   module_key, details
 )
 VALUES (
   p_driver_user_id, p_driver_user_id, 'module_read_and_understood_acknowledged',
   p_course_key, p_course_version, p_module_key,
   jsonb_build_object(
     'acknowledgement_id', p_acknowledgement_id,
     'acknowledgement_sha256', p_acknowledgement_sha256,
     'module_content_sha256', p_module_content_sha256,
     'completion_id', v_completion_id
   )
 )
 ON CONFLICT DO NOTHING;

 RETURN QUERY SELECT v_completion_id, v_completed_at, v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.record_driver_training_completion(
 uuid, uuid, uuid, uuid, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_driver_training_completion(
 uuid, uuid, uuid, uuid, text, text, text, text, text
) TO service_role;
