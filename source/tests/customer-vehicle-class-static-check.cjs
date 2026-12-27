const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('public/customer.html');
const customer=read('public/customer.js');
const portal=read('supabase/functions/customer-portal/index.ts');
const offers=read('supabase/functions/dispatch-offers/index.ts');

function check(condition,message){if(!condition)throw new Error(message);}
function cardFor(value){const match=html.match(new RegExp('<label class="vehicle[^"]*"[^>]*>[\\s\\S]*?<input type="radio" name="vehicle" value="'+value+'"[\\s\\S]*?</label>'));return match?.[0]||'';}
const bakkie=cardFor('one_ton_bakkie');
const fourTon=cardFor('closed_truck');
const eightTon=cardFor('freight_truck');
check(!html.includes('name="vehicle" value="light_commercial"') && !html.includes('<strong>Mini-Van</strong>'),'Mini-Van must not be offered in the Customer vehicle selector.');
check(bakkie.includes('Bakkie — Single Cab / Super Cab / Extended Cab'),'Bakkie must offer Single Cab and Extended Cab variants.');
check(bakkie.includes('Up to 1,000 kg payload (model-dependent)'),'Bakkie must distinguish payload capacity from towing capacity.');
check(bakkie.includes('3,500 kg towing only on compatible models'),'Towing capacity must be qualified to compatible models.');
check(fourTon.includes('<strong>H1 / Closed Truck</strong>') && fourTon.includes('4-Ton · R599 first 5 km + R25/km thereafter'),'The selectable four-ton class and its displayed tariff must remain available.');
check(eightTon.includes('disabled') && eightTon.includes('8-Ton Freight Truck'),'Eight-ton selection must remain disabled while unavailable.');
check(portal.includes('light_commercial: { label: "Mini-Van / Light Commercial", capacity: 600'),'Mini-Van must map to the backend light-commercial tariff.');
check(portal.includes('one_ton_bakkie: { label: "1-Ton Bakkie / Panel Van", capacity: 1000'),'Bakkie must map to the distinct one-ton tariff class.');
check(portal.includes('const approachRate = load.vehicleClass === "motorbike" ? 5 : (load.vehicleClass === "light_commercial" || load.vehicleClass === "one_ton_bakkie") ? 8 : 0;'),'One-ton Bakkies must retain the existing van/light-commercial pickup-approach rate.');
check(portal.includes('["motorbike","light_commercial","one_ton_bakkie"].includes(String(quote.load?.vehicleClass))'),'One-ton Bakkie pickup-driver matches must retain the quote freshness check.');
check(portal.includes('selectedClass === "freight_truck"'),'Backend must reject the currently unavailable eight-ton class.');
check(customer.includes('selected_vehicle:form.querySelector(\'[name=vehicle]:checked\')?.value'),'Customer quote requests must submit the selected vehicle class.');
check(portal.includes('vehicle: load.vehicle') && portal.includes('vehicleClass: load.vehicleClass'),'Quote records and responses must retain the resolved vehicle class.');
check(offers.includes('v.includes("bakkie")||v.includes("van")||v.includes("panel")'),'Dispatch matching must recognise both Bakkie and Mini-Van drivers.');

const bookingCss=read('public/booking-wizard.css');
check(bookingCss.includes('.vehicle-3d-art img') && bookingCss.includes('object-fit:contain'),'Customer vehicle selector must fit individual artwork images without cropping.');
check(bookingCss.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'),'Customer mobile vehicle selector must retain its 2×2 card layout.');
console.log('Customer vehicle class, tariff, dispatch mapping and artwork-layout checks passed.');
