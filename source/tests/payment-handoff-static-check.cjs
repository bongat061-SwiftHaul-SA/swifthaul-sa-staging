'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = path => fs.readFileSync(path, 'utf8');

const customer = read('public/customer.js');
const portal = read('supabase/functions/customer-portal/index.ts');
const checkout = read('supabase/functions/paystack-payment-initialize/index.ts');
const webhook = read('supabase/functions/paystack-webhook/index.ts');
const dispatch = read('supabase/functions/dispatch-operations/index.ts');
const cashOperations = read('supabase/functions/driver-cash-operations/index.ts');
const cashReceipt = read('supabase/migrations/20261224100000_require_cash_receipt_before_pickup.sql');
const cashUi = read('apps/driver/public/cash-management.js');
const wallet = read('public/wallet.js');

assert.ok(customer.includes("functions.invoke('paystack-payment-initialize'"), 'Customer checkout must be initialized by the server.');
assert.ok(customer.includes("sessionStorage.setItem('swifthaul:paystack:return-booking'"), 'Checkout must retain the exact booking reference for return recovery.');
assert.ok(customer.includes("order.waybill === paymentReturnWaybill") && customer.includes("Boolean(order.paid_at)") && customer.includes("sessionStorage.removeItem('swifthaul:paystack:return-booking')"), 'Return must reopen only the matching booking after server-confirmed payment.');
assert.ok(customer.includes('Returning from checkout alone does not confirm payment.'), 'Customer invoice must explain that a browser return is not proof of payment.');
assert.ok(checkout.includes('secret.startsWith("sk_test_")') && checkout.includes('staging_requires_paystack_test_mode'), 'Staging checkout must reject live Paystack credentials.');
assert.ok(checkout.includes('.eq("owner_hash",ownerHash)') && checkout.includes('https://api.paystack.co/transaction/verify/'), 'Checkout recovery must verify the customer-owned booking and any previous provider transaction.');
assert.ok(webhook.includes('x-paystack-signature') && webhook.includes('https://api.paystack.co/transaction/verify/'), 'Webhook must authenticate Paystack signature and verify the transaction with Paystack.');
assert.ok(webhook.includes('apply_paystack_payment'), 'Verified Paystack payment must be applied through the authoritative database RPC.');

assert.ok(portal.includes('body.action === "select_cash"'), 'Customer cash choice must use the authenticated portal action.');
assert.ok(portal.includes('booking.status !== "accepted"') && portal.includes('Number(booking.distance_meters) >= 12000'), 'Cash selection must require driver acceptance and a route below 12 km.');
assert.ok(portal.includes('paystack_payment_already_in_progress'), 'Cash selection must not race an existing Paystack attempt.');
assert.ok(cashReceipt.includes("v_booking.status<>'accepted'") && cashReceipt.includes('v_booking.arrived_pickup_at is null'), 'Cash receipt must be recorded only by the assigned driver after pickup arrival.');
assert.ok(cashReceipt.includes("v_booking.payment_method is distinct from 'cash'"), 'Cash receipt must reject NULL and every non-cash payment method.');
assert.ok(cashReceipt.includes('p_amount_cents<>v_expected'), 'Cash receipt must equal the confirmed customer total.');
assert.ok(cashReceipt.includes('so.owner_id=v_driver::text') && cashReceipt.includes("p_customer_signature_object not like v_driver::text||'/%'"), 'Cash signature evidence must belong to the authenticated driver.');
assert.ok(cashReceipt.includes("set paid_at=now(),payment_source='cash'"), 'Cash is marked paid only after the signed receipt is saved.');
assert.ok(cashUi.includes('if(!signed)') && cashUi.includes('action:"record_receipt"'), 'Driver UI must require a captured customer signature before submitting the receipt.');
assert.ok(dispatch.includes('body.action==="pickup"&&!order.arrived_pickup_at') && dispatch.includes('body.action==="pickup"&&!order.paid_at'), 'Dispatch must block parcel pickup until arrival and payment are recorded.');
assert.ok(cashOperations.includes('await userClient.auth.getUser(token)'), 'Cash operations must validate the caller session before looking up role data.');
assert.ok(cashOperations.includes('const admin = createClient(url, service') && cashOperations.includes('admin.from("user_profiles")') && !cashOperations.includes('userClient.from("user_profiles")'), 'Cash operations must use the service client for the profile lookup because authenticated users have no direct profile SELECT grant.');
assert.ok(cashOperations.includes('await userClient.rpc(name, args)'), 'Cash mutation RPCs must retain the caller JWT so auth.uid() enforces driver/admin ownership.');
assert.ok(cashOperations.includes('["driver", "admin"].includes(profile.role)'), 'Cash operations must reject roles outside active drivers and admins.');
assert.ok(dispatch.includes('"https://swifthaul-sa.co.za"') && !dispatch.includes('swifthaul-sa-preview'), 'Delivery tracking links must default to the official SwiftHaul domain, not the retired preview host.');
assert.ok(dispatch.includes('const trackingUrl=appUrl+"/track.html?code="+encodeURIComponent(trackingCode);'), 'Delivery tracking notifications must use the published track.html query route.');

assert.ok(wallet.includes('if(body||query)throw new Error(\'This wallet action is not available yet.\')'), 'Unimplemented Pay Later/wallet payment actions must remain disabled.');
assert.ok(wallet.includes('Paystack Pay Later repayments and bank payouts are not enabled yet'), 'Wallet must clearly disclose that Pay Later repayment and bank payouts are not enabled.');
console.log('Paystack return verification and cash-at-pickup safety checks passed.');
