const fs = require('node:fs');
const assert = require('node:assert/strict');
const migration = fs.readFileSync(__dirname + '/../supabase/migrations/20261226230000_driver_learning_centre_secure_records.sql', 'utf8');
const service = fs.readFileSync(__dirname + '/../supabase/functions/driver-learning-centre/index.ts', 'utf8');
const preview = fs.readFileSync(__dirname + '/../apps/driver/public/learning-centre.js', 'utf8');

for (const table of ['training_courses','training_modules','training_questions','training_attempts','training_attempt_questions','training_acknowledgements','training_module_completions','training_audit_events']) {
  assert.ok(migration.includes('CREATE TABLE public.' + table), 'Missing training table: ' + table);
  assert.ok(migration.includes(`ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY`), 'RLS loop must remain enabled');
  assert.ok(migration.includes(`REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated`), 'Browser roles must not receive direct table access');
}
assert.ok(migration.includes("'draft',80,5,30"), 'Seed course must remain draft-only');
assert.equal((migration.match(/INSERT INTO public\.training_modules\(/g) || []).length, 8, 'Exactly eight mandatory modules must be seeded');
assert.equal((migration.match(/INSERT INTO public\.training_questions\(/g) || []).length, 40, 'Five assessment questions per module must be seeded');
assert.ok(migration.includes('training_attempts_one_open_per_module_uidx'), 'Only one open attempt per driver/module');
assert.ok(migration.includes("'submitting'"), 'Submission claim state must exist');
assert.ok(service.includes('auth.auth.getUser(token)'), 'Validate the Supabase session with Auth');
assert.ok(service.includes('profile.role !== "driver" || profile.account_status !== "active"'), 'Require active driver role');
assert.ok(service.includes('crypto.subtle.digest("SHA-256"'), 'Hash the exact lesson and acknowledgement versions');
assert.ok(migration.includes('assessment_sha256 text NOT NULL'), 'Pin the assessment question bank version per attempt');
assert.ok(migration.includes('training_audit_events_immutable'), 'Audit history must be immutable');
assert.ok(migration.includes('training_module_completions_immutable'), 'Completion history must be immutable');
assert.ok(migration.includes('training_acknowledgements_immutable'), 'Acknowledgement history must be immutable');
assert.ok(service.includes('assessment_version_changed'), 'Reject attempts when the assessment bank changes');
assert.ok(service.includes('course.status === "pilot" || course.status === "active"'), 'Only pilot/active courses can be taken');
assert.ok(service.includes('training_not_published'), 'Draft course must reject attempts');
assert.ok(service.includes('status: "submitting"'), 'Claim submission before writing answers');
assert.ok(service.includes('criticalMisses === 0'), 'Critical safety questions must all be correct');
assert.ok(service.includes('score >= attempt.pass_mark'), 'Enforce server-side pass mark');
assert.ok(service.includes('acknowledged !== true'), 'Require explicit acknowledgement');
assert.ok(service.includes('training_module_completions'), 'Completion must be server-created');
assert.ok(!/correct_option\s*[:,]/.test(service.slice(service.indexOf('questions: selected.map'), service.indexOf('questions: selected.map') + 500)), 'Never return answer keys to the driver');
assert.ok(preview.includes('does not mark a module complete'), 'Existing preview remains non-completing');
assert.ok(preview.includes('not submitted or recorded yet'), 'Existing preview must not claim persisted assessment');
console.log('Secure Driver Learning Centre checks passed (8 modules, 40 questions, private answer keys, server-side scoring and acknowledgement).');
