const fs = require('node:fs');
const js = fs.readFileSync('source/public/customer.js','utf8');
const css = fs.readFileSync('source/public/customer-bookings.css','utf8');
const start = js.indexOf('function createCustomerDeliveryProgress(order)');
const end = js.indexOf('\nfunction addOrder(', start);
if (start < 0 || end < 0) throw new Error('Customer delivery progress function not found');
const fn = js.slice(start, end);
for (const state of ['refunded','failed','cancelled']) {
  if (!fn.includes("['refunded','failed','cancelled'].includes(status)")) throw new Error('Terminal status detection is missing');
  if (!fn.includes('const stageIndex = terminal ? -1')) throw new Error('Terminal states must not receive an active progress step');
  if (!fn.includes('list.hidden = terminal')) throw new Error('Normal delivery steps must be hidden for terminal states');
}
if (!fn.includes("order.counter_offer_status==='pending'")) throw new Error('Pending Admin counter-offer messaging is missing');
if (!css.includes('.customer-progress-steps[hidden]{display:none!important}')) throw new Error('Hidden progress steps must not be overridden by the grid layout');
console.log('Customer terminal delivery progress checks passed.');
