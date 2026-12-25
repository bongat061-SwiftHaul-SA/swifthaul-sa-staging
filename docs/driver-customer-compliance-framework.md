# SwiftHaul SA Driver & Customer Compliance Framework

**Status:** Implementation specification — draft for legal review  
**Jurisdiction:** Republic of South Africa  
**Scope:** Driver app, Customer app, Company Admin and supporting Supabase services  
**Release rule:** This document does not authorise production deployment, APK release, or changes to existing payment/dispatch behaviour.

> This is an operational product specification, not a legal opinion or final contract. South African legal counsel must review the final wording, driver classification, insurance, transport permissions, consumer terms and disciplinary procedures before publication.

## 1. Objectives and design principles

1. Reduce foreseeable road, cargo, customer, driver, privacy and payment risks.
2. Make obligations visible before the relevant action, not hidden in a long terms document.
3. Record which policy version each user accepted, when, and how.
4. Enforce safety-critical eligibility on trusted server-side services, never only by hiding a frontend button.
5. Preserve evidence with access controls, audit history and retention limits.
6. Apply proportionate, consistent and procedurally fair enforcement.
7. Do not purport to exclude liability or waive statutory rights that cannot lawfully be excluded.
8. Keep the existing desktop interfaces, payment rules, tariffs, dispatch logic and unrelated features unchanged unless a separately approved implementation requires a specific integration.

## 2. South African legal and compliance review map

The implementation and legal review should consider, at minimum:

- National Road Traffic Act 93 of 1996 and applicable National Road Traffic Regulations: driver licensing, vehicle roadworthiness, safe loading, vehicle/operator responsibilities and road conduct.
- Professional Driving Permit requirements: statutory requirements depend on vehicle category, GVM and activity. SwiftHaul may set a stricter company eligibility standard requiring a valid PrDP for every delivery driver, but must label it as company policy rather than claim that the statute requires one for every vehicle.
- Consumer Protection Act 68 of 2008: fair, plain-language and conspicuous consumer terms; reasonable service quality; remedies; prohibited unfair terms; and special notice requirements for risk-limiting or indemnity provisions.
- Labour Relations Act 66 of 1995 and the current Code of Good Practice: Dismissal: where the relationship is employment, misconduct processes must be fair in substance and procedure. Platform labels alone do not determine employment status.
- Basic Conditions of Employment Act and applicable sectoral requirements where relevant to employee hours, rest and remuneration.
- Occupational Health and Safety Act 85 of 1993 where the driver is an employee and/or duties otherwise apply.
- Protection of Personal Information Act 4 of 2013 (POPIA): lawful processing, transparency, security safeguards, data-subject rights, operator controls, breach response and retention.
- Applicable transport permits, goods-in-transit/public liability/motor insurance and municipal or provincial requirements for the actual vehicle/service model.

**Legal sign-off required:** confirm the exact operator/permit obligations for each service and vehicle class, the business's role as carrier/intermediary/platform, driver worker classification, insurance coverage, customer remedies and any liability/indemnity language. Do not publish blanket “SwiftHaul has no liability” clauses.

## 3. Driver app — Learning Centre

### 3.1 Navigation and access

Add **Learning Centre** to the Driver app More/menu navigation. It must work in the Android app and mobile web while retaining the existing desktop navigation and visual hierarchy.

Each course item should show:
- Lesson title and short description.
- Estimated duration.
- Visual progress state: Not started, In progress, Completed.
- Required/optional designation.
- Last completion date and policy/course version.
- Accessibility-friendly text alternative for every 3D-style visual.

Use consistent polished SwiftHaul visual assets; illustrations support learning but must not replace written instructions.

### 3.2 Mandatory course modules

1. **Driver eligibility and vehicle readiness:** licence appropriate to vehicle, SwiftHaul mandatory PrDP standard, verified documents, vehicle fitness, defects, tyres, brakes, lights, licence disc and insurance requirements.
2. **Cargo, loading and vehicle limits:** correct vehicle selection, declared dimensions/weight, safe loading and securing, payload/GVM limits, prohibited goods and towing limits based on the actual approved vehicle configuration.
3. **Conduct between deliveries:** lawful and safe driving while online, phone not handled while driving, no intoxication, no unauthorised passengers, no misuse of company identity, no false availability/location, and safe break/offline process.
4. **Customer and recipient conduct:** respectful treatment, no harassment, threats, discrimination, intimidation, unauthorised entry or private payment solicitation; use approved contact channels.
5. **Pickup, payment and proof of delivery:** parcel/recipient verification, server-confirmed payment status, authorised cash procedure and signed receipt where required, recipient PIN and truthful proof of delivery.
6. **Accidents, breakdowns, theft and emergencies:** protect life first, stop safely, contact emergency services where appropriate, notify SwiftHaul promptly, preserve evidence and never conceal incidents.
7. **Privacy, honesty and fraud prevention:** protect addresses, phone numbers, PINs, photographs and identity documents; prohibit account sharing, fake GPS, falsified proof, theft, parcel substitution, collusion and earnings manipulation.
8. **Operational rules and consequences:** acceptance/decline/cancellation, active-job handover, cash reconciliation, complaint reporting, investigations, restrictions, suspension and termination.

