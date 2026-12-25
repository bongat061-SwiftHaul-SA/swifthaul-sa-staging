-- Secure, versioned Driver Learning Centre records and assessment bank.
-- Draft-only course: this migration does not publish training or change driver eligibility.
CREATE TABLE public.training_courses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_key text NOT NULL, version text NOT NULL,
 title text NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pilot','active','retired')),
 pass_mark integer NOT NULL DEFAULT 80 CHECK(pass_mark BETWEEN 1 AND 100), attempt_limit integer NOT NULL DEFAULT 5 CHECK(attempt_limit BETWEEN 1 AND 20),
 attempt_window_minutes integer NOT NULL DEFAULT 30 CHECK(attempt_window_minutes BETWEEN 5 AND 120),
 acknowledgement_text text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz,
 UNIQUE(course_key,version)
);
CREATE TABLE public.training_modules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_key text NOT NULL, sort_order integer NOT NULL CHECK(sort_order BETWEEN 1 AND 100), title text NOT NULL,
 summary text NOT NULL, lesson_text text NOT NULL, mandatory boolean NOT NULL DEFAULT true, active boolean NOT NULL DEFAULT true,
 UNIQUE(course_id,module_key), UNIQUE(course_id,sort_order)
);
CREATE TABLE public.training_questions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 prompt text NOT NULL, options jsonb NOT NULL CHECK(jsonb_typeof(options)='object' AND options ?& ARRAY['A','B','C','D']),
 correct_option text NOT NULL CHECK(correct_option IN ('A','B','C','D')), critical boolean NOT NULL DEFAULT false,
 explanation text NOT NULL DEFAULT '', enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_questions_module_enabled_idx ON public.training_questions(module_id,enabled);
