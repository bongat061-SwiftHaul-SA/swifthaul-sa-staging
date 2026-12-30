import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync('source/supabase/functions/paystack-payment-initialize/index.ts','utf8');

test('ambiguous Paystack initialization preserves the exact pending reference',()=>{
  const ambiguous=source.slice(source.lastIndexOf('let response:Response|undefined'),source.indexOf('return reply(200,{provider:"paystack"'));
  assert.match(ambiguous,/paystack_initialization_unconfirmed/);
  assert.match(ambiguous,/reconciliation_required:true/);
  assert.match(ambiguous,/Do not start another payment/);
  assert.match(ambiguous,/request may have reached Paystack/);
  assert.doesNotMatch(ambiguous,/update\(\{status:"failed"/);
  assert.doesNotMatch(ambiguous,/payment_method:"dispatch"/);
});

test('retry verifies the original reference before allowing a replacement attempt',()=>{
  const verify=source.indexOf('/transaction/verify/');
  const create=source.indexOf('const reference="sh_"+crypto.randomUUID()');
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