### 3.3 Conduct between deliveries — required lesson text

When online and available for SwiftHaul work, a driver must continue to operate lawfully and safely, keep the vehicle fit for use, maintain accurate availability and required location permissions, and remain reasonably contactable. A driver must not undertake unsafe or unlawful activities, misuse SwiftHaul branding, misuse customer information, or claim private journeys or expenses as SwiftHaul work. A driver must not handle a phone while driving. A driver may go offline for a break or personal matter, subject to safely completing or handing over any active delivery through the approved process.

Do not design the app to discourage lawful rest breaks or require a driver to remain online indefinitely.

### 3.4 Completion and acknowledgement

- Store course completion against the authenticated driver account, not local storage alone.
- Record course ID, immutable version, lesson version, user ID, completion timestamp, acknowledgement text/version and lesson-content hash.
- Require each stage's acknowledgement checkbox after the lesson content is presented.
- Do not require graded knowledge checks for routine completion of the eight core modules. Keep short scenarios as lesson examples, not scored tests.
- Re-open and require acknowledgement when a materially revised policy/course version takes effect.
- Make completed records visible to the driver and authorised compliance administrators.
- Do not collect unnecessary biometric or identity data as proof of course completion.

## 4. Driver readiness and online eligibility

### 4.1 Readiness states

Display on Driver Home:
- Application status: Draft, Submitted, Under review, Action required, Approved, Rejected.
- Document status: Missing, Uploaded, Awaiting review, Approved, Rejected, Expired.
- Course status: Outstanding, In progress, Completed.
- Eligibility status: Not ready, Pending verification, Ready, Temporarily restricted.

PrDP must remain a mandatory SwiftHaul company eligibility requirement for all delivery drivers. The legal text must distinguish this company standard from statutory PrDP thresholds.

### 4.2 Server-side gate

Before enabling online availability and before dispatch assignment, trusted backend logic must verify:
- authenticated driver identity and approved application/verification status;
- current mandatory documents and expiry dates;
- SwiftHaul's valid PrDP policy;
- any required background/safety clearance;
- current required course and policy acknowledgements;
- no active safety restriction or unresolved condition that legally/operationally prevents dispatch.

Frontend state is display-only. Backend dispatch and availability functions must reject ineligible drivers with a clear, non-sensitive reason code. Re-check eligibility on every online transition and before assigning an offer. Avoid changing existing eligibility rules until migrations, edge functions and test fixtures are reviewed together.

## 5. Driver Home — mobile readiness and work dashboard

Mobile-first layout order:
1. Application and approval status card.
2. “What you still need to do” checklist with direct links to documents/course.
3. Map and clear Online/Offline action.
4. Work session card showing server-confirmed Online since timestamp and elapsed time.
5. Today's verified earnings summary and link to earnings/payout history.
6. Active delivery card, when applicable.

Rules:
- Work-session start/end timestamps must be recorded by the server; client clock is not authoritative.
- Going offline closes the current session. Reconnect/recovery must not create overlapping sessions.
- Show session duration as platform availability time, not automatically as paid working time or proof of employment hours.
- Earnings must derive from verified completed deliveries and authoritative ledger/payout records. Do not show accepted-offer estimates as earned money.
- Separate driver earnings from cash collected on behalf of SwiftHaul and amounts due for reconciliation.
- Location sharing must have a clear purpose notice and appropriate permission/consent. Do not expose a driver's live location to customers outside the active delivery context and approved policy.

## 6. Customer app — Code of Conduct and booking rules

### 6.1 Where to display

- Account → Safety, Rules & Customer Code of Conduct: full readable policy.
- Booking review before confirmation: concise summary of parcel legality, accurate description/weight/dimensions, packaging and vehicle suitability.
- Before payment: price, payment, cancellation, additional-charge and refund terms.
- Active delivery: respectful contact, safe access and no unauthorised changes reminder.
- Delivery PIN screen: explain that the PIN confirms receipt and must only be shared after the parcel has actually been received.
- Post-delivery: Report a problem flow for late, missing, damaged or incorrect delivery and driver conduct.

