const fs = require('node:fs');
const assert = require('node:assert/strict');
const migration = fs.readFileSync(__dirname + '/../supabase/migrations/20261226230000_driver_learning_centre_secure_records.sql', 'utf8');
const service = fs.readFileSync(__dirname + '/../supabase/functions/driver-learning-centre/index.ts', 'utf8');
const preview = fs.readFileSync(__dirname + '/../apps/driver/public/learning-centre.js', 'utf8');
const adminUi = fs.readFileSync(__dirname + '/../apps/company/public/training-admin.js', 'utf8');
const adminPages = fs.readFileSync(__dirname + '/../apps/company/public/section-pages.js', 'utf8');
const adminHtml = fs.readFileSync(__dirname + '/../apps/company/public/index.html', 'utf8');
const atomicMigration = fs.readFileSync(__dirname + '/../supabase/migrations/20261227000000_driver_learning_centre_atomic_audit.sql', 'utf8');

for (const table of ['training_courses','training_modules','training_acknowledgements','training_module_completions','training_audit_events']) {
  assert.ok(migration.includes('CREATE TABLE public.' + table), 'Missing training table: ' + table);
}
assert.ok(migration.includes('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY'), 'RLS must remain enabled');
assert.ok(migration.includes('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated'), 'Browser roles must not receive direct table access');
assert.ok(migration.includes("VALUES ('driver-core','1.0.0','SwiftHaul SA Mandatory Driver Core Training','draft'"), 'Seed course must remain draft-only');
assert.equal((migration.match(/INSERT INTO public\.training_modules\(/g) || []).length, 8, 'Exactly eight mandatory modules must be seeded');
assert.ok(!/training_questions|training_attempts|pass_mark|correct_option|assessment_sha256/.test(migration), 'Standard course must not contain quizzes, attempts or scoring');
assert.ok(migration.includes('training_audit_events_immutable'), 'Audit history must be immutable');
assert.ok(migration.includes('training_module_completions_immutable'), 'Completion history must be immutable');
assert.ok(migration.includes('training_acknowledgements_immutable'), 'Acknowledgement history must be immutable');
assert.ok(service.includes('auth.auth.getUser(token)'), 'Validate the Supabase session with Auth');
assert.ok(service.includes(String.raw`match(/^Bearer\\s+(.+)$/i)`), 'Parse the Authorization Bearer token correctly');
assert.ok(service.includes('profile.account_status !== "active"'), 'Require an active account');
assert.ok(service.includes('profile.role !== "driver"'), 'Driver actions must require the Driver role');
assert.ok(service.includes('crypto.subtle.digest("SHA-256"'), 'Hash exact lesson and acknowledgement versions');
assert.ok(service.includes('acknowledge_module'), 'Provide the read-and-understood acknowledgement action');
assert.ok(service.includes('body.acknowledged !== true'), 'Require explicit affirmative acknowledgement');
assert.ok(service.includes('body.acknowledgement_text !== course.acknowledgement_text'), 'Pin the exact acknowledgement wording');
assert.ok(service.includes('body.course_version !== course.version'), 'Reject stale course versions');
assert.ok(service.includes('training_module_completions'), 'Completion must be server-created');
assert.ok(service.includes('body.action === "admin_catalog" || body.action === "publish_course"'), 'Admin review and publication actions must exist');
assert.ok(service.includes('profile.role !== "admin"'), 'Only Company Admin may review or publish the course');
assert.ok(service.includes('body.confirm_publish !== true || body.policy_review_confirmed !== true'), 'Pilot publication requires explicit Admin confirmation and legal/policy review attestation');
assert.ok(service.includes('target_status !== "pilot"'), 'Admin can publish only to controlled Pilot status');
assert.ok(service.includes('course_published_to_pilot'), 'Pilot publication must be recorded in the immutable audit trail');

assert.ok(service.includes('body.action === "email_handbook"'), 'Verified-email handbook link action must exist');
assert.ok(service.includes('authData.user.email_confirmed_at'), 'Handbook link must only go to a confirmed account email');
assert.ok(service.includes('authData.user.email : null'), 'Recipient must come from the authenticated account, not client input');
assert.ok(service.includes('RESEND_API_KEY') && service.includes('RESEND_FROM_EMAIL'), 'Email sending must use server-side Resend secrets');
assert.ok(service.includes('driver_handbook_email_requested'), 'Handbook email requests must be rate-limited and audited');
assert.ok(service.includes('60 * 60 * 1000'), 'Handbook email requests must be rate-limited to one per hour');
assert.ok(service.includes('Idempotency-Key'), 'Email delivery must use a provider idempotency key');
assert.ok(service.includes('driver_handbook_email_sent'), 'Successful handbook email delivery must be audited');
assert.ok(service.includes('https://swifthaul-sa.co.za/driver/'), 'Email must link to the official Driver app');
assert.ok(!/body\.email|body\.recipient|body\.to\b/.test(service), 'Client must not select the handbook email recipient');

assert.ok(service.includes('training_not_published'), 'Draft course must reject acknowledgements');
assert.ok(atomicMigration.includes('module_read_and_understood_acknowledged'), 'The atomic database operation must write the explicit acknowledgement audit event');
assert.ok(!/training_attempts|submit_attempt|start_attempt|correct_option|pass_mark/.test(service), 'No assessment flow or answer keys may remain');
assert.ok(preview.includes('does not mark a module complete') || preview.includes('does not record completion'), 'Preview remains non-completing');
assert.ok(adminUi.includes('Approve and publish controlled pilot'), 'Company Admin must have a dedicated pilot approval action');
assert.ok(adminUi.includes('policy_review_confirmed: true'), 'Admin UI must explicitly attest to policy/legal review');
assert.ok(adminUi.includes('company_admin_required'), 'Admin UI must explain role restrictions');
assert.ok(adminPages.includes("training: { title:'Driver Learning Centre approval.'"), 'Training approval route must be registered');
assert.ok(adminHtml.includes('training-admin.js?v=driver-training-admin-20261226-v1'), 'Company Admin must load the training approval UI');

assert.ok(atomicMigration.includes('SECURITY DEFINER'), 'Atomic completion RPC must execute as a trusted database function');
assert.ok(atomicMigration.includes('training_audit_completion_idempotency_idx'), 'Completion audit events must be idempotent');
assert.ok(atomicMigration.includes('ON CONFLICT DO NOTHING'), 'Atomic audit insertion must safely support retries');
assert.ok(atomicMigration.includes('REVOKE ALL ON FUNCTION public.record_driver_training_completion'), 'Browser roles must not execute the privileged completion RPC');
assert.ok(atomicMigration.includes('TO service_role'), 'Only the trusted service role may execute the completion RPC');
assert.ok(service.includes('admin.rpc("record_driver_training_completion"'), 'Completion and audit must be recorded through the atomic database RPC');
assert.ok(!service.includes('await audit('), 'The Edge Function must not report completion after a best-effort audit write');
assert.ok(service.includes('.eq("event_type", "driver_handbook_email_sent")'), 'Only successfully audited handbook sends may trigger the one-hour rate limit');
assert.ok(service.includes('driver_handbook_email_failed'), 'Failed handbook email attempts must be audited without consuming the success rate limit');

console.log('Acknowledgement-only Driver Learning Centre checks passed (8 modules, explicit consent, version pinning, immutable server records).');
