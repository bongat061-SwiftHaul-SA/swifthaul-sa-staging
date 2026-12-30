import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('PayFast booking and wallet checkout endpoints are permanently retired',async()=>{
  for(const path of [
    '../supabase/functions/payfast-checkout/index.ts',
    '../supabase/functions/payfast-wallet-checkout/index.ts'
  ]){
    const source=await read(path);
    assert.match(source,/payment_provider_retired/);
    assert.match(source,/reply\(410/);
    assert.doesNotMatch(source,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|payment_transactions.*insert/s);
  }
});

test('unused Paystack Payment Page route is retired to prevent checkout bypass',async()=>{
  const source=await read('../supabase/functions/paystack-page-checkout/index.ts');
  assert.match(source,/payment_route_retired/);
  assert.match(source,/reply\(410/);
  assert.doesNotMatch(source,/transaction\/initialize|paystack\.shop|payment_transactions.*insert/s);
});

test('customer booking UI offers Paystack and cash, never PayFast',async()=>{
  const js=await read('../public/customer.js');
  const html=await read('../public/customer.html');
  assert.match(js,/startPaystackPageCheckout/);
  assert.match(js,/\['paystack','cash'\]/);
  assert.doesNotMatch(js,/payfast/i);
  assert.doesNotMatch(html,/payfast/i);
});

test('wallet UI does not expose a PayFast repayment action',async()=>{
  const js=await read('../public/wallet.js');
  const html=await read('../public/customer.html');
  assert.doesNotMatch(js,/payfast/i);
  assert.doesNotMatch(js,/payfast-wallet-checkout/i);
  assert.doesNotMatch(html,/payfast/i);
  assert.match(js,/swifthaul-sa\.co\.za\/support/);
});

test('legacy PayFast documentation is archived and contains no active setup instructions',async()=>{
  const booking=await read('../docs/payfast-sandbox.md');
  const wallet=await read('../docs/payfast-wallet-repayments.md');
  for(const source of [booking,wallet]){
    assert.match(source,/Archived:/);
    assert.match(source,/SwiftHaul does not use PayFast/);
    assert.match(source,/retained unchanged for audit/i);
    assert.doesNotMatch(source,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|PayFast \(Sandbox\)/i);
  }
});

test('PayFast callbacks and legacy settlement RPCs are permanently disabled',async()=>{
  const itn=await read('../supabase/functions/payfast-itn/index.ts');
  const migration=await read('../supabase/migrations/20261230010000_retire_payfast_new_checkout_and_guard_legacy_callbacks.sql');
  assert.match(itn,/status: 410/);
  assert.match(itn,/Payment provider retired/);
  assert.doesNotMatch(itn,/sandbox\.payfast\.co\.za|PAYFAST_MERCHANT|createClient|\.rpc\(/i);
  assert.match(migration,/select false/);
  assert.match(migration,/from public, anon, authenticated, service_role/i);
  assert.match(migration,/add column if not exists provider_reference/);
  assert.match(migration,/driver_memberships_one_pending_paystack_per_driver/);
});

test('Paystack remains the online booking and membership provider; cash remains separate',async()=>{
  const booking=await read('../supabase/functions/paystack-payment-initialize/index.ts');
  const membership=await read('../supabase/functions/driver-membership-checkout/index.ts');
  assert.match(booking,/provider:"paystack"/);
  assert.match(membership,/provider:"paystack"/);
  const customer=await read('../public/customer.js');
  assert.match(customer,/Paystack/);
  assert.match(customer,/cash/);
});

test('driver membership UI identifies Paystack as the only online provider',async()=>{
  const html=await read('../apps/driver/public/index.html');
  const premium=await read('../apps/driver/public/premium.js');
  assert.match(html,/Paystack's verified payment notification/);
  assert.doesNotMatch(html,/PayFast/i);
  assert.match(premium,/provider!=="paystack"/);
  assert.doesNotMatch(premium,/PayFast/i);
});


test('Premium checkout persists and verifies one Paystack reference before replacement',async()=>{
  const checkout=await read('../supabase/functions/driver-membership-checkout/index.ts');
  const webhook=await read('../supabase/functions/paystack-webhook/index.ts');
  const migration=await read('../supabase/migrations/20261230010000_retire_payfast_new_checkout_and_guard_legacy_callbacks.sql');
  assert.match(migration,/add column if not exists provider_reference/);
  assert.match(migration,/driver_memberships_one_pending_paystack_per_driver/);
  assert.match(checkout,/provider_reference:reference/);
  assert.match(checkout,/transaction\/verify/);
  assert.match(checkout,/previousStatus!=="failed"&&previousStatus!=="abandoned"/);
  assert.match(checkout,/previous_membership_payment_status_unavailable/);
  assert.match(checkout,/checkoutHost!=="checkout\.paystack\.com"/);
  assert.match(webhook,/m\.provider_reference!==ref/);
});