### 6.2 Customer rules

Customers must:
- provide accurate pickup/delivery addresses, contact details, parcel contents description, dimensions, weight, quantity and handling requirements;
- not request transport of illegal, stolen, dangerous or prohibited goods or conceal parcel contents;
- package goods safely and make them accessible for collection;
- select a suitable vehicle and not misrepresent weight, size, quantity or towing requirements;
- treat drivers and support staff respectfully; no threats, harassment, discrimination, intimidation or violence;
- use displayed approved payment methods and not pressure drivers into off-platform payments;
- ensure an authorised recipient is available and provide the delivery PIN only after receipt;
- not direct drivers to trespass, enter unsafe premises or ignore safety/security procedures;
- use in-app changes/cancellations and accept disclosed additional charges through approved flows;
- submit truthful complaints and supporting evidence.

Terms must preserve non-excludable CPA rights and must not impose unlawful blanket exclusions, automatic forfeitures or unfair cancellation penalties.

### 6.3 Prohibited/restricted goods policy

Create a legal-reviewed, clearly visible prohibited/restricted goods schedule. It should include unlawful goods and items that cannot safely or lawfully be transported under the selected service, vehicle, insurance or permit conditions. Do not rely on a vague “anything at our discretion” rule alone. Provide a report/escalation path when a driver reasonably suspects prohibited contents. Drivers must not be instructed to open sealed parcels unlawfully or put themselves at risk.

## 7. Company Admin — Incident & Evidence Register

Create a permission-controlled case register with:
- case reference and category;
- booking, customer and driver references;
- incident date/time and server event references;
- reporter and report channel;
- description and severity;
- evidence attachments and cryptographic/checksum metadata where practical;
- linked payment, cash receipt, dispatch, location and delivery events where relevant;
- policy/course version accepted by each party;
- assigned investigator and access history;
- driver/customer response and supporting evidence;
- interim safety action and reason;
- findings, decision, reasons, corrective action and appeal/review status;
- retention/legal-hold status and closure date.

Audit log must be append-only from the application perspective. Admins must not silently overwrite original evidence or erase an investigation trail. Corrections should be new, attributed events.

### 7.1 Incident categories

- Road accident / injury / unsafe driving.
- Cargo loss, damage, tampering or prohibited goods.
- Theft, fraud, cash/payment dispute.
- Harassment, threats, discrimination or assault.
- Privacy/security incident.
- False GPS, false proof of delivery or account sharing.
- Customer complaint / driver complaint.
- Vehicle defect / overload / unsafe loading.
- Service delay, cancellation or handover failure.

### 7.2 Evidence and privacy

- Use server timestamps for material events.
- Restrict access by role and case assignment.
- Encrypt data in transit and at rest where supported.
- Keep originals and record access/download events.
- Use a documented retention schedule by data category and legal obligation.
- Suspend routine deletion only for a documented legal hold or active dispute, then review and release the hold.
- Do not retain continuous location history or identity documents indefinitely “just in case”.
- Provide a POPIA privacy notice describing purpose, lawful basis, recipients, retention, data-subject rights and complaint contact.
- Maintain an incident-response path for suspected security compromises and Information Regulator/data-subject notifications where required.

## 8. Driver enforcement and fair process

### 8.1 Response levels

- **Coaching:** first-time low-risk procedural mistake; retraining and documented guidance.
- **Formal warning:** repeated or more material non-compliance; written allegation, response and outcome.
- **Temporary operational restriction:** credible immediate safety, fraud or evidence-tampering risk; limit new dispatch access while the risk is assessed, record reasons and review promptly.
- **Serious misconduct process:** investigate, disclose allegations with sufficient detail, allow a meaningful response, consider evidence and mitigating/aggravating factors, record a reasoned outcome and provide an appropriate review/appeal route.
- **Termination/deactivation:** only where supported by the applicable employment or contractor relationship, agreement, evidence and lawful fair process.

Examples of potentially serious conduct include theft, assault, deliberate fraud, intoxicated driving, falsified proof of delivery, deliberate privacy abuse, unauthorised cash collection, dangerous overloading and repeated serious safety breaches. The category alone must not automatically predetermine the outcome; facts, risk, evidence, proportionality and applicable law matter.

### 8.2 Employee vs independent contractor

