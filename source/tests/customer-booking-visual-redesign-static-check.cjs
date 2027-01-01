const fs=require('node:fs');
const html=fs.readFileSync('source/public/customer.html','utf8');
const css=fs.readFileSync('source/public/customer-booking-redesign.css','utf8');
const wizard=fs.readFileSync('source/public/booking-wizard.js','utf8');
for(const token of ['customer-booking-redesign.css?v=customer-booking-visual-redesign-20270101-v1','customer-booking-submission-confirmation-20270101-v1']) {
 if(!html.includes(token)) throw new Error('Customer booking asset cache reference missing: '+token);
}
for(const token of ['#delivery-map-stage','.swift-location-sheet','.booking-wizard-progress','.booking-step .vehicles','.vehicle:has(input:checked)','#cargo-estimator','.booking-wizard-controls','prefers-reduced-motion']) {
 if(!css.includes(token)) throw new Error('Booking redesign selector missing: '+token);
}
for(const token of ["{title:'Confirm pickup & drop-off'","{title:'Items & vehicle'","{title:'More options & payment'","{title:'Review & book'","move(mapStage,0)","[recipient,parcel,vehicle,vehicleNote,calculate,pricingNote,quote].forEach(node=>move(node,1))"]) {
 if(!wizard.includes(token)) throw new Error('Existing four-step booking flow changed or missing: '+token);
}
if(!css.includes('background:#071321')||!css.includes('#d7dee6')) throw new Error('Deep navy and silver visual palette missing');
if(css.includes('#42d7ff')||css.includes('#00aaff')) throw new Error('Bright blue highlight palette must not be reintroduced');
console.log('Customer booking visual redesign checks passed.');
