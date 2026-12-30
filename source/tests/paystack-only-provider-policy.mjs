import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('PayFast booking and wallet checkout endpoints are retired',async()=>{
  for(const path of [
    '../supabase/functions/payfast-checkout/index.ts',
    '../supabase/functions/payfast-wallet-checkout/index.ts'
  ]){
    const source=await read(path);
    assert.match(source,/payment_provider_retired/);
    assert.match(source,/reply\(410/);
    assert.doesNotMatch(source,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|createClient|\.rpc\(/i);
  }
});

test('PayFast notification handler is retired without provider or database calls',async()=>{
  const source=await read('../supabase/functions/payfast-itn/index.ts');
  assert.match(source,/status: 410/);
  assert.match(source,/Payment provider retired/);
  assert.doesNotMatch(source,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|createClient|\.rpc\(/i);
});

test('legacy Paystack Payment Page endpoint cannot bypass accepted-booking checkout',async()=>{
  const source=await read('../supabase/functions/paystack-page-checkout/index.ts');
  assert.match(source,/payment_route_retired/);
  assert.match(source,/reply\(410/);
  assert.doesNotMatch(source,/transaction\/initialize|paystack\.shop|payment_transactions.*insert/s);
});

test('active Customer and wallet interfaces contain no PayFast checkout or activation path',async()=>{
  for(const path of [
    '../public/customer.js',
    '../public/customer.html',
    '../public/wallet.js',
    '../public/wallet.html',
    '../apps/driver/public/index.html',
    '../apps/driver/public/premium.js'
  ]){
    const source=await read(path);
    assert.doesNotMatch(source,/payfast/i,path);
  }
  const customer=await read('../public/customer.js');
  assert.match(customer,/startPaystackPageCheckout/);
  assert.match(customer,/paystack-payment-initialize/);
  assert.doesNotMatch(customer,/payfast-checkout|sandbox\.payfast\.co\.za/i);
  const wallet=await read('../public/wallet.js');
  assert.match(wallet,/Online repayment is temporarily unavailable/);
  assert.match(wallet,/swifthaul-sa\.co\.za\/support/);
});

test('PayFast documentation is archived and cannot be used as setup instructions',async()=>{
  for(const path of ['../docs/payfast-sandbox.md','../docs/payfast-wallet-repayments.md']){
    const source=await read(path);
    assert.match(source,/Archived:/);
    assert.match(source,/SwiftHaul does not use PayFast/);
    assert.match(source,/retained unchanged for audit/i);
    assert.doesNotMatch(source,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|PayFast \(Sandbox\)/i);
  }
});

test('PayFast RPC execution is revoked and duplicate pending Paystack memberships fail safely',async()=>{
  const migration=await read('../supabase/migrations/20261231010000_paystack_only_retire_payfast_and_guard_memberships.sql');
  for(const name of ['apply_payfast_payment','apply_payfast_driver_membership','apply_payfast_wallet_repayment'])
    assert.ok(migration.includes(name),`missing RPC retirement for ${name}`);
  assert.match(migration,/revoke all privileges on function/i);
  assert.match(migration,/from public, anon, authenticated, service_role/i);
  assert.match(migration,/add column if not exists provider_reference/i);
  assert.match(migration,/driver_memberships_one_pending_paystack_per_driver/);
  assert.match(migration,/Duplicate pending Paystack memberships exist/);
  assert.match(migration,/raise exception/);
});

test('Driver Premium checkout persists and safely recovers the exact Paystack reference',async()=>{
  const checkout=await read('../supabase/functions/driver-membership-checkout/index.ts');
  const webhook=await read('../supabase/functions/paystack-webhook/index.ts');
  assert.match(checkout,/provider_reference:reference/);
  assert.match(checkout,/eq\("provider","paystack"\)/);
  assert.match(checkout,/transaction\/verify/);
  assert.match(checkout,/previousPayload\?\.data\?\.reference!==pending\.provider_reference/);
  assert.match(checkout,/previousPayload\?\.data\?\.amount\)!==Number\(pending\.amount_cents\)/);
  assert.match(checkout,/checkoutHost!=="checkout\.paystack\.com"/);
  assert.match(checkout,/user\.email_confirmed_at/);
  assert.match(checkout,/reference="SHDRV-"/);
  assert.match(checkout,/payload\?\.data\?\.reference!==reference/);
  assert.match(checkout,/paystack_initialization_unconfirmed/);
  assert.match(checkout,/reconciliation_required:true/);
  assert.match(checkout,/select\("id"\)\.maybeSingle\(\)/);
  assert.match(checkout,/membership_attempt_changed_retry/);
  assert.match(checkout,/activeAfterCancel/);
  assert.match(checkout,/pendingAfterCancel/);
  assert.match(webhook,/provider_reference!==ref/);
  assert.match(webhook,/m\.provider_reference/);
});

test('new online booking and membership payments remain Paystack; cash stays separate',async()=>{
  const booking=await read('../supabase/functions/paystack-payment-initialize/index.ts');
  const membership=await read('../supabase/functions/driver-membership-checkout/index.ts');
  const customer=await read('../public/customer.js');
  assert.match(booking,/provider:"paystack"/);
  assert.match(membership,/provider:"paystack"/);
  assert.match(customer,/Paystack/);
  assert.match(customer,/cash/);
});