Do not assume a driver is an independent contractor because the app or agreement uses that label. Have South African labour counsel assess the real relationship. If the driver is an employee, follow applicable labour law and the current Code of Good Practice: Dismissal. If a genuine independent contractor, use contractual platform-access restrictions/termination provisions with clear notice, reasons and a fair dispute process consistent with the agreement and law.

An immediate temporary safety restriction is not the same as a final dismissal finding. Provide notice of the restriction, a reason that does not compromise an investigation, an opportunity to respond, timely review and a recorded decision.

## 9. Acknowledgement and policy versioning

For every driver/customer acceptance store:
- authenticated user ID;
- policy document key and version;
- exact rendered text hash or immutable published document reference;
- accepted timestamp from server;
- locale/language;
- app/platform version;
- acceptance method and any required scroll/notice evidence;
- withdrawal/re-acceptance history where relevant.

Do not use pre-ticked boxes. Make important terms prominent and understandable. For clauses limiting risk, liability or requiring indemnities, obtain specific legal review and ensure legally required notice and consent requirements are met. A generic “I agree to everything” checkbox is not a substitute.

Suggested driver acknowledgement:
- I have read and understood the SwiftHaul SA Driver Code of Conduct.
- I will obey applicable road traffic and safety laws.
- I understand SwiftHaul's vehicle, cargo, payment and proof-of-delivery procedures.
- I will protect customer information and report incidents honestly.
- I understand that breaches may lead to coaching, restrictions, suspension or termination, subject to the applicable agreement and lawful process.

Suggested customer acknowledgement:
- I have provided accurate parcel and delivery information.
- I will not request transport of unlawful or prohibited goods.
- I will treat drivers and SwiftHaul staff respectfully.
- I will follow the displayed payment, delivery and complaint procedures.
- I understand that the booking is subject to the Customer Terms and applicable consumer rights.

## 10. Suggested data model (subject to schema review)

Proposed tables/entities, names illustrative until existing schema is inspected:
- `policy_documents`: document_key, version, title, body/reference, status, effective_at, published_by.
- `policy_acceptances`: user_id, document_key, version, accepted_at, text_hash, platform_version.
- `training_courses`: course_key, version, title, required, pass_mark, status.
- `training_lessons`: course_id, lesson_key, version, sequence, content/reference, criticality.
- `training_acknowledgements`: driver_user_id, course_id/version, module_id, lesson-content hash, acknowledgement-text hash and server timestamp.
- `training_module_completions`: immutable server-created completion record linked to the acknowledgement.
- `training_acknowledgements`: user_id, lesson_id/version, acknowledgement_text_hash, accepted_at.
- `driver_work_sessions`: driver_id, started_at, ended_at, start_source, end_source, status; no overlapping active sessions.
- `compliance_cases`: case_ref, category, severity, status, booking_id, driver_id, customer_id, opened_at, assigned_to, outcome.
- `compliance_evidence`: case_id, storage_key, evidence_type, created_at, checksum, uploaded_by, access_classification.
- `compliance_case_events`: case_id, actor_id, event_type, event_at, payload, immutable sequence.
- `compliance_actions`: case_id, action_type, reason, effective_at, review_at, decided_by, status.

Before adding migrations, inspect current tables, RLS, Edge Functions and existing audit/notification structures. Reuse existing compatible systems instead of duplicating them.

## 11. Security and acceptance criteria

- RLS prevents drivers/customers from reading another user's training, acceptance or case records.
- Only authorised compliance/admin roles can read sensitive case evidence.
- Admin actions are audited; no hard-delete path for evidence or case events through ordinary UI.
- Backend availability and dispatch checks enforce readiness.
- Stale/expired course or document state blocks online eligibility with an actionable reason.
- A driver can view their own training, status, warnings and case outcome as appropriate.
- Customer terms are displayed at the correct booking steps and acceptance is versioned.
- Customer complaint/report flow creates a case reference and confirmation.
- Evidence uploads validate type/size, malware-scan where available, and use private storage.
- No public bucket or guessable evidence URLs.
- Retention and legal hold are implemented before production collection of new sensitive evidence.
- Mobile layout is compact; desktop UI remains intact.
- Existing payment, tariff, cash receipt, payout and dispatch behaviour remains unchanged except for an explicitly tested eligibility gate.
- No production deploy or APK release without explicit approval.

## 12. Implementation phases

