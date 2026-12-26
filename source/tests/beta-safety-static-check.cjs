'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = path => fs.readFileSync(path, 'utf8');

const customerAuth = read('public/auth.js');
const driverAuth = read('apps/driver/public/auth.js');
const turnstile = read('supabase/functions/before-user-created-turnstile/index.ts');
const marketing = read('apps/company/public/marketing-centre.js');
const consentAdmin = read('apps/company/public/marketing-consent-admin.js');
const consentApi = read('supabase/functions/admin-marketing-consent/index.ts');
const admob = read('public/admob-native-entry.js');
const ssv = read('supabase/functions/admob-reward-ssv/index.ts');
const rewards = read('supabase/functions/customer-dash-rewards/index.ts');
const android = read('../.github/workflows/build-staging-android-apks.yml');

for (const [name, auth] of [['Customer', customerAuth], ['Driver', driverAuth]]) {
  assert.ok(auth.includes("if (mode === 'signup' && !turnstileToken)"), name + ' signup must require a completed Turnstile challenge.');
  assert.ok(auth.includes('turnstile_token: signupCaptchaToken'), name + ' signup must send the challenge token to the auth hook.');
  assert.ok(auth.includes("'expired-callback': () => { turnstileToken = ''; }"), name + ' signup must discard expired challenge tokens.');
}
assert.ok(turnstile.includes('wh.verify(payload'), 'Signup hook must verify the signed Supabase auth event.');
assert.ok(turnstile.includes('user.user_metadata?.turnstile_token'), 'Signup hook must read the submitted challenge token from user metadata.');
assert.ok(turnstile.includes('CLOUDFLARE_TURNSTILE_SECRET_KEY') && turnstile.includes('https://challenges.cloudflare.com/turnstile/v0/siteverify'), 'Signup hook must verify Turnstile server-side with the secret.');
assert.ok(turnstile.includes('outcome?.success !== true') && turnstile.includes('AbortSignal.timeout(8000)'), 'Signup hook must reject failed challenges and bound the verification request.');

assert.ok(marketing.includes('r.status==="subscribed"&&r.subscribed===true&&r.consented_at'), 'Marketing audience must include only explicitly consented subscribers.');
assert.ok(marketing.includes('send.disabled=true'), 'Marketing campaign sending must remain disabled in this staging milestone.');
assert.ok(marketing.includes('no email, push or in-app message has been sent'), 'Marketing preview must clearly state that it does not send.');
assert.ok(consentAdmin.includes('Subscription choices are not editable by administrators'), 'Consent history must remain read-only for administrators.');
assert.ok(consentAdmin.includes('logExport(data,"export")'), 'Consent register exports must be audit logged.');
assert.ok(consentApi.includes('auth.auth.getUser(token)'), 'Consent administration must require an authenticated user.');
assert.ok(consentApi.includes('event_type:"admin_exported"') && consentApi.includes('event_type:"admin_emailed"'), 'Consent register exports and email actions must be audited.');

assert.ok(admob.includes('AdMob.requestConsentInfo()') && admob.includes('AdMob.showConsentForm()'), 'AdMob must obtain required user consent before requesting ads.');
assert.ok(admob.includes('if(!TEST_BUILD){const session=await invoke("start_ad_reward"'), 'Only production builds may start creditable reward sessions.');
assert.ok(admob.includes('isTesting:TEST_BUILD'), 'Staging APKs must request Google test ads.');
assert.ok(admob.includes('3 ads used today') && admob.includes('300 Game Boost Points'), 'Rewarded-ad UI must disclose the three-per-day limit and reward amount.');
assert.ok(ssv.includes('crypto.subtle.verify') && ssv.includes('admob_key_fetch_failed'), 'AdMob reward callback must verify Google's signed server-side verification request.');
assert.ok(ssv.includes('rewardAmount!==REWARD_AMOUNT') && ssv.includes('rewardItem!==REWARD_ITEM'), 'AdMob callback must validate the exact reward amount and item.');
assert.ok(ssv.includes('customer_dash_credit_ad_reward'), 'Points must be credited through the authoritative database function.');
assert.ok(rewards.includes('daily_limit:3') && rewards.includes('daily_ad_reward_limit_reached'), 'Reward session creation must enforce the daily ad cap.');
assert.ok(android.includes('--define:__SWIFTHAUL_AD_TEST_MODE__=true'), 'Customer staging APK must compile AdMob test mode.');
console.log('Turnstile, marketing-consent, and AdMob reward safety checks passed.');
