const fs = require('node:fs');
const js = fs.readFileSync('source/public/customer.js','utf8');
const css = fs.readFileSync('source/public/customer-bookings.css','utf8');
const html = fs.readFileSync('source/public/customer.html','utf8');
const start = js.indexOf('function showBookingSubmissionConfirmation(order, counterSelected)');
const end = js.indexOf('\nfunction showDriverAcceptedPaymentPrompt(order)',start);
if(start<0||end<0)throw new Error('Booking submission confirmation function missing');
const fn=js.slice(start,end);
for(const text of ['Booking request received','Booking reference · ','Your counter-offer has been sent to SwiftHaul Admin','No payment has been taken with this submission.','View my booking']) {
  if(!fn.includes(text))throw new Error('Missing confirmation content: '+text);
}
if(!fn.includes("card?.scrollIntoView")||!fn.includes("node.dataset.waybill===String(order.waybill)"))throw new Error('Confirmation must link to the saved booking by reference');
if(!js.includes('showBookingSubmissionConfirmation(result.order,counterSelected)'))throw new Error('Successful booking response must show confirmation');
if(!js.includes("action:'book'"))throw new Error('Explicit booking submit API action must remain');
if(!css.includes('.booking-submission-confirmation::backdrop'))throw new Error('Confirmation dialog styling missing');
if(!html.includes('customer-booking-submission-confirmation-20270101-v1'))throw new Error('Customer JS must be cache-busted');
console.log('Customer booking submission confirmation checks passed.');