1. **Discovery:** inspect current Driver navigation, onboarding, eligibility Edge Functions, Supabase schema/RLS, Customer booking/terms flow, Admin roles and evidence storage.
2. **Policy foundation:** create versioned draft policy content and acceptance records; obtain legal review before publishing.
3. **Learning Centre:** build lesson UI, progress and read-and-understood acknowledgements.
4. **Readiness enforcement:** add backend gate only after schema and current eligibility logic are verified.
5. **Driver Home:** connect application status, document/course checklist, map, availability session and verified earnings.
6. **Customer Code of Conduct:** add booking-stage summaries and versioned acceptance; connect report options.
7. **Admin case register:** case workflow, evidence controls, audit history, notifications and review process.
8. **Validation:** test RLS as driver/customer/admin, edge-function rejection paths, policy version upgrades, session recovery, dispute evidence and Android WebView.
9. **Legal approval and release:** attorney review, business sign-off, staging acceptance, then separately approved deployment/APK release.

## 13. Explicit non-goals for this milestone

- No blanket waiver of SwiftHaul's statutory duties or consumer obligations.
- No automatic final dismissal based only on an app checkbox or allegation.
- No assumption that every driver is legally an independent contractor.
- No changes to fares, commissions, cash thresholds, Paystack, payouts or existing booking economics.
- No unrelated redesign or removal of existing desktop interfaces.
- No merge into the existing Customer payment/Bakkie pull request.


## 14. Downloadable PDF guides, brochures and email delivery

### 14.1 Driver Learning Centre — downloadable training handbook

Provide a **Download Driver Training Handbook (PDF)** action at the top of Learning Centre and a **Download lesson** action within each module.

Recommended handbook structure:
- Cover: SwiftHaul//SA Driver Learning Centre, handbook version, effective date and “Training reference — complete the lessons in the app”.
- Quick-start page: driver readiness checklist and how to get help.
- Eight short chapters matching the mandatory course modules in section 3.2.
- Each chapter: learning objective, illustrated 3D-style visual, key rules, practical scenario, “before you go online” checklist and a short knowledge recap.
- Final page: driver acknowledgement summary, support/reporting contact route, policy version and legal notice.

The PDF is a companion reference, not a substitute for completing interactive lessons and recorded read-and-understood acknowledgements in the authenticated app. Do not let downloading or emailing a PDF mark a course complete.

### 14.2 Driver completion record / certificate

After all mandatory modules have been read and acknowledged, show **Download Training Completion Record (PDF)**. It should contain the driver's display name, course title/version, completion date, module completion summary and a unique verification reference. Avoid including ID numbers, licence numbers, home address, bank details or other unnecessary personal information. Make clear that this is a SwiftHaul internal training record, not a statutory licence, accreditation or external qualification.

A driver may also request an email copy from their account. Send only to the verified email address associated with that authenticated account, after an explicit user action. Do not send sensitive documents to an address typed into an unverified field.

### 14.3 Customer Code of Conduct — concise brochure

Provide **View Customer Code of Conduct** and **Download Customer Guide (PDF)** in Customer app Account → Help & Safety / Code of Conduct.

Recommended two-page brochure:
- Page 1: “Before you book” — accurate parcel details, prohibited/restricted goods, packaging, safe vehicle selection and pickup access.
- Page 2: “During and after delivery” — respectful conduct, approved payments, recipient PIN safety, changes/cancellations, reporting damage/loss/delay and customer support.
- Footer: Customer Terms link, privacy notice link, document version/effective date and support contact route.

Use a short, readable summary and link to the full Customer Terms. Do not try to reproduce all contractual terms in a marketing-style brochure or imply that the brochure replaces statutory consumer rights.

### 14.4 Where to surface brochures and downloads

**Driver app**
- Learning Centre landing page: prominent handbook PDF download.
- Each lesson: lesson-specific PDF/reference download.
- Course completion screen: completion record PDF.
- Driver Account → Documents & Training: previously generated completion records and handbook versions.
- Optional email action: “Email me this handbook” or “Email completion record”, with confirmation and a send log.

**Customer app**
- Account → Help & Safety: full Code of Conduct and downloadable PDF.
- Booking review: small “Read customer responsibilities” link opening the relevant short section, with an accessible PDF link.
- Booking confirmation email: include a link to the current customer guide and terms, not a large attachment by default.
- Payment/active-delivery screens: contextual short reminders and a “View guide” link, rather than repeatedly forcing users to open the whole brochure.
- Delivery completion/receipt email: include support and claims links plus the current guide link where appropriate.

**Company Admin**
- Compliance → Policies & Guides: authorised staff can preview, approve, publish, retire and download versioned PDFs.
- Keep separate draft and published states. Only an approved, effective version is exposed to users.
- Admin should see the version each user was shown/accepted and the version linked to a booking or training completion.
- Record publication, retirement, download generation and email-send events without treating a download as acceptance.

