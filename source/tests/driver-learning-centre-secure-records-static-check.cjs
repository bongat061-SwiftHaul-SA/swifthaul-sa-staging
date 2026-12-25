const fs = require('node:fs');
const assert = require('node:assert/strict');
const migration = fs.readFileSync(__dirname + '/../supabase/migrations/20261226230000_driver_learning_centre_secure_records.sql', 'utf8');
const service = fs.readFileSync(__dirname + '/../supabase/functions/driver-learning-centre/index.ts', 'utf8');
const preview = fs.readFileSync(__dirname + '/../apps/driver/public/learning-centre.js', 'utf8');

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
assert.ok(service.includes(String.raw`match(/^Bearer\s+(.+)$/i)`), 'Parse the Authorization Bearer token correctly');
assert.ok(service.includes('profile.role !== "driver" || profile.account_status !== "active"'), 'Require active driver role');
assert.ok(service.includes('crypto.subtle.digest("SHA-256"'), 'Hash exact lesson and acknowledgement versions');
assert.ok(service.includes('acknowledge_module'), 'Provide the read-and-understood acknowledgement action');
assert.ok(service.includes('body.acknowledged !== true'), 'Require explicit affirmative acknowledgement');
assert.ok(service.includes('body.acknowledgement_text !== course.acknowledgement_text'), 'Pin the exact acknowledgement wording');
assert.ok(service.includes('body.course_version !== course.version'), 'Reject stale course versions');
assert.ok(service.includes('training_module_completions'), 'Completion must be server-created');
assert.ok(service.includes('training_not_published'), 'Draft course must reject acknowledgements');
assert.ok(service.includes('module_read_and_understood_acknowledged'), 'Record the explicit acknowledgement in audit history');
assert.ok(!/training_attempts|submit_attempt|start_attempt|correct_option|pass_mark/.test(service), 'No assessment flow or answer keys may remain');
assert.ok(preview.includes('does not mark a module complete') || preview.includes('does not record completion'), 'Preview remains non-completing');
console.log('Acknowledgement-only Driver Learning Centre checks passed (8 modules, explicit consent, version pinning, immutable server records).');
