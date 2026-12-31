import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('source/supabase/functions/paystack-payment-initialize/index.ts','utf8');
const customer=readFileSync('source/public/customer.js','utf8');

test('ambiguous Paystack initialization preserves the exact pending reference',()=>{
  const start=source.indexOf('let response:Response|undefined');
  const end=source.lastIndexOf('return reply(200,{provider:"paystack"');
  const ambiguous=source.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(ambiguous,/paystack_initialization_unconfirmed/);
  assert.match(ambiguous,/reconciliation_required:true/);
  assert.match(ambiguous,/Do not start another payment/);
  assert.match(ambiguous,/request may have reached Paystack/);
  assert.doesNotMatch(ambiguous,/update\(\{status:"failed"/);
  assert.doesNotMatch(ambiguous,/payment_method:"dispatch"/);
});

test('retry verifies the original reference before allowing a replacement attempt',()=>{
  const verify=source.indexOf('/transaction/verify/');
  const create=source.indexOf('const reference="SH-"+crypto.randomUUID()');
  assert.notEqual(verify,-1);
  assert.notEqual(create,-1);
  assert.ok(verify<create,'Paystack verification must precede new reference creation');
  assert.match(source,/verified\?\.data\?\.reference!==pending\.provider_reference/);
  assert.match(source,/!\["abandoned","failed"\]\.includes\(providerStatus\)/);
});

test('new checkout is saved only while the transaction remains pending',()=>{
  assert.match(source,/\.eq\("id",created\.id\)\.eq\("status","pending"\)/);
  assert.match(source,/paystack_checkout_saved_pending_reconciliation/);
});

test('Customer checkout explains ambiguous initialization without inviting a second payment',()=>{
  assert.match(customer,/paystack_initialization_unconfirmed:\s*'[^']*Do not make another payment/);
  assert.match(customer,/paystack_checkout_saved_pending_reconciliation:\s*'[^']*Do not make another payment/);
});


test('Customer Paystack reference uses an allowed hyphenated format',()=>{
  assert.match(source,/const reference="SH-"\+crypto\.randomUUID\(\)/);
  assert.doesNotMatch(source,/const reference="sh_"/);
});

test('Customer checkout rejects a mismatched reference returned by Paystack',()=>{
  assert.match(source,/payload\?\.data\?\.reference!==reference/);
});


test('Customer verification network failures retain the original reference and fail closed',()=>{
  assert.match(source,/Existing Paystack payment verification outcome is unknown/);
  assert.match(source,/reconciliation_required:true,reference:pending\.provider_reference/);
  assert.match(source,/existing_paystack_payment_could_not_be_verified_retry_later/);
});

test('Customer checkout persistence confirms exactly one pending row was updated',()=>{
  assert.match(source,/data:checkoutSaved,error:checkoutSaveError/);
  assert.match(source,/\.eq\("id",created\.id\)\.eq\("status","pending"\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(source,/checkoutSaveError\|\|!checkoutSaved/);
});