### 14.5 PDF and email controls

- Generate PDFs from the same approved, versioned policy/course content used by the app; avoid manually maintained PDFs that drift from the live policy.
- Include document title, version, effective date, page numbers, support route and accessible selectable text. Do not publish image-only scans.
- Use a consistent SwiftHaul//SA graphite, silver and blue visual system; keep layouts uncluttered, mobile-readable and printer-friendly.
- Provide a low-data in-app HTML version as an alternative to downloading a PDF.
- Email only on explicit request or as a clearly disclosed transactional communication; respect marketing preferences and applicable electronic-communications requirements.
- Use verified account email, secure links where documents contain personal completion details, sensible link expiry, rate limits and delivery logs.
- Avoid attaching identity documents, licence/PrDP scans, customer addresses, parcel photos or incident evidence to routine emails.
- Do not expose private evidence or training records through public, guessable PDF URLs.
- Keep an immutable published PDF snapshot or content hash for each version so the company can later establish exactly which document was available at a given time.
- When a policy materially changes, notify affected users, show a change summary, require fresh acknowledgement where appropriate, and retain the earlier version for historical reference.
- Provide translated versions only after legal review; identify the controlling version and avoid materially different obligations between languages.

### 14.6 Acceptance criteria for guides

- Driver can open the HTML handbook and download the current approved PDF on mobile web and Android.
- Driver can download a completion record only after server-confirmed completion of all mandatory modules.
- Customer can open and download the current Code of Conduct before booking confirmation.
- Booking and email links resolve to the correct current published version.
- PDFs are selectable/searchable, accessible, correctly paginated and readable on a phone and when printed.
- Downloading, forwarding or emailing a guide never records policy acceptance or course completion.
- Email sending is authenticated, user-initiated where appropriate, logged, rate-limited and sent only to a verified address.
- Retired versions remain available to authorised Admin for audit but are not offered as current guidance.
- No personal or incident evidence is exposed through public links.


## 15. Driver course content blueprint — build-ready lesson plan

The following is the minimum instructional outline for the eight mandatory modules. Product content should use plain South African English, short screens, captions/alt text and realistic delivery scenarios. Durations are planning estimates, not paid-time or legal training-hour claims. A module must not be marked complete until the server records the driver's explicit read-and-understood acknowledgement for that exact lesson version.

### Module 1 — Driver eligibility and vehicle readiness
**Planning duration:** 12–15 minutes.

**Learning outcomes**
- Explain the difference between statutory requirements and SwiftHaul's stricter driver eligibility policy.
- Confirm that the driver's identity, approved application, driving licence, valid PrDP under SwiftHaul policy and required vehicle documents are current.
- Perform a pre-trip safety inspection and report a defect before accepting work.

**Lesson screens**
1. Driver approval and account status.
2. Licence, PrDP and document expiry checks.
3. Tyres, brakes, lights, mirrors, windscreen, wipers, seatbelts and visible leaks/damage.
4. Registration, roadworthiness and insurance/document checks applicable to the vehicle and operation.
5. Defect reporting, vehicle substitution approval and when not to go online.

**Scenario:** A driver notices a tyre bulge during the pre-trip check while already marked available. Correct response: stop accepting work, make the vehicle unavailable, arrange a safe repair/replacement and report the issue through the app. Never conceal a safety defect to keep earning.

**Knowledge check:** “Your licence is valid but the PrDP required by SwiftHaul policy has expired. Can you accept a delivery?” Expected answer: no; remain offline and resolve the document status.

### Module 2 — Cargo, loading and vehicle limits
**Planning duration:** 12–15 minutes.

**Learning outcomes**
- Select the correct vehicle for the actual parcel dimensions, weight, quantity and handling needs.
- Understand the difference between payload, GVM, towing capacity and the vehicle's approved configuration.
- Refuse unsafe, prohibited or inaccurately declared loads and request dispatch guidance.

**Lesson screens**
1. Ask and verify parcel dimensions, weight, quantity and special handling.
2. Match bike, Bakkie, van or truck to the load and access conditions.
3. Distribute and secure cargo; protect visibility, occupants, doors and emergency exits.
4. Respect manufacturer ratings, plated limits, axle limits and load restraint requirements.
5. Towing: verify the actual vehicle's approved towing rating, towbar, trailer and legal requirements; never assume every Bakkie can tow 3,500 kg.
6. Prohibited/restricted goods, suspicious packages and safe refusal/escalation.

