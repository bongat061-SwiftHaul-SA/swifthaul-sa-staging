-- Acknowledgement-only, versioned Driver Learning Centre records.
-- Draft-only course: no training is published and no eligibility gate is changed.
CREATE TABLE public.training_courses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_key text NOT NULL,
 version text NOT NULL,
 title text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pilot','active','retired')),
 acknowledgement_text text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 UNIQUE(course_key,version)
);
CREATE TABLE public.training_modules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_key text NOT NULL,
 sort_order integer NOT NULL CHECK (sort_order BETWEEN 1 AND 100),
 title text NOT NULL,
 summary text NOT NULL,
 lesson_text text NOT NULL,
 mandatory boolean NOT NULL DEFAULT true,
 active boolean NOT NULL DEFAULT true,
 UNIQUE(course_id,module_key),
 UNIQUE(course_id,sort_order)
);
CREATE TABLE public.training_acknowledgements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 driver_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 course_version text NOT NULL,
 module_content_sha256 text NOT NULL,
 acknowledgement_sha256 text NOT NULL,
 acknowledged_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(driver_user_id,module_id,course_version)
);
CREATE TABLE public.training_module_completions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 driver_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 acknowledgement_id uuid NOT NULL REFERENCES public.training_acknowledgements(id) ON DELETE RESTRICT,
 course_version text NOT NULL,
 module_content_sha256 text NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(driver_user_id,module_id,course_version)
);
CREATE TABLE public.training_audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_user_id uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 driver_user_id uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 event_type text NOT NULL,
 course_key text,
 course_version text,
 module_key text,
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_audit_driver_created_idx ON public.training_audit_events(driver_user_id,created_at DESC);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['training_courses','training_modules','training_acknowledgements','training_module_completions','training_audit_events'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated',t);
  EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role',t);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.prevent_training_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
 RAISE EXCEPTION 'training history is immutable';
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_training_record_mutation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER training_acknowledgements_immutable
 BEFORE UPDATE OR DELETE ON public.training_acknowledgements
 FOR EACH ROW EXECUTE FUNCTION public.prevent_training_record_mutation();
CREATE TRIGGER training_module_completions_immutable
 BEFORE UPDATE OR DELETE ON public.training_module_completions
 FOR EACH ROW EXECUTE FUNCTION public.prevent_training_record_mutation();
CREATE TRIGGER training_audit_events_immutable
 BEFORE UPDATE OR DELETE ON public.training_audit_events
 FOR EACH ROW EXECUTE FUNCTION public.prevent_training_record_mutation();

INSERT INTO public.training_courses(course_key,version,title,status,acknowledgement_text)
VALUES ('driver-core','1.0.0','SwiftHaul SA Mandatory Driver Core Training','draft',
'I confirm that I have read and understood this SwiftHaul SA driver training module and will follow the safety, customer, payment, privacy and operational requirements explained in it.');

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'eligibility',1,'Driver eligibility & vehicle readiness','Confirm driver approval, the correct licence, SwiftHaul’s valid-PrDP standard, required documents and pre-trip checks.','Check tyres, brakes, lights, mirrors, seatbelts, licence disc and visible defects. Never use a vehicle with a safety defect. Stop work and report an expired or rejected mandatory document.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'cargo',2,'Cargo, loading & vehicle limits','Verify parcel dimensions, weight, quantity and handling needs; select a suitable vehicle and respect payload, GVM, axle and manufacturer limits.','Secure cargo against movement and keep visibility and exits clear. Towing capacity depends on the exact approved vehicle, towbar and trailer; never assume every Bakkie can tow 3,500 kg.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'between-deliveries',3,'Conduct between deliveries','Drive lawfully while online, keep availability accurate, protect customer data and use the safe offline process for breaks.','Never handle a phone while driving, drive intoxicated, use false GPS, share accounts or misuse customer data. Safely finish or hand over active work before going offline. Availability time is not automatically paid working time.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'customer-conduct',4,'Customer & recipient conduct','Treat customers, recipients, security staff and support teams respectfully and use approved contact channels.','No harassment, threats, discrimination, intimidation, unauthorised entry, private payment solicitation or sharing customer details. Move to safety and report aggressive behaviour.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'payment-pod',5,'Pickup, payment & proof of delivery','Match the waybill, parcel, pickup contact and destination. An accepted booking is not necessarily paid; rely on server-confirmed payment state.','Paystack screenshots are not proof. Cash may be collected only when authorised and eligible; record the confirmed amount and signed receipt before parcel collection. Verify the recipient PIN only after actual handover.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'emergencies',6,'Accidents, breakdowns & emergencies','Protect people first, stop safely, contact emergency services when appropriate and notify SwiftHaul promptly.','Do not put yourself at further risk. Record factual details and witnesses only when safe and lawful. Never conceal or alter records or admit liability on behalf of SwiftHaul.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'privacy',7,'Privacy, honesty & fraud prevention','Use customer information only for the assigned delivery and approved support purposes. Protect PINs, addresses, photographs and credentials.','No fake GPS, false proof, parcel substitution, theft, collusion, manipulated earnings or false cash reconciliation. Report exposed data, lost devices and account compromise promptly.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'operations',8,'Operational rules & consequences','Accept only work you can complete safely, follow dispatch/cancellation/handover rules and reconcile company cash accurately.','Cash collected for SwiftHaul is not personal earnings. Responses may include coaching, retraining, warnings, temporary restrictions, investigation, suspension or termination, subject to evidence, agreement and law.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';

COMMENT ON TABLE public.training_acknowledgements IS 'Immutable, versioned driver declarations that a mandatory module was read and understood.';
COMMENT ON TABLE public.training_module_completions IS 'Server-created completion records based on explicit module acknowledgement; not a statutory qualification.';
