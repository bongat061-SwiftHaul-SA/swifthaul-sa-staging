const fs=require('node:fs');const assert=require('node:assert/strict');
const customer=fs.readFileSync('public/auth.js','utf8'),driver=fs.readFileSync('apps/driver/public/auth.js','utf8'),company=fs.readFileSync('apps/company/public/auth.js','utf8');
for(const [name,src] of [['Customer',customer],['Driver',driver]]){
  assert.match(src,/@supabase\/supabase-js@2\.105\.0/,name+' SDK');
  assert.match(src,/signInWithPassword\(/,name+' email/password sign-in remains available');
  assert.doesNotMatch(src,/signInWithOAuth\(\{ provider: 'google'|signInWithPasskey\(|registerPasskey\(|experimental: \{ passkey: true \}/,name+' Google/passkey sign-in is paused');
}
assert.doesNotMatch(company,/signInWithOAuth\(|signInWithPasskey\(|registerPasskey\(/);
assert.match(driver,/driver-signup-intent/);assert.match(driver,/driver-signup-claim/);
assert.match(fs.readFileSync('supabase/migrations/20261205183217_secure_driver_oauth_signup.sql','utf8'),/consumed_at is null[\s\S]*expires_at>now\(\)/);
console.log('Customer/Driver email-password sign-in retained; Google and passkey UI paused.');