**Scenario:** A customer adds heavy items after booking and asks the driver to stack them above the safe load line. Correct response: do not overload or improvise; pause collection and contact dispatch for a revised suitable vehicle/booking.

**Knowledge check:** “A vehicle advertisement says it can tow up to 3,500 kg. Does that prove the SwiftHaul vehicle and trailer combination may tow that amount?” Expected answer: no; check the specific vehicle, towbar, trailer, manufacturer limits and applicable legal requirements.

### Module 3 — Conduct between deliveries
**Planning duration:** 10–12 minutes.

**Learning outcomes**
- Maintain lawful, safe and honest conduct while online and available.
- Use online/offline status accurately and keep location permissions enabled only for the disclosed operational purpose.
- Take breaks and personal time without leaving an active delivery unattended.

**Lesson screens**
1. Safe driving and no handheld phone use while driving.
2. No intoxication, impairment, dangerous driving or unauthorised passengers.
3. No false GPS/location, account sharing, false availability or misuse of SwiftHaul branding.
4. Remain contactable through approved channels while available; update availability when circumstances change.
5. Going offline, rest breaks, vehicle defects and safe handover of an active job.
6. Do not claim private travel, personal expenses or unworked time as SwiftHaul work.

**Scenario:** A driver needs a meal break while no delivery is active. Correct response: safely finish the current task, switch offline and take the break; do not drive while distracted or feel compelled to remain online indefinitely.

**Knowledge check:** “You are driving and receive a dispatch message. What should you do?” Expected answer: do not handle the phone; stop safely before reading or responding, or allow the app's safe notification process to wait.

### Module 4 — Customer and recipient conduct
**Planning duration:** 10–12 minutes.

**Learning outcomes**
- Communicate respectfully with customers, recipients, security staff and SwiftHaul support.
- Protect personal boundaries and use approved in-app contact and escalation channels.
- Recognise harassment, threats, unsafe access and suspected discrimination or abuse.

**Lesson screens**
1. Professional language, punctual updates and respectful conduct.
2. No harassment, threats, discrimination, intimidation, retaliation or unwanted contact.
3. No unauthorised entry, private payment solicitation or sharing personal customer details.
4. Safe pickup/drop-off access; do not enter unsafe premises or confront aggressive persons.
5. Report a concern, disengage from danger and preserve relevant evidence.

**Scenario:** A recipient becomes threatening and demands that the driver enter a private building. Correct response: remain in a safe public location, do not escalate or trespass, contact dispatch/support and follow the incident procedure.

**Knowledge check:** “A customer asks for your personal banking details to pay you directly. What is the correct response?” Expected answer: decline and use only the approved in-app payment process; report pressure to support.

### Module 5 — Pickup, payment and proof of delivery
**Planning duration:** 15 minutes.

**Learning outcomes**
- Verify the correct booking, parcel, pickup and recipient before handover.
- Distinguish an accepted booking from a paid booking and rely on server-confirmed payment state.
- Follow the approved cash receipt process and complete delivery PIN/proof honestly.

**Lesson screens**
1. Match waybill, parcel description, pickup contact and destination.
2. Driver acceptance does not mean payment is complete.
3. Paystack: proceed only when the app/backend confirms successful payment; never rely on a screenshot or customer claim alone.
4. Cash: collect only where the booking is eligible and the app authorises it; record the full confirmed amount and signed receipt before collection/pickup; do not accept an off-platform amount.
5. Keep the parcel secure and update each milestone accurately.
6. Recipient PIN: request it only after the parcel is physically received by the authorised recipient.
7. Proof of delivery: truthful recipient details, approved evidence and no staged/fake photo or PIN.

**Scenario:** The customer shows a payment screenshot but the booking still displays unpaid. Correct response: do not collect the parcel or mark it paid; ask the customer to refresh/check the in-app payment status and contact support if it remains unresolved.

**Knowledge check:** “When may a driver enter the delivery PIN as verified?” Expected answer: only after the parcel has actually been handed to the authorised recipient and the recipient provides the correct PIN.

### Module 6 — Accidents, breakdowns, theft and emergencies
**Planning duration:** 12–15 minutes.

**Learning outcomes**
- Prioritise life and immediate safety over parcel or delivery targets.
- Escalate emergencies through the appropriate emergency services and SwiftHaul channels.
- Preserve accurate records without putting anyone at further risk.