CREATE TABLE public.training_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 course_version text NOT NULL, module_content_sha256 text NOT NULL, assessment_sha256 text NOT NULL,
 attempt_number integer NOT NULL CHECK(attempt_number > 0), status text NOT NULL DEFAULT 'started' CHECK(status IN ('started','submitting','passed','failed','expired')),
 score integer CHECK(score BETWEEN 0 AND 100), pass_mark integer NOT NULL CHECK(pass_mark BETWEEN 1 AND 100),
 critical_misses integer NOT NULL DEFAULT 0 CHECK(critical_misses >= 0), started_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, submitted_at timestamptz, UNIQUE(driver_user_id,module_id,attempt_number)
);
CREATE INDEX training_attempts_driver_module_started_idx ON public.training_attempts(driver_user_id,module_id,started_at DESC);
CREATE UNIQUE INDEX training_attempts_one_open_per_module_uidx ON public.training_attempts(driver_user_id,module_id) WHERE status IN ('started','submitting');
CREATE TABLE public.training_attempt_questions (
 attempt_id uuid NOT NULL REFERENCES public.training_attempts(id) ON DELETE RESTRICT,
 question_id uuid NOT NULL REFERENCES public.training_questions(id) ON DELETE RESTRICT,
 display_order integer NOT NULL CHECK(display_order BETWEEN 1 AND 50), selected_option text CHECK(selected_option IN ('A','B','C','D')),
 is_correct boolean, PRIMARY KEY(attempt_id,question_id), UNIQUE(attempt_id,display_order)
);
CREATE TABLE public.training_acknowledgements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 attempt_id uuid NOT NULL REFERENCES public.training_attempts(id) ON DELETE RESTRICT,
 course_version text NOT NULL, module_content_sha256 text NOT NULL, acknowledgement_sha256 text NOT NULL,
 acknowledged_at timestamptz NOT NULL DEFAULT now(), UNIQUE(driver_user_id,module_id,course_version)
);
CREATE TABLE public.training_module_completions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 course_id uuid NOT NULL REFERENCES public.training_courses(id) ON DELETE RESTRICT,
 module_id uuid NOT NULL REFERENCES public.training_modules(id) ON DELETE RESTRICT,
 attempt_id uuid NOT NULL REFERENCES public.training_attempts(id) ON DELETE RESTRICT,
 acknowledgement_id uuid NOT NULL REFERENCES public.training_acknowledgements(id) ON DELETE RESTRICT,
 course_version text NOT NULL, module_content_sha256 text NOT NULL, completed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(driver_user_id,module_id,course_version)
);
CREATE TABLE public.training_audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 driver_user_id uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT, event_type text NOT NULL,
 course_key text, course_version text, module_key text, attempt_id uuid REFERENCES public.training_attempts(id) ON DELETE RESTRICT,
 details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_audit_driver_created_idx ON public.training_audit_events(driver_user_id,created_at DESC);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['training_courses','training_modules','training_questions','training_attempts','training_attempt_questions','training_acknowledgements','training_module_completions','training_audit_events'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated',t);
  EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role',t);
 END LOOP;
END $$;
INSERT INTO public.training_courses(course_key,version,title,status,pass_mark,attempt_limit,attempt_window_minutes,acknowledgement_text)
VALUES ('driver-core','1.0.0','SwiftHaul SA Mandatory Driver Core Training','draft',80,5,30,'I confirm that I have read and understood this SwiftHaul SA driver training module and will follow the safety, customer, payment, privacy and operational requirements explained in it.');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'eligibility',1,'Driver eligibility & vehicle readiness','Confirm driver approval, the correct licence, SwiftHaul’s valid-PrDP standard, required documents and pre-trip checks.','Check tyres, brakes, lights, mirrors, seatbelts, licence disc and visible defects. Never use a vehicle with a safety defect. Stop work and report an expired or rejected mandatory document.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Your tyre has a visible bulge while you are marked available. What is the safe action?','{"A":"Continue slowly","B":"Stop accepting work, go unavailable and report the defect","C":"Hide the defect until the shift ends","D":"Ask a customer to decide"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='eligibility' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Your licence is valid but the PrDP required by SwiftHaul policy has expired. Can you accept a delivery?','{"A":"Yes, if the trip is short","B":"Yes, if the customer agrees","C":"No, remain offline until it is valid and approved","D":"Only cash jobs"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='eligibility' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which check should be completed before a trip?','{"A":"Tyres, brakes, lights, mirrors and visible defects","B":"Only fuel level","C":"Only vehicle colour","D":"Only the parcel label"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='eligibility' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A required vehicle document is rejected in the app. What should you do?','{"A":"Upload a false replacement","B":"Continue until someone notices","C":"Use another driver''s account","D":"Follow the correction process and do not take restricted work"}'::jsonb,'D',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='eligibility' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Who decides whether a vehicle defect is safe to ignore?','{"A":"The customer","B":"The driver must not ignore safety defects; report and resolve them","C":"The recipient","D":"The nearest shop"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='eligibility' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'cargo',2,'Cargo, loading & vehicle limits','Verify parcel dimensions, weight, quantity and handling needs; select a suitable vehicle and respect payload, GVM, axle and manufacturer limits.','Secure cargo against movement and keep visibility and exits clear. Towing capacity depends on the exact approved vehicle, towbar and trailer; never assume every Bakkie can tow 3,500 kg.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A customer adds heavy items that exceed the safe load. What should you do?','{"A":"Stack them higher","B":"Pause collection and request a suitable revised booking or vehicle","C":"Carry them in the passenger seat","D":"Ignore the declared weight"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='cargo' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Does an advert saying “up to 3,500 kg towing” prove your combination may tow that amount?','{"A":"Yes, for every Bakkie","B":"Only on highways","C":"No; verify the exact vehicle, towbar, trailer and legal limits","D":"Yes, if the customer signs"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='cargo' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'How should cargo be secured?','{"A":"So it cannot shift, obstruct visibility or block exits","B":"Only with loose string","C":"Leave heavy items unsecured","D":"Place it over the driver''s controls"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='cargo' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'What should happen if parcel dimensions or weight differ materially from the booking?','{"A":"Proceed without recording it","B":"Ask the recipient to carry it","C":"Change the app price yourself","D":"Pause and use the approved support/rebooking process"}'::jsonb,'D',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='cargo' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which vehicle limit must be respected?','{"A":"Only the tyre brand","B":"Payload, GVM, axle and manufacturer limits","C":"Only the advertised boot volume","D":"Only the driver''s preference"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='cargo' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'between-deliveries',3,'Conduct between deliveries','Drive lawfully while online, keep availability accurate, protect customer data and use the safe offline process for breaks.','Never handle a phone while driving, drive intoxicated, use false GPS, share accounts or misuse customer data. Safely finish or hand over active work before going offline. Availability time is not automatically paid working time.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'You receive a dispatch message while driving. What should you do?','{"A":"Read it at the next red light","B":"Hold the phone low","C":"Do not handle the phone; stop safely before responding","D":"Ask a passenger to log into your account"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='between-deliveries' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'You need a meal break and have no active delivery. What is appropriate?','{"A":"Safely go offline and take the break","B":"Remain online indefinitely","C":"Drive while eating and typing","D":"Accept work and ignore it"}'::jsonb,'A',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='between-deliveries' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which conduct is prohibited?','{"A":"Keeping availability accurate","B":"Reporting a location problem","C":"Using approved contact channels","D":"Using fake GPS or sharing your account"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='between-deliveries' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Does time shown as online automatically prove paid working hours?','{"A":"Yes, always","B":"No; platform availability time is not automatically paid working time","C":"Only for cash trips","D":"Only on weekends"}'::jsonb,'B',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='between-deliveries' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'You have an active parcel and need to stop for a personal matter. What should you do?','{"A":"Abandon the parcel","B":"Turn off your phone","C":"Use the approved safe handover/support process","D":"Mark it delivered"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='between-deliveries' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'customer-conduct',4,'Customer & recipient conduct','Treat customers, recipients, security staff and support teams respectfully and use approved contact channels.','No harassment, threats, discrimination, intimidation, unauthorised entry, private payment solicitation or sharing customer details. Move to safety and report aggressive behaviour.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A customer threatens you and demands entry to a private building. What should you do?','{"A":"Trespass to avoid a complaint","B":"Stay safe, do not escalate or trespass, and contact dispatch","C":"Threaten the customer back","D":"Leave the parcel unattended"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='customer-conduct' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A customer asks for your personal banking details to pay you directly. What should you do?','{"A":"Decline and use approved in-app payment; report pressure","B":"Accept and keep it secret","C":"Ask for more money","D":"Share another driver''s details"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='customer-conduct' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'How should customer and recipient details be handled?','{"A":"Post them in a driver group","B":"Save them for marketing","C":"Share them with friends","D":"Use only for the assigned delivery and authorised support"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='customer-conduct' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A recipient becomes aggressive. What is the priority?','{"A":"Argue until they calm down","B":"Continue regardless of risk","C":"Move to safety and report the behaviour","D":"Record them secretly in all circumstances"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='customer-conduct' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which behaviour is acceptable?','{"A":"Harassment if the customer is rude","B":"Respectful communication through approved channels","C":"Demanding a private tip","D":"Entering premises without permission"}'::jsonb,'B',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='customer-conduct' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'payment-pod',5,'Pickup, payment & proof of delivery','Match the waybill, parcel, pickup contact and destination. An accepted booking is not necessarily paid; rely on server-confirmed payment state.','Paystack screenshots are not proof. Cash may be collected only when authorised and eligible; record the confirmed amount and signed receipt before parcel collection. Verify the recipient PIN only after actual handover.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'The customer shows a payment screenshot but the booking still says unpaid. May you collect the parcel?','{"A":"Yes, screenshots are enough","B":"Only if the customer promises","C":"No; wait for server-confirmed payment or contact support","D":"Mark it paid yourself"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='payment-pod' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'When may you verify the delivery PIN?','{"A":"Before arriving","B":"Only after handover to the authorised recipient","C":"When dispatch asks by phone","D":"Before opening the parcel"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='payment-pod' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'When is cash collection permitted?','{"A":"For every booking","B":"Whenever the customer offers","C":"Only if the driver prefers cash","D":"Only when authorised and eligible, with the required signed receipt before collection"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='payment-pod' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A booking is accepted by the driver. Does that mean it is paid?','{"A":"No; acceptance and payment are separate states","B":"Yes, always","C":"Only for cash","D":"Only for returning customers"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='payment-pod' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'What should you do if the waybill and parcel details do not match?','{"A":"Deliver anyway","B":"Change the waybill","C":"Pause and resolve the mismatch through approved support","D":"Ask the recipient to ignore it"}'::jsonb,'C',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='payment-pod' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'emergencies',6,'Accidents, breakdowns & emergencies','Protect people first, stop safely, contact emergency services when appropriate and notify SwiftHaul promptly.','Do not put yourself at further risk. Record factual details and witnesses only when safe and lawful. Never conceal or alter records or admit liability on behalf of SwiftHaul.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'After a serious collision, what is the first priority?','{"A":"Protect people, stop safely and obtain emergency help as appropriate","B":"Protect the delivery rating","C":"Finish the route first","D":"Move injured people without assessing danger"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='emergencies' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Your vehicle breaks down in an unsafe location. What should you do?','{"A":"Stay in the traffic lane","B":"Prioritise a safe position and contact appropriate assistance","C":"Leave the parcel in the road","D":"Continue driving if the engine starts"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='emergencies' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Should you conceal a collision to avoid a penalty?','{"A":"Only if no parcel is damaged","B":"Yes, if it is late","C":"Only if the customer agrees","D":"No; report promptly and preserve truthful records"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='emergencies' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'When should you record witness details or photos?','{"A":"Only when safe and lawful","B":"While driving","C":"Instead of calling emergency services","D":"Even if it puts you in danger"}'::jsonb,'A',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='emergencies' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'May you admit liability on behalf of SwiftHaul at an incident scene?','{"A":"Yes, to end the discussion","B":"Only if the other party insists","C":"No; provide factual information and notify SwiftHaul","D":"Only for minor damage"}'::jsonb,'C',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='emergencies' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'privacy',7,'Privacy, honesty & fraud prevention','Use customer information only for the assigned delivery and approved support purposes. Protect PINs, addresses, photographs and credentials.','No fake GPS, false proof, parcel substitution, theft, collusion, manipulated earnings or false cash reconciliation. Report exposed data, lost devices and account compromise promptly.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'May you save a customer''s address in your personal contacts for future marketing?','{"A":"Yes, if the delivery was successful","B":"No; use personal information only for authorised purposes","C":"Only for nearby customers","D":"Only for a month"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='privacy' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A message asks you to send a customer''s delivery PIN before arrival. What should you do?','{"A":"Send it to avoid delay","B":"Post it in the group","C":"Do not disclose or request it early; report suspicious requests","D":"Put it on the parcel"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='privacy' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which is prohibited?','{"A":"Protecting account credentials","B":"Reporting a lost device","C":"Using approved delivery evidence","D":"Fake GPS or falsified proof of delivery"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='privacy' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'What should you do if customer data is exposed or your device is lost?','{"A":"Report it promptly through the approved support/security process","B":"Ignore it","C":"Delete all evidence","D":"Use another driver''s login"}'::jsonb,'A',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='privacy' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'May you substitute a parcel without authorisation?','{"A":"If the boxes look similar","B":"If the customer is not home","C":"No; parcel substitution is prohibited","D":"Only for low-value goods"}'::jsonb,'C',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='privacy' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_modules(course_id,module_key,sort_order,title,summary,lesson_text,mandatory)
SELECT id,'operations',8,'Operational rules & consequences','Accept only work you can complete safely, follow dispatch/cancellation/handover rules and reconcile company cash accurately.','Cash collected for SwiftHaul is not personal earnings. Responses may include coaching, retraining, warnings, temporary restrictions, investigation, suspension or termination, subject to evidence, agreement and law.',true FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0';
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Cash collected from a customer for SwiftHaul is:','{"A":"Automatically the driver''s earnings","B":"Company money that must be reconciled under the approved process","C":"A personal tip","D":"Not recorded"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='operations' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'A temporary safety restriction is imposed after a credible report. Does it mean you have been found guilty and dismissed?','{"A":"Yes, automatically","B":"Only if the app says so","C":"It permanently removes appeal rights","D":"No; it is an interim protective measure requiring review"}'::jsonb,'D',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='operations' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'What should you do if you cannot safely complete an accepted delivery?','{"A":"Use the approved cancellation or handover process and notify support","B":"Mark it delivered","C":"Abandon it without notice","D":"Ask the customer to cancel payment privately"}'::jsonb,'A',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='operations' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Which response may be used for a minor first-time procedural mistake?','{"A":"Automatic permanent dismissal","B":"Publicly naming the driver","C":"Coaching and documented guidance","D":"Withholding all earnings"}'::jsonb,'C',false,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='operations' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');
INSERT INTO public.training_questions(module_id,prompt,options,correct_option,critical,explanation)
SELECT id,'Can a serious allegation automatically determine the final outcome without considering evidence?','{"A":"Yes, always","B":"No; evidence, response, proportionality, agreement and applicable law matter","C":"Only for contractors","D":"Only after a customer complaint"}'::jsonb,'B',true,'Review the module rule and follow the safe, approved SwiftHaul procedure.' FROM public.training_modules WHERE module_key='operations' AND course_id=(SELECT id FROM public.training_courses WHERE course_key='driver-core' AND version='1.0.0');

COMMENT ON TABLE public.training_questions IS 'Private assessment bank; answer keys must never be exposed to browser clients.';
COMMENT ON TABLE public.training_module_completions IS 'Server-created only after a passed assessment and versioned acknowledgement.';
COMMENT ON TABLE public.training_audit_events IS 'Append-only from application workflows; never expose mutation privileges to browser clients.';

CREATE FUNCTION public.reject_training_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'training_record_is_immutable';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_training_record_mutation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER training_acknowledgements_immutable
BEFORE UPDATE OR DELETE ON public.training_acknowledgements
FOR EACH ROW EXECUTE FUNCTION public.reject_training_record_mutation();
CREATE TRIGGER training_module_completions_immutable
BEFORE UPDATE OR DELETE ON public.training_module_completions
FOR EACH ROW EXECUTE FUNCTION public.reject_training_record_mutation();
CREATE TRIGGER training_audit_events_immutable
BEFORE UPDATE OR DELETE ON public.training_audit_events
FOR EACH ROW EXECUTE FUNCTION public.reject_training_record_mutation();
