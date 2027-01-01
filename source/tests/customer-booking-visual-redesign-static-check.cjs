const fs=require('node:fs');
const html=fs.readFileSync('source/public/customer.html','utf8');
const css=fs.readFileSync('source/public/customer-booking-redesign.css','utf8');
const wizard=fs.readFileSync('source/public/booking-wizard.js','utf8');
const vehicles=html;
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
if(!vehicles.includes('<strong>Bakkie</strong>')||!vehicles.includes('<strong>SA Van</strong>')) throw new Error('Bakkie and SA Van must remain separate vehicle choices');
if(!vehicles.includes('<strong>4-Ton Closed Truck</strong>')||vehicles.includes('H1 / Closed Truck')) throw new Error('4-ton vehicle class must use the approved customer-facing label');
if(!vehicles.includes('Coming Soon · No eligible 8-ton Driver yet')) throw new Error('8-ton truck must remain unavailable until eligible supply exists');
console.log('Customer booking visual redesign checks passed.');