**Lesson screens**
1. Stop in a safe place, protect people and avoid secondary collisions.
2. Contact emergency services where there is injury, danger, fire or a crime in progress.
3. Notify SwiftHaul promptly using the SOS/support process.
4. Breakdown, unsafe vehicle and roadside assistance.
5. Theft, attempted robbery, parcel loss or suspected tampering.
6. Record factual details, witnesses and evidence only when safe and lawful.
7. Do not admit liability on behalf of SwiftHaul, speculate, conceal or alter records; cooperate with the authorised claims process.

**Scenario:** A vehicle is involved in a collision and the parcel is damaged. Correct response: secure the scene and obtain help first, notify authorities/emergency services as appropriate, then notify SwiftHaul and preserve factual evidence when safe.

**Knowledge check:** “Should a driver continue a delivery to protect the service rating after a serious collision?” Expected answer: no; protect people, obtain help and report the incident.

### Module 7 — Privacy, honesty and fraud prevention
**Planning duration:** 10–12 minutes.

**Learning outcomes**
- Handle customer, recipient and driver information only for legitimate delivery purposes.
- Protect PINs, addresses, contact details, photographs, identity records and account credentials.
- Identify and report suspected fraud, tampering or data exposure.

**Lesson screens**
1. Use customer data only for the assigned delivery and approved support purpose.
2. Do not copy, publish, sell or privately retain addresses, phone numbers, parcel images or PINs.
3. Keep passwords and one-time codes private; never share an account or device session.
4. No fake GPS, false proof, parcel substitution, theft, collusion, manipulated earnings or false cash reconciliation.
5. Use approved secure upload and reporting channels.
6. Report a lost device, misdirected message, exposed customer details or suspected account compromise promptly.

**Scenario:** A driver receives a message asking for a customer's delivery PIN before arrival. Correct response: do not disclose or request the PIN early; keep it private and follow the verified handover process.

**Knowledge check:** “May a driver keep a customer's address in a personal contact list for future marketing?” Expected answer: no; use the information only for the authorised delivery and approved operational purposes.

### Module 8 — Operational rules and consequences
**Planning duration:** 12–15 minutes.

**Learning outcomes**
- Follow offer acceptance, decline, cancellation, active-delivery and handover rules.
- Reconcile cash and company property using the approved process.
- Understand the difference between a temporary protective restriction and a final disciplinary/contractual outcome.

**Lesson screens**
1. Review the offer, vehicle/load fit, route and capacity before accepting.
2. Accept/decline within the app; never accept work that cannot be completed safely.
3. Follow dispatch instructions for changes, cancellations, failed delivery and reassignment.
4. Keep customers updated using approved channels; do not privately renegotiate fares.
5. Cash collected for SwiftHaul is not personal earnings; record and reconcile it accurately.
6. Report incidents and complaints honestly; cooperate with a fair review.
7. Possible responses: coaching, retraining, warning, temporary restriction, investigation, suspension or termination/deactivation, depending on evidence, severity, agreement and applicable law.
8. Where the relationship is employment, applicable labour law and fair dismissal process apply; an allegation or automated score alone must not make a final finding.

**Scenario:** A driver is temporarily restricted from new offers after a credible safety report. Correct response: review the notice, submit a factual response through the stated channel and cooperate with the review; the temporary restriction is not automatically a final finding.

**Knowledge check:** “Does a temporary safety restriction mean the driver has already been found guilty and dismissed?” Expected answer: no; it is a protective interim measure that must be reviewed promptly and fairly.

### Read-and-understood acknowledgement and record rules for all modules

- Do not require a graded quiz, pass mark, question bank or retake cycle for ordinary completion of the eight core modules. Keep scenario examples inside the lesson as teaching material, not scored tests.
- After reading each module, require an affirmative action such as “I have read and understood this module”. Do not pre-tick the control or infer acknowledgement from opening, scrolling, downloading or emailing a document.
- Record the authenticated driver, course and module version, exact lesson content hash, acknowledgement wording hash and server timestamp.
- Make the handbook and lessons available for review at any time. A driver may revisit a module without losing a valid acknowledgement for the same version.
- A material update to a safety, payment or operational rule should publish a new version and require fresh acknowledgement for the affected module before affected work is assigned, subject to legal and operational review.
- Use supervisor observation, practical demonstration or task-specific training only where the actual task, risk, vehicle, cargo or law requires demonstrated competence; do not turn every routine module into a barrier-heavy examination.
- The PDF handbook must match the published lesson version and clearly state that reading a PDF alone does not create a server completion record.
- Course records support operational training and audit; they are not a substitute for statutory licences, PrDPs, accredited qualifications or professional legal advice.
