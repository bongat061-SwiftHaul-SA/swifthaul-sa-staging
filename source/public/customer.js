const form = document.getElementById('booking-form');
const message = document.getElementById('message');
const container = document.getElementById('ordersContainer');
let currentQuote = null;
let currentVoucherPreview = null;
let customerReferralCode = '';
let waitForCloserDriver = false;
let quoteRequest;
let quoteMap;
let accountEpoch = 0;
let bookingBusy = false;
let walletAvailableCents = 0;
const cashPreferenceApplying = new Set();
let knownCustomerOrderStates = new Map();
let customerChatSeenByWaybill = new Map();
let customerChatPollRunning = false;
let firstCustomerOrderLoad = true;
const quoteStatus = document.getElementById('quote-status');
const calculateButton = document.getElementById('calculate-route');
const localTime=value=>new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})+' SAST';
const km = value => (Number(value)/1000).toLocaleString('en-ZA',{maximumFractionDigits:6});
function updateBookButton() {
  const canSubmit = ready && !bookingBusy && !!currentQuote &&
    new Date(currentQuote.expires_at).getTime() > Date.now() &&
    (Number(currentQuote.pickupApproach?.fee || 0) <= 0 || document.getElementById('pickup-approach-approval')?.checked === true) &&
    document.body.dataset.guestPreview !== 'true';
  const counterSelected = document.getElementById('make-counter-offer')?.checked === true &&
    !document.getElementById('make-counter-offer')?.disabled &&
    form.elements.payment_method.value === 'dispatch';
  const normalButton = document.getElementById('submit');
  const counterButton = document.getElementById('submit-counter-offer');
  normalButton.hidden = counterSelected;
  normalButton.disabled = !canSubmit || counterSelected;
  counterButton.hidden = !counterSelected;
  counterButton.disabled = !canSubmit || !form.elements.counter_offer.checkValidity();
}
function resetQuote() {
  quoteRequest?.abort();quoteRequest=null;currentQuote=null;currentVoucherPreview=null;
  updatePaymentOptions();
  if (quoteMap) {quoteMap.stop();quoteMap.remove();quoteMap=null;}
  window.swiftHaulShowNearbyDrivers?.([]);
  const nearbySummary=document.getElementById('nearby-driver-summary');if(nearbySummary)nearbySummary.textContent='';
  document.getElementById('quote-result').hidden=true;
  const approachBox=document.getElementById('pickup-approach-box');if(approachBox)approachBox.hidden=true;
  const approachApproval=document.getElementById('pickup-approach-approval');if(approachApproval)approachApproval.checked=false;
  waitForCloserDriver=false;
  document.getElementById('quote-map').hidden=true;
  document.getElementById('quote-locations').textContent='';
  document.getElementById('quote-directions').removeAttribute('href');
  document.getElementById('priceBadge').textContent='Calculate fare';
  calculateButton.disabled=document.body.dataset.guestPreview==='true';
  quoteStatus.textContent='Enter both addresses and calculate the route to get your fare.';
  updateBookButton();
}
const mass=value=>Number(value).toLocaleString('en-ZA',{maximumFractionDigits:3});
const money = value => `R${Number(value).toFixed(2)}`;
function renderVoucherPricing(preview) {
  currentVoucherPreview=preview||null;
  if(!currentQuote)return;
  const originalTotal=Number(currentQuote.customerTotalCents||0);
  const total=preview?Number(preview.customer_total_cents||0):originalTotal;
  const discount=preview?Number(preview.discount_cents||0):0;
  document.getElementById('quote-price').textContent=money(total/100);
  document.getElementById('fare-total').textContent=money(total/100);
  document.getElementById('priceBadge').textContent=money(total/100);
  let row=document.getElementById('fare-voucher-discount-row');
  if(!row){
    row=document.createElement('div');row.id='fare-voucher-discount-row';row.className='fare-row';
    row.innerHTML='<span>Dash Rewards voucher discount</span><strong id="fare-voucher-discount">—</strong>';
    const totalRow=document.getElementById('fare-total')?.closest('.fare-row');
    if(totalRow)totalRow.before(row);
  }
  row.hidden=!preview;
  const amount=document.getElementById('fare-voucher-discount');
  if(amount)amount.textContent=preview?'−'+money(discount/100):'—';
}
async function customerApi(method, body) {
  const client = window.swiftHaulSupabase;
  if (!client) throw new Error('Customer sign-in connection is unavailable. Reload the page.');
  const { data, error } = await client.functions.invoke('customer-portal', { method, ...(body ? { body } : {}) });
  if (error) {
    let serverError = data?.error || '';
    try {
      const response = error.context;
      if (!serverError && response && typeof response.clone === 'function') {
        const payload = await response.clone().json();
        serverError = typeof payload?.error === 'string' ? payload.error : '';
      }
    } catch {}
    const messages = {
      voucher_invalid_already_used_or_not_redeemed: 'This Dash Rewards voucher has already been used or is no longer available. It cannot be applied to another booking.',
      voucher_requires_quote_of_at_least_R200: 'Dash Rewards vouchers can only be used on delivery quotes of R200 or more.',
      voucher_not_available_with_wallet_payment_yet: 'Dash Rewards vouchers cannot currently be combined with wallet payment. Choose Cash or another available payment method.',
      voucher_invalid_already_used_or_not_redeemed: 'This Dash Rewards voucher is not redeemed, has already been used, or is unavailable.',
      voucher_requires_quote_of_at_least_R200: 'Dash Rewards vouchers require a delivery fare of at least R200.',
      voucher_not_applicable: 'This voucher cannot be applied to this quote.'
    };
    throw new Error(messages[serverError] || serverError || error.message || 'Customer service is unavailable.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
let ready = false;
let loadVersion = 0;
let bookingDraftTimer = null;
let restoringBookingDraft = false;
let bookingDraftStep = 0;
let bookingDraftStatus = null;
function draftFields() {
  const values = {};
  for (const field of form.querySelectorAll("[name]")) {
    const name = field.name;
    if (!name || ["terms_accepted","terms_conditions_accepted","terms_version","booking_terms_accepted","quote_id","voucher_code","counter_offer"].includes(name)) continue;
    if (field.type === "radio") { if (field.checked) values[name] = field.value; continue; }
    if (field.type === "checkbox") { values[name] = field.checked; continue; }
    if (field.type === "hidden" && !["pickup_latitude","pickup_longitude","pickup_plus_code","pickup_geohash","dropoff_latitude","dropoff_longitude","dropoff_plus_code","dropoff_geohash","preset_items","payment_preference"].includes(name)) continue;
    if (typeof field.value === "string" && field.value.length <= 1000) values[name] = field.value;
  }
  values.schedule_later = document.getElementById("schedule-later")?.checked === true;
  values.request_return = document.getElementById("request-return")?.checked === true;
  return values;
}
function setDraftStatus(text) {
  if (!bookingDraftStatus) {
    bookingDraftStatus = document.createElement("p");
    bookingDraftStatus.className = "booking-draft-status";
    bookingDraftStatus.setAttribute("role", "status");
    bookingDraftStatus.setAttribute("aria-live", "polite");
    form.querySelector(".booking-wizard-header")?.append(bookingDraftStatus);
  }
  if (bookingDraftStatus) bookingDraftStatus.textContent = text;
}
async function saveBookingDraft() {
  if (restoringBookingDraft || !ready || document.body.dataset.guestPreview === "true") return;
  const draft = draftFields();
  const hasContent = Object.entries(draft).some(([key,value]) => !["schedule_later","request_return"].includes(key) && value !== "" && value !== false && value != null);
  if (!hasContent) return;
  try {
    await customerApi("POST", { action: "draft_save", draft, wizard_step: bookingDraftStep });
    setDraftStatus("Draft saved · "+new Date().toLocaleTimeString("en-ZA",{hour:"2-digit",minute:"2-digit"}));
  } catch (error) {
    setDraftStatus("Draft not synced · "+(error?.message || "Check your connection"));
  }
}
function queueBookingDraftSave() {
  if (restoringBookingDraft || !ready || document.body.dataset.guestPreview === "true") return;
  clearTimeout(bookingDraftTimer);
  setDraftStatus("Saving draft…");
  bookingDraftTimer = setTimeout(saveBookingDraft, 850);
}
async function restoreBookingDraft() {
  if (!ready || document.body.dataset.guestPreview === "true") return;
  try {
    const result = await customerApi("POST", { action: "draft_get" });
    if (!result?.draft || typeof result.draft !== "object") return;
    restoringBookingDraft = true;
    for (const [name,value] of Object.entries(result.draft)) {
      if (name === "schedule_later" || name === "request_return") {
        const control = document.getElementById(name === "schedule_later" ? "schedule-later" : "request-return");
        if (control) control.checked = value === true;
        continue;
      }
      const fields = [...form.elements].filter(field => field.name === name);
      for (const field of fields) {
        if (field.type === "radio") field.checked = field.value === String(value);
        else if (field.type === "checkbox") field.checked = value === true;
        else field.value = String(value ?? "");
      }
    }
    bookingDraftStep = Math.max(0,Math.min(3,Number(result.wizard_step)||0));
    form.dispatchEvent(new Event("input",{bubbles:true}));
    form.dispatchEvent(new Event("change",{bubbles:true}));
    document.dispatchEvent(new CustomEvent("swifthaul:restore-booking-draft",{detail:{step:bookingDraftStep}}));
    toggleBookingOptions();
    resetQuote();
    setDraftStatus("Draft restored · recalculate your route and fare before booking");
  } catch (error) {
    setDraftStatus("Saved draft could not be restored. Please retry when connected.");
  } finally {
    restoringBookingDraft = false;
  }
}
async function deleteBookingDraft() {
  clearTimeout(bookingDraftTimer);
  try { await customerApi("POST",{action:"draft_delete"}); } catch (error) { console.warn("Booking draft cleanup failed",error); }
}
form.addEventListener("input",queueBookingDraftSave);
form.addEventListener("change",queueBookingDraftSave);
document.addEventListener("swifthaul:booking-step-change",event => {
  bookingDraftStep = Math.max(0,Math.min(3,Number(event.detail?.step)||0));
  queueBookingDraftSave();
});
document.addEventListener("account-ready",restoreBookingDraft);

let liveTrackingRefreshPending = false;
document.addEventListener('swifthaul:live-tracking-ended',()=>{
  if(liveTrackingRefreshPending){liveTrackingRefreshPending=false;loadOrders(true);}
});
let refundRequestsByWaybill = new Map();
const report = (text, error = false) => { message.textContent = text; message.classList.toggle('error', error); };
function notifyCustomer(text) {
  const banner=document.getElementById('customer-alert-banner');
  const label=banner?.querySelector('[data-customer-alert-text]');
  if(!banner||!label)return;
  label.textContent=text;
  banner.hidden=false;
  banner.classList.remove('is-flashing');
  void banner.offsetWidth;
  banner.classList.add('is-flashing');
  try {
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(Audio){const context=new Audio();const oscillator=context.createOscillator();const gain=context.createGain();oscillator.type='sine';oscillator.frequency.value=880;gain.gain.setValueAtTime(0.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(0.12,context.currentTime+0.025);gain.gain.exponentialRampToValueAtTime(0.0001,context.currentTime+0.22);oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+0.24);oscillator.onended=()=>context.close();}
  } catch {}
}
async function observeCustomerChatMessages(orders) {
  if(customerChatPollRunning || document.body.dataset.guestPreview === 'true') return;
  const client=window.swiftHaulSupabase;
  if(!client) return;
  customerChatPollRunning=true;
  try {
    const active=(orders||[]).filter(order=>order.tracking_code && !order.refunded_at &&
      !['cancelled','failed'].includes(String(order.status||'').toLowerCase()));
    for(const order of active.slice(0,20)) {
      try {
        const {data,error}=await client.functions.invoke('order-chat',{body:{
          action:'list',order_id:order.waybill,tracking_code:order.tracking_code
        }});
        if(error || data?.error || !Array.isArray(data?.messages)) continue;
        const messages=data.messages;
        const latest=messages[messages.length-1];
        if(!latest) continue;
        const previous=customerChatSeenByWaybill.get(order.waybill);
        const incoming=messages.filter(item=>['admin','driver'].includes(String(item.sender_role)) &&
          item.id!==previous && (previous ? Date.parse(item.created_at)>=Date.parse(messages.find(m=>m.id===previous)?.created_at||0) : item.is_read===false));
        if(incoming.length) {
          const newest=incoming[incoming.length-1];
          const sender=String(newest.sender_role)==='admin'?'SwiftHaul Admin':'Your driver';
          const preview=String(newest.message_text||'').trim().slice(0,180);
          window.dispatchEvent(new CustomEvent('swifthaul:customer-message',{detail:{
            kind:'customer_message',title:'New message from '+sender,
            body:preview || 'You have a new delivery message for booking '+order.waybill+'.',
            url:'#ordersContainer',waybill:order.waybill
          }}));
          notifyCustomer('New message from '+sender+' · '+order.waybill);
        }
        customerChatSeenByWaybill.set(order.waybill,latest.id);
      } catch(error) { console.warn('Customer delivery message check unavailable',error); }
    }
  } finally { customerChatPollRunning=false; }
}
function showBookingSubmissionConfirmation(order, counterSelected) {
  const existing=document.getElementById('booking-submission-confirmation');
  existing?.remove();
  const dialog=document.createElement('dialog');
  dialog.id='booking-submission-confirmation';
  dialog.className='booking-submission-confirmation';
  dialog.setAttribute('aria-labelledby','booking-submission-confirmation-title');
  const mark=document.createElement('span');
  mark.className='booking-submission-confirmation-mark';
  mark.setAttribute('aria-hidden','true');
  mark.textContent='✓';
  const title=document.createElement('h2');
  title.id='booking-submission-confirmation-title';
  title.textContent='Booking request received';
  const reference=document.createElement('p');
  reference.className='booking-submission-reference';
  reference.textContent='Booking reference · '+String(order.waybill||'Pending reference');
  const summary=document.createElement('p');
  summary.textContent=counterSelected
    ?'Your counter-offer has been sent to SwiftHaul Admin. The original fare remains in effect until the offer is accepted.'
    :'Your booking has been submitted. SwiftHaul Admin will review the request and arrange a driver.';
  const next=document.createElement('ol');
  next.className='booking-submission-next-steps';
  const steps=counterSelected
    ?['SwiftHaul Admin reviews your counter-offer.','After the decision, dispatch can arrange a driver.','Payment is actioned only after driver acceptance.']
    :['SwiftHaul Admin reviews your booking.','Dispatch arranges an eligible driver.','After the driver accepts, follow the payment instructions in your booking.'];
  steps.forEach(label=>{const item=document.createElement('li');item.textContent=label;next.append(item);});
  const note=document.createElement('p');
  note.className='booking-submission-note';
  note.textContent='No payment has been taken with this submission. Your saved booking and its current status are available in My Deliveries.';
  const actions=document.createElement('div');
  actions.className='booking-submission-actions';
  const view=document.createElement('button');
  view.type='button';view.className='primary';view.textContent='View my booking';
  view.addEventListener('click',()=>{
    dialog.close();dialog.remove();
    const card=[...container.querySelectorAll('.order')].find(node=>node.dataset.waybill===String(order.waybill));
    card?.scrollIntoView({behavior:'smooth',block:'center'});
    card?.focus?.({preventScroll:true});
  });
  actions.append(view);
  dialog.append(mark,title,reference,summary,next,note,actions);
  document.body.append(dialog);
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function showDriverAcceptedPaymentPrompt(order) {
  if (!order || order.paid_at || order.refunded_at || order.payment_method === 'cash' || order.load?.paymentPreference === 'cash') return;
  if (document.getElementById('driver-accepted-payment-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'driver-accepted-payment-dialog';
  dialog.className = 'driver-accepted-payment-dialog';
  dialog.setAttribute('aria-labelledby','driver-accepted-payment-title');
  const driverName = String(order.driver_details?.name || 'Your SwiftHaul driver').trim();
  const title = document.createElement('h2');
  title.id = 'driver-accepted-payment-title';
  title.textContent = 'Your driver accepted';
  const message = document.createElement('p');
  message.textContent = driverName + ' has accepted booking ' + order.waybill + '. Your booking is ready for payment.';
  const note = document.createElement('p');
  note.className = 'driver-accepted-payment-note';
  note.textContent = 'Paystack must be confirmed before pickup. If you choose cash, pay the full displayed total when the driver arrives. The driver records a signed cash receipt before collecting your parcel.';
  const actions = document.createElement('div');
  actions.className = 'driver-accepted-payment-actions';
  const review = document.createElement('button');
  review.type = 'button';
  review.className = 'primary';
  review.textContent = 'Review payment';
  review.addEventListener('click', () => {
    dialog.close();
    dialog.remove();
    window.dispatchEvent(new CustomEvent('swifthaul:open-booking',{detail:{waybill:order.waybill}}));
  });
  const later = document.createElement('button');
  later.type = 'button';
  later.textContent = 'Not now';
  later.addEventListener('click', () => { dialog.close(); dialog.remove(); });
  actions.append(review,later);
  dialog.append(title,message,note,actions);
  document.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open','');
}
function observeCustomerOrderUpdates(orders) {
  const next=new Map();
  for(const order of orders||[]){
    const previous=knownCustomerOrderStates.get(order.waybill);
    const status=String(order.status||'').toLowerCase();
    const assigned=Boolean(order.assigned_driver)||['assigned','accepted','picked_up','in_transit'].includes(status);
    const accepted=status==='accepted'||['picked_up','in_transit','delivered'].includes(status);
    const approved=['approved','admin_approved','booking_approved','confirmed'].includes(status);
    const offerStatus=String(order.counter_offer_status||'').toLowerCase();
    if(!firstCustomerOrderLoad&&previous){
      if(!previous.approved&&approved){
        notifyCustomer('Your booking '+order.waybill+' has been approved.');
        window.dispatchEvent(new CustomEvent('swifthaul:dash-notification',{detail:{kind:'booking_approved',title:'Your booking has been approved',body:'Booking '+order.waybill+' is approved. Open your booking to view the details.',url:'#ordersContainer'}}));
      }else if(!previous.assigned&&assigned){
        notifyCustomer('A driver has been found for delivery '+order.waybill+'.');
        window.dispatchEvent(new CustomEvent('swifthaul:dash-notification',{detail:{kind:'driver_assigned',title:'A driver has been found',body:'A driver has been assigned to delivery '+order.waybill+'. Open your booking to view the details.',url:'#ordersContainer'}}));
      }
      if(!previous.accepted&&accepted&&status==='accepted'){
        notifyCustomer('Your driver accepted delivery '+order.waybill+'. Please choose Paystack or cash to continue.');
        window.dispatchEvent(new CustomEvent('swifthaul:dash-notification',{detail:{kind:'driver_accepted',title:'Your driver accepted the delivery',body:'Choose Paystack or cash in your booking to continue.',url:'#ordersContainer',waybill:order.waybill}}));
        showDriverAcceptedPaymentPrompt(order);
      }
      if(previous.offerStatus!=='accepted'&&offerStatus==='accepted')notifyCustomer('Your counter-offer for delivery '+order.waybill+' has been accepted. SwiftHaul Admin can now continue with driver assignment.');
      if(previous.offerStatus==='pending'&&offerStatus==='rejected')notifyCustomer('Your counter-offer for delivery '+order.waybill+' was not accepted. Your original quoted fare remains in effect.');
    }
    next.set(order.waybill,{assigned,accepted,approved,offerStatus});
  }
  knownCustomerOrderStates=next;
  firstCustomerOrderLoad=false;
}
document.getElementById('customer-alert-banner')?.querySelector('[data-customer-alert-dismiss]')?.addEventListener('click',()=>{const banner=document.getElementById('customer-alert-banner');banner.hidden=true;banner.classList.remove('is-flashing');});
form.addEventListener('input', event => {if(['pickup','dropoff'].includes(event.target.name)){for(const suffix of ['latitude','longitude']){const hidden=form.elements.namedItem(event.target.name+'_'+suffix);if(hidden)hidden.value='';}const picker=event.target.nextElementSibling;if(picker?.matches('button'))picker.textContent='Pick / copy pin';}if (['pickup','dropoff'].includes(event.target.name)) resetQuote();});
form.addEventListener('change', event => {if (event.target.name==='vehicle') resetQuote();});
function whatsapp(order) {
  const text = `*SWIFTHAUL SA DISPATCH*
*Order:* ${order.waybill}
*Pickup:* ${order.pickup}
*Drop:* ${order.dropoff}
*Recipient & notes:* ${order.recipient}
*Vehicle:* ${order.load?.truckClass || order.vehicle.toUpperCase()}${order.load ? '\n*Estimated payload:* '+mass(order.load.chargeable)+' kg\n*Distance charge:* '+money(order.distance_fee) : ''}
*Delivery fare:* ${money(order.price)}
${Number(order.voucher_discount_cents||0)>0?'*Dash Rewards discount (SwiftHaul-funded):* −'+money(Number(order.voucher_discount_cents)/100)+'\n':''}${Number(order.platform_fee_cents||0)>0?'*SwiftHaul platform fee:* '+money(Number(order.platform_fee_cents)/100)+'\n':''}*Customer total due:* ${money(Number(order.customer_total_cents??Math.round(Number(order.price)*100))/100)}
*Payment:* ${order.paid_at?'Confirmed via '+order.payment_source:order.payment_source==='pay_later'?'Pay later':order.payment_method==='cash'?'Cash selected':order.load?.paymentPreference==='cash'?'Cash preference saved · applies after driver acceptance':'Paystack preference saved · payment after driver acceptance'}${order.counter_offer?'\n*Counteroffer:* '+money(order.counter_offer)+' · '+order.counter_offer_status:''}${order.scheduled_at?'\n*Scheduled pickup:* '+localTime(order.scheduled_at):''}${order.return_address?'\n*Return request (separate quote):* '+order.return_address:''}${order.return_at?'\n*Requested return:* '+localTime(order.return_at):''}`;
  return `https://wa.me/27615083880?text=${encodeURIComponent(text)}`;
}
function createCustomerDeliveryProgress(order) {
  const stages = ['Booking received','Driver assigned','Driver accepted','Picked up','On the way','Delivered'];
  const status = order.refunded_at ? 'refunded' : order.status;
  const terminal = ['refunded','failed','cancelled'].includes(status);
  const stageIndex = terminal ? -1 : (({pending:0,awaiting_assignment:0,assigned:1,accepted:2,picked_up:3,in_transit:4,delivered:5})[status] ?? (order.completed_at ? 5 : 0));
  const progress = document.createElement('section');
  progress.className = 'customer-delivery-progress' + (terminal ? ' is-terminal' : '');
  progress.setAttribute('aria-label','Delivery progress');
  const heading = document.createElement('div');
  heading.className = 'customer-progress-heading';
  const title = document.createElement('strong');
  title.textContent = 'Delivery progress';
  const current = document.createElement('span');
  current.textContent = status === 'refunded' ? 'Refunded' : status === 'failed' ? 'Delivery issue' : status === 'cancelled' ? 'Cancelled' : stages[stageIndex];
  heading.append(title,current);
  const list = document.createElement('ol');
  list.className = 'customer-progress-steps';
  list.setAttribute('aria-label','Booking received, driver assigned, driver accepted, picked up, on the way, delivered');
  list.hidden = terminal;
  stages.forEach((label,index)=>{
    const item=document.createElement('li');
    item.className=index<stageIndex?'is-complete':index===stageIndex?'is-current':'';
    if(index===stageIndex)item.setAttribute('aria-current','step');
    const marker=document.createElement('span');marker.className='customer-progress-marker';marker.setAttribute('aria-hidden','true');
    const text=document.createElement('span');text.className='customer-progress-label';text.textContent=label;
    item.append(marker,text);list.append(item);
  });
  const note=document.createElement('p');
  note.className='customer-progress-note';
  note.textContent=status==='refunded'?'This booking has been refunded.'
    :status==='failed'?'Delivery could not be completed. Please use the request action below or contact dispatch.'
    :status==='cancelled'?'This booking has been cancelled.'
    :status==='delivered'||order.completed_at?'Delivery marked complete.'
    :status==='in_transit'?'Your parcel is on its way to the drop-off address.'
    :status==='picked_up'?'Your parcel has been picked up and is awaiting the journey to the destination.'
    :status==='accepted'?'Your driver has accepted. Payment choices are shown above; pickup is confirmed separately.'
    :status==='assigned'?'A driver has been assigned. Waiting for the driver to accept the delivery.'
    :order.counter_offer_status==='pending'?'Booking received. An Admin counter-offer decision is still pending.'
    :'Booking received. Dispatch is arranging a driver.';
  progress.append(heading,list,note);
  return progress;
}
function addOrder(order, prepend = false) {
  for (const existing of container.querySelectorAll('.order')) {if (existing.dataset.waybill===order.waybill) existing.remove();}
  const card = document.createElement('article'); card.className = 'order';
  card.dataset.deliveryStatus = order.status || ''; card.dataset.waybill=order.waybill; card.dataset.trackingCode=order.tracking_code||'';
  card.dataset.pickupLat=order.pickup_latitude ?? ''; card.dataset.pickupLng=order.pickup_longitude ?? ''; card.dataset.dropoffLat=order.dropoff_latitude ?? ''; card.dataset.dropoffLng=order.dropoff_longitude ?? '';
  const head = document.createElement('div'); head.className = 'order-head';
  const waybill = document.createElement('span'); waybill.className = 'waybill'; waybill.textContent = order.waybill;
  const status = document.createElement('span'); status.className = 'status';
  status.textContent = order.refunded_at ? 'REFUNDED' : order.completed_at ? 'COMPLETED'
    : order.status === 'pending' && order.counter_offer_status === 'pending' ? 'AWAITING ADMIN COUNTER-OFFER DECISION'
    : order.status === 'accepted' ? 'DRIVER ACCEPTED' : order.status === 'assigned' ? 'DRIVER ASSIGNED'
    : order.status === 'picked_up' ? 'PICKED UP' : order.status === 'in_transit' ? 'IN TRANSIT'
    : order.status === 'delivered' ? 'DELIVERED' : order.status === 'cancelled' ? 'CANCELLED'
    : order.status === 'failed' ? 'DELIVERY FAILED' : 'AWAITING DRIVER ASSIGNMENT';
  head.append(waybill, status);
  card.append(head);
  if(order.driver_details&&["accepted","picked_up","in_transit","delivered"].includes(String(order.status))){
    const driver=order.driver_details,driverCard=document.createElement("section");
    driverCard.className="customer-assigned-driver";
    const avatar=document.createElement("div");avatar.className="customer-assigned-driver-avatar";
    const initials=String(driver.name||"Driver").trim().split(" ").filter(Boolean).slice(0,2).map(part=>part[0]||"").join("").toUpperCase()||"D";
    if(driver.photo_url){
      const photo=document.createElement("img");photo.src=driver.photo_url;photo.alt=String(driver.name||"Driver")+" profile photo";
      photo.loading="lazy";photo.referrerPolicy="no-referrer";
      photo.addEventListener("error",()=>{photo.remove();avatar.textContent=initials;},{once:true});
      avatar.append(photo);
    }else avatar.textContent=initials;
    const info=document.createElement("div");info.className="customer-assigned-driver-info";
    const caption=document.createElement("span");caption.textContent="Your driver";
    const name=document.createElement("strong");name.textContent=String(driver.name||"Your SwiftHaul driver");
    const vehicle=document.createElement("span");vehicle.className="customer-assigned-driver-vehicle";
    const vehicleName=[driver.vehicle_make,driver.vehicle_model].filter(Boolean).join(" ");
    vehicle.textContent=[vehicleName,driver.vehicle_type].filter(Boolean).join(" · ")||"Vehicle details pending";
    info.append(caption,name,vehicle);driverCard.append(avatar,info);
    if(driver.vehicle_registration){
      const plate=document.createElement("span");plate.className="customer-driver-plate";
      plate.textContent=String(driver.vehicle_registration).toUpperCase();
      plate.setAttribute("aria-label","Vehicle registration");driverCard.append(plate);
    }
    card.append(driverCard);
  }
  card.append(createCustomerDeliveryProgress(order));
  const routeDetails=document.createElement('details');routeDetails.className='customer-order-details';
  const routeHeading=document.createElement('summary');routeHeading.textContent='Pickup & drop-off';
  routeDetails.append(routeHeading);
  const route = document.createElement('p'); route.className = 'route'; route.textContent = `${order.pickup} → ${order.dropoff}`;
  routeDetails.append(route);
  for (const [kind,label] of [['pickup','Pickup'],['dropoff','Drop-off']]) {
    const lat=order[kind+'_latitude'],lng=order[kind+'_longitude'];
    if (lat==null || lng==null) continue;
    // Keep exact coordinates inside the map URL only; never print raw latitude/longitude in the customer UI.
    const mapLink=document.createElement('a');
    mapLink.href='https://www.google.com/maps?q='+encodeURIComponent(lat+','+lng);
    mapLink.target='_blank';mapLink.rel='noopener noreferrer';
    mapLink.textContent='Open '+label.toLowerCase()+' pin in Maps ↗';
    routeDetails.append(mapLink);
  }
  const infoDetails=document.createElement('details');infoDetails.className='customer-order-details';
  const infoHeading=document.createElement('summary');infoHeading.textContent='Fare & parcel details';infoDetails.append(infoHeading);
  const meta = document.createElement('div'); meta.className = 'order-meta';
  const pin = document.createElement('span'); pin.textContent = `Recipient PIN: ${order.pin} · Share only after delivery`;
  const fee = document.createElement('span'); fee.textContent = `${order.load?.truckClass || order.vehicle.toUpperCase()} · ${money(order.price)}`;
  meta.append(pin, fee);infoDetails.append(meta);
  if(Number(order.platform_fee_cents||0)>0){const platform=document.createElement('span');platform.textContent='SwiftHaul platform fee: '+money(Number(order.platform_fee_cents)/100);meta.append(platform);}
  if(Number(order.voucher_discount_cents||0)>0){const discount=document.createElement('span');discount.textContent='Dash Rewards voucher '+String(order.voucher_code||'')+' · −'+money(Number(order.voucher_discount_cents)/100);meta.append(discount);}
  const payable=document.createElement('strong');payable.textContent='Customer total: '+money(Number(order.customer_total_cents??Math.round(Number(order.price)*100))/100);meta.append(payable);
  if (order.distance_meters != null) {const distance=document.createElement('span');distance.textContent=`${km(order.distance_meters)} km`;meta.append(distance);}
  if(order.assistance_requested){const handling=document.createElement('p');handling.textContent='Optional handling assistance requested · '+(Number(order.assistance_minutes)||0)+' minutes · '+money((Number(order.assistance_fee_cents)||0)/100)+' · '+String(order.assistance_status||'pending dispatch confirmation').replaceAll('_',' ');infoDetails.append(handling);}
  if(order.status==='accepted'&&!order.paid_at&&!order.refunded_at&&order.payment_method==='dispatch'&&order.load?.paymentPreference==='cash'&&!cashPreferenceApplying.has(order.waybill)){
    cashPreferenceApplying.add(order.waybill);
    customerApi('POST',{action:'select_cash',waybill:order.waybill}).then(()=>loadOrders()).catch(error=>report(error instanceof Error?error.message:'Unable to apply your saved cash preference.',true)).finally(()=>cashPreferenceApplying.delete(order.waybill));
  }
  const paymentInfo=document.createElement('p');
  paymentInfo.textContent=order.paid_at?'Payment confirmed · '+order.payment_source
    :order.payment_source==='pay_later'?'Pay later · repayment due in 7 days'
    :order.payment_source==='wallet'?'Paid from SwiftHaul wallet · Refund '+money((order.wallet_refund_used||0)/100)+' + promotional '+money((order.wallet_promo_used||0)/100)
    :order.status!=='accepted'?'Preferred method saved: '+(order.load?.paymentPreference==='cash'?'Cash':'Paystack')+'. Payment is only actioned after booking approval and driver acceptance.'
    :order.payment_method==='cash'?'Cash selected · payment remains due and unconfirmed.'
    :order.payment_method==='card'?'Paystack selected · waiting for payment confirmation.'
    :'Your driver accepted · choose Paystack or cash to continue.';
  const paymentDetails=document.createElement('details');paymentDetails.className='customer-order-details';
  const paymentHeading=document.createElement('summary');paymentHeading.textContent='Payment information';
  paymentDetails.append(paymentHeading,paymentInfo);
  if(order.counter_offer){const offer=document.createElement('p');const preview=order.load?.counterOfferPreview;offer.textContent=`Counteroffer: ${money(order.counter_offer)} · ${order.counter_offer_status}.${preview?' Proposed total incl. platform fee and VAT: '+money(Number(preview.customerTotalCents||0)/100)+'.':''} ${order.counter_offer_status==='pending'?'Original fare remains until Admin approval.':order.counter_offer_status==='accepted'?'Offer accepted.':'Original fare remains in effect.'}`;infoDetails.append(offer);}
  if(order.load?.customer_description){const items=document.createElement('p');items.textContent='Customer item description: '+order.load.customer_description;infoDetails.append(items);}
  if(order.load) {const weight=document.createElement('p');weight.textContent=order.load.freeMinutes!=null?`${order.load.truckClass || order.vehicle.toUpperCase()} · ${order.load.freeMinutes} minutes loading/offloading included`:`${order.load.truckClass || order.vehicle.toUpperCase()} · Original tariff booking`;infoDetails.append(weight);}
  if(order.scheduled_at) {const time=document.createElement('p');time.textContent='Requested pickup: '+localTime(order.scheduled_at)+' · Awaiting dispatch confirmation';infoDetails.append(time);}
  if(order.return_address) {const ret=document.createElement('p');ret.textContent='Return requested: '+order.return_address+(order.return_at?' · '+localTime(order.return_at):'')+' · Separate quote pending';infoDetails.append(ret);}
  const actions = document.createElement('div'); actions.className = 'order-actions';
  const pdf = document.createElement('button'); pdf.type = 'button'; pdf.textContent = 'Download PDF Invoice'; pdf.addEventListener('click', () => downloadPDF(order));
  const wa = document.createElement('a'); wa.href = whatsapp(order); wa.target = '_blank'; wa.rel = 'noopener noreferrer'; wa.textContent = 'Send WhatsApp';
  const track = document.createElement('button'); track.type = 'button'; track.className = 'track-delivery'; track.textContent = 'Track Delivery'; track.addEventListener('click', () => {
    if (document.body.dataset.guestPreview !== 'true') document.dispatchEvent(new CustomEvent('delivery-route', {detail:{waybill:order.waybill,pickup:order.pickup,dropoff:order.dropoff}}));
  });
  if(order.status==='accepted'&&!order.paid_at&&!order.refunded_at){
    if(order.payment_method==='cash'){
      const selected=document.createElement('p');selected.className='payment-choice-confirmed';
      selected.textContent='Cash selected. Please pay the full booking total when your driver arrives at pickup. Your parcel is collected only after the driver records a signed cash receipt.';
      actions.append(selected);
    }else if(order.payment_method==='dispatch'){
      const pay=document.createElement('button');pay.type='button';pay.textContent='Pay with Paystack';pay.addEventListener('click',()=>startPaystackPageCheckout(order,pay));
      actions.append(pay);
      if(Number(order.distance_meters)<12000){
        const cash=document.createElement('button');cash.type='button';cash.textContent='Choose cash';
        cash.addEventListener('click',async()=>{
          cash.disabled=true;report('Saving your cash payment choice…');
          try{
            await customerApi('POST',{action:'select_cash',waybill:order.waybill});
            await loadOrders();report('Cash selected for '+order.waybill+'. Payment remains due and unconfirmed.');
          }catch(error){report(error instanceof Error?error.message:'Unable to select cash payment.',true);cash.disabled=false;}
        });
        actions.append(cash);
      }
    }else if(order.payment_method==='card'){
      const pay=document.createElement('button');pay.type='button';pay.textContent='Continue Paystack payment';
      pay.addEventListener('click',()=>startPaystackPageCheckout(order,pay));
      actions.append(pay);
    }
  }
  const existingRefund = refundRequestsByWaybill.get(order.waybill);
  if (existingRefund) {
    const refundStatus=document.createElement('p');
    refundStatus.textContent='Cancellation/refund request: '+existingRefund.status.replaceAll('_',' ');
    infoDetails.append(refundStatus);
  } else if (!order.refunded_at && ['pending','assigned','accepted','failed','cancelled'].includes(order.status)) {
    const requestType=['pending','assigned','accepted'].includes(order.status)?'cancellation':'refund';
    const requestButton=document.createElement('button');requestButton.type='button';
    requestButton.textContent=requestType==='cancellation'?'Request cancellation':'Request refund';
    requestButton.addEventListener('click',async()=>{
      const reasonInput=document.createElement('input');reasonInput.type='text';reasonInput.maxLength=1000;
      reasonInput.placeholder='Reason for your request';reasonInput.setAttribute('aria-label','Reason for your request');
      const send=document.createElement('button');send.type='button';send.textContent='Submit request';
      const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Keep booking';
      const formBox=document.createElement('div');formBox.className='order-actions';formBox.append(reasonInput,send,cancel);
      requestButton.replaceWith(formBox);cancel.addEventListener('click',()=>formBox.replaceWith(requestButton));
      send.addEventListener('click',async()=>{
        if(reasonInput.value.trim().length<3){report('Please enter a reason of at least 3 characters.',true);return;}
        send.disabled=true;report('Submitting your request…');
        try{const result=await customerApi('POST',{action:'refund_request',waybill:order.waybill,request_type:requestType,reason:reasonInput.value.trim()});
          if(result.request)refundRequestsByWaybill.set(order.waybill,result.request);
          await loadOrders();report('Your request has been submitted.');
        }catch(error){report(error instanceof Error?error.message:'Unable to submit request.',true);send.disabled=false;}
      });
    });infoDetails.append(requestButton);
  }
  actions.append(track);
  const moreActions=document.createElement('details');moreActions.className='customer-order-details customer-order-actions-details';
  const moreActionsHeading=document.createElement('summary');moreActionsHeading.textContent='More actions';
  const secondaryActions=document.createElement('div');secondaryActions.className='order-actions-secondary';
  secondaryActions.append(pdf,wa);moreActions.append(moreActionsHeading,secondaryActions);
  actions.append(moreActions);
  card.append(paymentDetails,routeDetails,infoDetails,actions);
  if (prepend) container.prepend(card); else container.append(card);
}

async function reviewPaystackInvoice(order, checkout) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'customer-payment-invoice-dialog';
    dialog.setAttribute('aria-labelledby', 'customer-payment-invoice-title');
    dialog.style.cssText = 'width:min(92vw,520px);max-height:86vh;overflow:auto;border:1px solid #59616d;border-radius:18px;padding:22px;background:#11161d;color:#f4f6f8;box-shadow:0 24px 80px #000b;';
    const heading = document.createElement('h2');
    heading.id = 'customer-payment-invoice-title';
    heading.textContent = 'Review invoice & payment';
    heading.style.cssText = 'margin:0 0 8px;font-size:1.25rem;';
    const intro = document.createElement('p');
    intro.textContent = 'Please check the booking and amount before continuing to Paystack.';
    intro.style.cssText = 'color:#c0c7d1;line-height:1.5;';
    const details = document.createElement('div');
    details.style.cssText = 'display:grid;gap:10px;margin:18px 0;';
    const row = (label, value, strong = false) => {
      const line = document.createElement('div');
      line.style.cssText = 'display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid #303844;';
      const key = document.createElement('span'); key.textContent = label; key.style.color = '#aeb7c3';
      const val = document.createElement(strong ? 'strong' : 'span');
      val.textContent = value; val.style.textAlign = 'right'; val.style.overflowWrap = 'anywhere';
      line.append(key, val); details.append(line);
    };
    row('Invoice / waybill', String(order.waybill || '—'));
    row('Pickup', String(order.pickup || '—'));
    row('Drop-off', String(order.dropoff || '—'));
    row('Vehicle', String(order.vehicle || '—').toUpperCase());
    row('Agreed booking total', money(Number(checkout.amount_cents) / 100), true);
    row('Billing reference', String(checkout.reference || '—'));
    row('Payment method', 'Paystack · secure checkout');
    const note = document.createElement('p');
    note.textContent = 'Your booking is marked as paid only after SwiftHaul verifies the payment with Paystack. Returning from checkout alone does not confirm payment.';
    note.style.cssText = 'font-size:.88rem;line-height:1.5;color:#c0c7d1;background:#1b2430;padding:12px;border-radius:10px;';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:18px;';
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = 'Cancel';
    cancel.style.cssText = 'padding:12px 18px;border:1px solid #697382;border-radius:10px;background:transparent;color:#f4f6f8;font:inherit;';
    const proceed = document.createElement('button');
    proceed.type = 'button'; proceed.textContent = 'Continue to Paystack';
    proceed.style.cssText = 'padding:12px 18px;border:1px solid #c4ccd5;border-radius:10px;background:#c4ccd5;color:#10151b;font-weight:700;font:inherit;';
    actions.append(cancel, proceed);
    dialog.append(heading, intro, details, note, actions);
    document.body.append(dialog);
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      try { if (dialog.open) dialog.close(); } catch {}
      dialog.remove();
      resolve(value);
    };
    cancel.addEventListener('click', () => finish(false));
    proceed.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  });
}

async function startPaystackPageCheckout(order, button) {
  button.disabled = true; report('Preparing your secure Paystack checkout…');
  try {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error('Customer sign-in connection is unavailable.');
    const { data, error } = await client.functions.invoke('paystack-payment-initialize', { body: { waybill: order.waybill } });
    if (data?.payment_confirmed === true) {
      await loadOrders();
      report('Your Paystack payment is already confirmed. Your booking has been refreshed.');
      return;
    }
    if (error || !data || data.error) {
      const recoveryMessages = {
        existing_paystack_payment_is_still_processing_do_not_start_another_payment: 'Paystack still reports the previous payment as processing. No new charge was started. Please wait a few minutes and try again.',
        existing_paystack_payment_could_not_be_verified_retry_later: 'We could not verify the previous Paystack attempt safely. No new charge was started. Please try again shortly.',
        payment_verified_but_booking_confirmation_needs_retry: 'Paystack reports a successful payment, but SwiftHaul could not finish updating the booking. Please retry shortly; do not pay again.',
        payment_already_confirmed_refresh_bookings: 'Your payment is already confirmed. Refresh your bookings.',
        payment_verified_booking_state_changed_refresh_bookings: 'Paystack reports a successful payment. Refresh your bookings before taking another action.'
      };
      throw new Error(recoveryMessages[data?.error] || data?.error || error?.message || 'Unable to prepare Paystack checkout.');
    }
    if (data.provider !== 'paystack' || data.currency !== 'ZAR' || data.mode !== 'sandbox' ||
        typeof data.authorization_url !== 'string' || !data.authorization_url.startsWith('https://checkout.paystack.com/')) {
      throw new Error('Paystack returned an invalid sandbox checkout response.');
    }
    const approved = await reviewPaystackInvoice(order, data);
    if (!approved) {
      report('Invoice review cancelled. You have not completed a payment; reopen the invoice when you are ready.');
      button.disabled = false;
      return;
    }
    report('Opening secure Paystack checkout for ' + order.waybill + ' · ' +
      money(Number(data.amount_cents) / 100) + '. Your booking updates only after Paystack verifies payment.');
    window.location.assign(data.authorization_url);
  } catch (error) {
    report(error instanceof Error ? error.message : 'Unable to start Paystack checkout.', true);
    button.disabled = false;
  }
}

async function startPayFastCheckout(order, button) {
  button.disabled = true; report('Preparing secure PayFast sandbox checkout…');
  try {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error('Customer sign-in connection is unavailable.');
    const { data, error } = await client.functions.invoke('payfast-checkout', { body: { action: 'checkout', waybill: order.waybill } });
    if (error || !data || data.error) throw new Error(data?.error || error?.message || 'Unable to prepare PayFast checkout.');
    if (data.process_url !== 'https://sandbox.payfast.co.za/eng/process' || data.mode !== 'sandbox' || !data.fields || typeof data.fields !== 'object')
      throw new Error('PayFast returned an invalid sandbox checkout response.');
    const checkout = document.createElement('form');
    checkout.method = 'POST'; checkout.action = data.process_url; checkout.acceptCharset = 'UTF-8'; checkout.hidden = true;
    for (const [name,value] of Object.entries(data.fields)) {
      if (typeof value !== 'string' || value.length > 2000) throw new Error('Invalid PayFast checkout field.');
      const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; checkout.append(input);
    }
    document.body.append(checkout); checkout.submit();
  } catch (error) {
    report(error instanceof Error ? error.message : 'Unable to start PayFast checkout.', true);
    button.disabled = false;
  }
}

async function loadOrders(silent = false) {
  if (document.body.dataset.guestPreview === 'true') return;
  if (window.SwiftHaulLiveTrackingActive) { liveTrackingRefreshPending = true; return; }
  const version = ++loadVersion;
  walletAvailableCents = 0;
  updatePaymentOptions();
  document.getElementById('submit').disabled = true;
  document.getElementById('retry').hidden = true;
  try {
    const data = await customerApi('GET');
    if (version !== loadVersion) return;
    if (window.SwiftHaulLiveTrackingActive) { liveTrackingRefreshPending = true; return; }
    observeCustomerOrderUpdates(data.orders);
    void observeCustomerChatMessages(data.orders);
    document.getElementById('legacy-import').hidden = !data.canImport;
    container.replaceChildren();
    refundRequestsByWaybill = new Map((data.refundRequests || []).map(request => [request.waybill, request]));
    data.orders.forEach(order => addOrder(order));
    walletAvailableCents = Number(data.wallet?.available_cents) || 0;
    customerReferralCode = typeof data.wallet?.referral_code==='string' ? data.wallet.referral_code : '';
    const ownCode=document.getElementById('booking-referral-own-code');if(ownCode)ownCode.textContent=customerReferralCode?'Your code: '+customerReferralCode:'Your referral code is not available yet. Reload your account or contact support.';
    updatePaymentOptions();
    if (!data.orders.length) {
      const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'Your next delivery starts here. Submit a quote to create your first booking.'; container.append(empty);
    }
    ready = true; calculateButton.disabled=false; report('');
  } catch {
    if (version !== loadVersion) return;
    ready = false;
    container.replaceChildren();
    if(!silent) report('Unable to load bookings. Retry to reconnect.', true);
    document.getElementById('retry').hidden = false;
  } finally { if (version === loadVersion) updateBookButton(); }
}
document.getElementById('retry').addEventListener('click', loadOrders);
setInterval(()=>{if(document.visibilityState==='visible'&&ready)loadOrders(true);},15000);
const assistanceRequested=document.getElementById('assistance-requested');
const assistanceOptions=document.getElementById('assistance-options');
const assistanceBlocks=document.getElementById('assistance-blocks');
const assistancePrice=document.getElementById('assistance-price');
function assistanceQuote(){
  if(!assistanceRequested?.checked){assistanceOptions.hidden=true;return {requested:false,minutes:0,fee:0};}
  assistanceOptions.hidden=false;
  const blocks=Math.min(4,Math.max(1,Number(assistanceBlocks.value)||1));
  if(!currentQuote){assistancePrice.textContent='Calculate your vehicle quote first.';return {requested:true,minutes:blocks*30,fee:0};}
  
  const van=currentQuote.vehicle==='van',base=van?180:350,extra=van?100:180,fee=base+(blocks-1)*extra;
  assistancePrice.textContent=(van?'1 helper':'2 helpers')+' · '+(blocks*30)+' minutes · '+money(fee)+' proposed assistance fee. Dispatch confirmation required.';
  return {requested:true,minutes:blocks*30,fee};
}
assistanceRequested?.addEventListener('change',()=>{assistanceQuote();});
assistanceBlocks?.addEventListener('change',assistanceQuote);
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || bookingBusy || document.body.dataset.guestPreview === 'true') return;
  if (!currentQuote || new Date(currentQuote.expires_at).getTime() <= Date.now()) {resetQuote();report('Calculate a fresh route quote before booking.',true);return;}
  const epoch=accountEpoch;
  const acceptedQuote=currentQuote;
  const termsAcknowledgement=document.getElementById('booking-terms-accepted');
  if(!termsAcknowledgement?.checked){termsAcknowledgement?.focus();report('Please acknowledge the customer protection and handling terms on the review step before booking.',true);return;}
  const generalTerms=document.getElementById('terms-conditions-accepted');
  if(!generalTerms?.checked){generalTerms?.focus();report('Please read and accept the SwiftHaul Terms and Conditions and pricing information before booking.',true);return;}
  const data = Object.fromEntries(new FormData(form));
  const counterSelected=document.getElementById('make-counter-offer').checked;
  if(counterSelected && (!data.counter_offer ||
      !Number.isFinite(Number(data.counter_offer)) || Number(data.counter_offer)<=0)) {
    report('Enter a valid counter-offer amount in the calculator before booking.',true);
    return;
  }
  if(!['paystack','cash'].includes(data.payment_preference)) {
    report('Choose Paystack or cash as your preferred payment method.',true);
    return;
  }
  if(data.payment_preference==='cash' && Number(acceptedQuote.route.distance)>=12000) {
    report('Cash preference is only available for routes below 12 km. Please choose Paystack.',true);
    return;
  }
  const assistance=assistanceQuote();
  if(assistance.requested && !assistance.fee){report('Optional assistance is unavailable for this vehicle/load. Please update your selection or contact dispatch.',true);return;}
  if (['pickup', 'dropoff', 'recipient'].some(key => !data[key].trim())) { report('Enter pickup, drop-off and recipient details.', true); return; }
  const submit = document.getElementById('submit'); bookingBusy=true; submit.disabled = true; report('Saving your booking…');
  try {
    const result = await customerApi('POST', {action:'book',terms_accepted:true,terms_conditions_accepted:true,terms_version:'2026-12-15-approved-commercial-tariffs-v1',quote_id:acceptedQuote.id,voucher_code:data.voucher_code?.trim()||null,pickup_approach_approved:Number(acceptedQuote.pickupApproach?.fee||0)<=0 || document.getElementById('pickup-approach-approval')?.checked===true,assistance_requested:assistance.requested,assistance_minutes:assistance.minutes,assistance_fee_cents:Math.round(assistance.fee*100),recipient:data.recipient,payment_method:'dispatch',payment_preference:data.payment_preference,counter_offer:counterSelected?(data.counter_offer || null):null,scheduled_at:data.scheduled_at ? data.scheduled_at+':00+02:00' : null,return_address:data.return_address || null,return_at:data.return_at ? data.return_at+':00+02:00' : null,pickup_latitude:data.pickup_latitude?Number(data.pickup_latitude):null,pickup_longitude:data.pickup_longitude?Number(data.pickup_longitude):null,pickup_plus_code:data.pickup_plus_code||null,pickup_geohash:data.pickup_geohash||null,dropoff_latitude:data.dropoff_latitude?Number(data.dropoff_latitude):null,dropoff_longitude:data.dropoff_longitude?Number(data.dropoff_longitude):null,dropoff_plus_code:data.dropoff_plus_code||null,dropoff_geohash:data.dropoff_geohash||null});
    if (epoch !== accountEpoch) return;
    if (!result.order) throw new Error('Unable to save your booking. Please try again.');
    await deleteBookingDraft();
    container.querySelector('.empty')?.remove(); addOrder(result.order, true);
    report(counterSelected
      ? 'Booking request submitted. Your counter-offer is pending SwiftHaul Admin confirmation.'
      : 'Booking request submitted. SwiftHaul Admin will review and arrange a driver.');
    showBookingSubmissionConfirmation(result.order,counterSelected);
    resetQuote();
  } catch (error) {
    if (epoch!==accountEpoch) return;
    const reason = error instanceof Error ? error.message : 'Unable to save your booking.';
    if (reason === 'quote_expired_recalculate_route' || reason === 'quote_not_found_recalculate_route') {
      report('Your quote is no longer available. I’m refreshing the route and fare now. Review the new total, then tap Book again.', true);
      calculateButton.click();
    } else report(reason, true);
  } finally { bookingBusy=false;updateBookButton(); }
});
function downloadPDF(order) {
  if (!window.jspdf?.jsPDF) { report('PDF library is unavailable. Check your connection and try again.', true); return; }
  try {
    const doc = new window.jspdf.jsPDF();
    let y = 20;
    const line = (text, size = 10) => {
      doc.setFontSize(size);
      const lines = doc.splitTextToSize(String(text), 180);
      lines.forEach(part => { if (y > 277) { doc.addPage(); y = 20; } doc.text(part, 14, y); y += size * 0.5 + 2; });
      y += 4;
    };
    line('SWIFTHAUL SA', 18); line('DELIVERY INVOICE', 13);
    line(`Waybill: ${order.waybill}`);
    line(`Issued: ${new Date(order.created_at).toLocaleDateString('en-ZA')}`);
    line(`Pickup: ${order.pickup}`); line(`Drop-off: ${order.dropoff}`);
    if (order.distance_meters != null) line(`Mapped driving distance: ${km(order.distance_meters)} km`);
    line(`Recipient and notes: ${order.recipient}`); line(`Vehicle: ${order.load?.truckClass || order.vehicle.toUpperCase()}`);
    if(order.load) {if(order.load.callOutFee!=null) {line(`Delivery base fare (first 5 km): ${money(order.load.callOutFee)}`);line(`Additional distance rate: ${money(order.load.distanceRate)}/km; additional distance charge: ${money(order.distance_fee)}`);line('VAT: Not included pending accountant confirmation.');line(`Free loading/offloading window: ${order.load.freeMinutes} minutes`);} else line('Original booking tariff retained; see the saved fare total.');}
    if(order.scheduled_at) line('Requested pickup: '+localTime(order.scheduled_at));
    if(order.return_address) line('Return request (separate quote, excluded from total): '+order.return_address+(order.return_at?' at '+localTime(order.return_at):''));
    line(`Acceptance PIN: ${order.pin}`); line(`Delivery fare: ${money(order.price)} ZAR`); if(Number(order.voucher_discount_cents||0)>0)line(`Dash Rewards voucher ${order.voucher_code}: −${money(Number(order.voucher_discount_cents)/100)} ZAR (funded by SwiftHaul)`); if(Number(order.platform_fee_cents||0)>0)line(`SwiftHaul platform fee: ${money(Number(order.platform_fee_cents)/100)} ZAR`); line(`Customer total payable: ${money(order.customer_total_cents==null?order.price:Number(order.customer_total_cents)/100)} ZAR`, 13);
    line('Payment preference: '+(order.load?.paymentPreference==='cash'?'Cash after driver acceptance':'Paystack after driver acceptance'));
    if(order.counter_offer)line('Counteroffer: '+money(order.counter_offer)+'; status: '+order.counter_offer_status+(order.counter_offer_status==='pending'?'. Original fare remains pending company approval.':'.'));
    line('Payment status: '+(order.paid_at?'Confirmed via '+order.payment_source:order.payment_source==='pay_later'?'Pay later; repayment due':'Not confirmed'));
    if(order.original_price)line('Original quoted fare before accepted counteroffer: '+money(order.original_price));
    line('VAT registration and tax details have not been supplied. This document is not a VAT tax invoice.', 9);
    line('Dispatch: +27 61 508 3880');
    doc.save(`Invoice_${order.waybill}.pdf`);
  } catch { report('The PDF could not be generated. Please try again.', true); }
}
document.addEventListener('account-ready', async () => {
  calculateButton.disabled=false;
  await loadOrders();
  await restoreBookingDraft();
  const params=new URLSearchParams(location.search), payment=params.get('payment');
  if(payment==='paystack_return') report('You returned from Paystack. Your card payment is awaiting server-side verification; refresh your bookings shortly. Returning here does not itself confirm payment.');
  else if(payment==='return') report('You returned from PayFast. Payment is awaiting server-side notification and verification; refresh your bookings shortly. Returning here does not itself confirm payment.');
  else if(payment==='cancel') report('PayFast checkout was cancelled. Your booking remains unpaid.');
  if(payment){history.replaceState({},'',location.pathname+location.hash);}
});
document.addEventListener('account-cleared', () => {clearTimeout(bookingDraftTimer);bookingDraftStep=0;bookingDraftStatus?.remove();bookingDraftStatus=null;accountEpoch++;loadVersion++; ready = false;form.reset();toggleBookingOptions();previewLoad();resetQuote(); container.replaceChildren(); document.getElementById('legacy-import').hidden=true; document.getElementById('submit').disabled = true;});

document.getElementById('import-bookings').addEventListener('click', async event => {
  if (document.body.dataset.guestPreview === 'true') return;
  const button = event.currentTarget;button.disabled = true;
  try {
    const response = await fetch('/api/import-browser-bookings',{method:'POST'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to import bookings.');
    await loadOrders();report(`${data.imported} booking(s) moved to your account.`);
  } catch (error) {report(error.message || 'Unable to import bookings.',true);}
  finally {button.disabled = false;}
});

document.addEventListener('guest-preview', () => {
  resetQuote();calculateButton.disabled=true;quoteStatus.textContent='Guest preview: sign in to calculate mapped kilometres and your fare.';
  loadVersion++;
  ready = false;
  document.getElementById('submit').disabled = true;
  document.getElementById('retry').hidden = true;
  document.getElementById('legacy-import').hidden = true;
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = 'Your bookings appear here after you sign in. Preview vehicle choices and prices without creating a delivery.';
  container.replaceChildren(empty);
  report('Guest preview: sign in to save a booking, send delivery details or download invoices.');
});

document.getElementById('wait-for-closer-driver')?.addEventListener('click',()=>{waitForCloserDriver=true;document.getElementById('pickup-approach-message').textContent='Checking for a suitable driver within 8 km…';calculateButton.click();});
calculateButton.addEventListener('click', async () => {
  if (document.body.dataset.guestPreview === 'true') {quoteStatus.textContent='Sign in to calculate a live delivery route and fare.';return;}
  if (!form.elements.pickup.value.trim()) {quoteStatus.textContent='Enter a pickup address before calculating.';form.elements.pickup.focus();return;}
  if (!form.elements.dropoff.value.trim()) {quoteStatus.textContent='Enter a drop-off address before calculating.';form.elements.dropoff.focus();return;}
  if (!form.elements.pickup.reportValidity()) {quoteStatus.textContent='Please correct the pickup address before calculating.';return;}
  if (!form.elements.dropoff.reportValidity()) {quoteStatus.textContent='Please correct the drop-off address before calculating.';return;}
  if(!form.querySelector('[name=vehicle]:checked')){quoteStatus.textContent='Choose a vehicle before calculating your fare.';form.querySelector('[name=vehicle]')?.focus();return;}
  const data=Object.fromEntries(new FormData(form));
  if (!data.pickup.trim() || !data.dropoff.trim()) {quoteStatus.textContent='Enter both pickup and drop-off addresses.';return;}
  const requestedWait=waitForCloserDriver;resetQuote();waitForCloserDriver=requestedWait;const active=new AbortController();quoteRequest=active;calculateButton.disabled=true;calculateButton.textContent='Calculating route…';
  quoteStatus.textContent='Mapping the addresses and calculating your fare…';
  try {
    const result=await Promise.race([
      customerApi('POST',{action:'quote',pickup:data.pickup,dropoff:data.dropoff,pickup_location:data.pickup_latitude?{latitude:Number(data.pickup_latitude),longitude:Number(data.pickup_longitude)}:null,dropoff_location:data.dropoff_latitude?{latitude:Number(data.dropoff_latitude),longitude:Number(data.dropoff_longitude)}:null,selected_vehicle:form.querySelector('[name=vehicle]:checked')?.value,item_description:[data.item_description,data.preset_items].filter(value=>typeof value==='string'&&value.trim()).join(' | '),wait_for_closer_driver:waitForCloserDriver,parcel:{}}),
      new Promise((_,reject)=>setTimeout(()=>reject(new Error('Route calculation is taking too long. Check your connection and try again.')),25000))
    ]);
    if (quoteRequest!==active || active.signal.aborted) return;
    if (!result.quote) throw new Error('Unable to calculate the route.');
    currentQuote=result.quote;renderVoucherPricing(null);assistanceQuote();updatePaymentOptions();window.swiftHaulUpdateVehiclePreview?.(currentQuote.vehicle,currentQuote.load?.chargeable,currentQuote.load?.truckClass || (currentQuote.vehicle||'').toUpperCase());const route=currentQuote.route;window.swiftHaulSetRoadRoute?.(route);
    const nearby=currentQuote.nearbyDrivers||[];
    window.swiftHaulShowNearbyDrivers?.(nearby);
    const nearbySummary=document.getElementById('nearby-driver-summary');
    if(nearbySummary)nearbySummary.textContent=nearby.length
      ? nearby.length+' matching driver vehicle(s) are online within 30 km of your pickup. Map icons show approximate positions only; no driver is assigned until dispatch confirms.'
      : 'No matching online drivers are currently visible within 30 km of this pickup. Dispatch will still search for a driver after booking.';
    document.getElementById('quote-result').hidden=false;
    document.getElementById('quote-distance').textContent=`${km(route.distance)} km`;
    document.getElementById('quote-price').textContent=money(Number(currentQuote.customerTotalCents||0)/100);
    const approach=currentQuote.pickupApproach||{fee:0,distanceMeters:0,driverMatched:false};
    const approachBox=document.getElementById('pickup-approach-box');
    const approachMessage=document.getElementById('pickup-approach-message');
    const approachApprovalLabel=document.getElementById('pickup-approach-approval-label');
    const approachApproval=document.getElementById('pickup-approach-approval');
    const waitButton=document.getElementById('wait-for-closer-driver');
    document.getElementById('fare-approach').textContent=money(approach.fee||0);
    approachBox.hidden=!approach.driverMatched;
    if(approach.driverMatched){
      const approachKm=(Number(approach.distanceMeters)/1000).toFixed(2);
      approachMessage.textContent=Number(approach.fee)>0
        ? `Nearest suitable driver is approximately ${approachKm} km from pickup. First 8 km included; additional pickup-travel charge: ${money(approach.fee)}. Accept this charge or wait for a suitable driver within 8 km.`
        : `Nearest suitable driver is approximately ${approachKm} km from pickup. This is within the included 8 km; no additional pickup-travel charge applies.`;
      approachApprovalLabel.hidden=Number(approach.fee)<=0;
      approachApproval.checked=Number(approach.fee)<=0;
      waitButton.hidden=Number(approach.fee)<=0;
    }
    waitForCloserDriver=false;
    quoteStatus.textContent=approach.driverMatched
      ? 'Route and fare calculated. A nearby driver is available for the pickup estimate; dispatch still confirms the assignment.'
      : 'Route and fare calculated. Driver availability will be checked when dispatch receives your booking.';
    approachApproval.onchange=updateBookButton;

    document.getElementById('priceBadge').textContent=money(Number(currentQuote.customerTotalCents||0)/100);
    document.getElementById('quote-band').textContent='Approved commercial tariff · R60 platform fee added separately · VAT not included pending accountant confirmation.';
    document.getElementById('quote-locations').textContent=`Pickup: ${route.pickup.label}. Drop-off: ${route.dropoff.label}.`;
    document.getElementById('truck-route-note').hidden=currentQuote.vehicle!=='truck';
    document.getElementById('quote-load').textContent=`${currentQuote.load.truckClass} selected · Item details are used for dispatch context; the fare is calculated from vehicle class and mapped road distance.`;
    document.getElementById('fare-callout').textContent=money(currentQuote.callOutFee);
    document.getElementById('fare-rate').textContent=money(currentQuote.distanceRate)+'/km';
    document.getElementById('fare-distance').textContent=money(currentQuote.distanceFee);
    document.getElementById('fare-delivery').textContent=money(currentQuote.price);
    document.getElementById('fare-platform').textContent=money(currentQuote.platformFee);
    document.getElementById('fare-vat').textContent='Not included';
    document.getElementById('fare-total').textContent=money(Number(currentQuote.customerTotalCents||0)/100);
    document.getElementById('fare-window').textContent=currentQuote.freeMinutes+' minutes included';
    const directions=new URL('https://www.google.com/maps/dir/');directions.search=new URLSearchParams({api:'1',origin:data.pickup,destination:data.dropoff,travelmode:'driving'}).toString();
    document.getElementById('quote-directions').href=directions.href;
    const note=document.getElementById('quote-map-note');note.textContent='Planned road route. Live driver location is not included.';
    try {quoteMap=window.renderDeliveryMap(document.getElementById('quote-map'),route,()=>{note.textContent='Some map tiles could not load. Use the directions link to verify your locations.';});}
    catch {document.getElementById('quote-map').hidden=true;note.textContent='The map could not load. Check the matched addresses above or open Google Maps.';}
    quoteStatus.textContent=currentQuote.pickupApproach?.driverMatched?'Route and nearest-driver pickup quote calculated · valid for 5 minutes. Review the total and approve any additional pickup charge before booking.':'Route calculated · review the locations and fare before booking.';
    updateBookButton();
  } catch(error) {if (!active.signal.aborted && quoteRequest===active) quoteStatus.textContent=error.message || 'Unable to calculate the quote. Please try again.';}
  finally {if (quoteRequest===active) {calculateButton.disabled=false;calculateButton.textContent='Calculate kilometres & fare';}}
});

function toggleBookingOptions(){
  const scheduled=document.getElementById('schedule-later').checked;
  const returning=document.getElementById('request-return').checked;
  document.getElementById('schedule-field').hidden=!scheduled;
  form.elements.scheduled_at.disabled=!scheduled;form.elements.scheduled_at.required=scheduled;
  document.getElementById('return-fields').hidden=!returning;
  form.elements.return_address.disabled=!returning;form.elements.return_address.required=returning;
  form.elements.return_at.disabled=!returning;
}
document.getElementById('schedule-later').addEventListener('change',toggleBookingOptions);
document.getElementById('request-return').addEventListener('change',toggleBookingOptions);
toggleBookingOptions();

function previewLoad(){
  const summary=document.getElementById('load-summary');
  if(summary)summary.textContent='Item descriptions and optional dimensions help dispatch assess safe loading and physical fit. They do not change your fare or restrict the vehicle you select.';
}
previewLoad();

function syncPaymentPreferenceButtons(){
  const value=form.querySelector('#payment-preference-value');
  const selected=value?.value||'paystack';
  form.querySelectorAll('[data-payment-value]').forEach(button=>{
    const active=button.dataset.paymentValue===selected;
    button.classList.toggle('is-selected',active);
    button.setAttribute('aria-pressed',String(active));
    button.disabled=button.dataset.paymentValue==='cash'&&!cashPaymentEligible();
  });
}
function cashPaymentEligible(){
  const distance=Number(currentQuote?.route?.distance);
  return Number.isFinite(distance)&&distance<12000;
}
form.querySelectorAll('[data-payment-value]').forEach(button=>button.addEventListener('click',()=>{
  if(button.disabled)return;
  const value=form.querySelector('#payment-preference-value');
  if(value)value.value=button.dataset.paymentValue;
  syncPaymentPreferenceButtons();
  updateBookButton();
}));
function updatePaymentOptions(){
  const distance=currentQuote?.route.distance;
  const counterEligible=Number.isFinite(distance)&&distance<24000;
  const cashEligible=Number.isFinite(distance)&&distance<12000;
  const preferenceValue=form.querySelector('#payment-preference-value');
  if(preferenceValue&&!cashEligible&&preferenceValue.value==='cash')preferenceValue.value='paystack';
  document.getElementById('cash-payment-option').disabled=true;
  document.getElementById('wallet-payment-option').disabled=true;
  form.elements.payment_method.value='dispatch';
  const checkbox=document.getElementById('make-counter-offer');
  checkbox.disabled=!counterEligible;
  if(!counterEligible)checkbox.checked=false;
  const show=counterEligible&&checkbox.checked;
  const counterButton=document.getElementById('customer-counteroffer-button');
  if(counterButton){counterButton.disabled=!counterEligible;counterButton.setAttribute('aria-pressed',String(checkbox.checked));counterButton.textContent=checkbox.checked?'Edit counter-offer':'Make a counter-offer';}
  const field=document.getElementById('counter-offer-field');
  const note=document.getElementById('counter-offer-note');
  if(field)field.hidden=false;
  if(note)note.hidden=false;
  form.elements.counter_offer.disabled=!counterEligible;
  form.elements.counter_offer.required=show;
  if(!show)form.elements.counter_offer.value='';
  syncPaymentPreferenceButtons();
  updateBookButton();
  document.getElementById('payment-eligibility').textContent=!currentQuote
    ?'Choose Paystack or cash. Payment is only actioned after the booking is approved and your driver accepts.'
    :'Your selected payment preference is saved with the booking. No payment is taken now; Paystack or cash is actioned after driver acceptance.'
      +(counterEligible?' Counter-offers can be submitted for routes below 24 km and require Admin approval.':'');
}
document.getElementById('make-counter-offer').addEventListener('change',updatePaymentOptions);
form.elements.counter_offer.addEventListener('input',updateBookButton);
form.elements.payment_method.addEventListener('change',updatePaymentOptions);
form.querySelectorAll('[name=payment_preference]').forEach(node=>node.addEventListener('change',updatePaymentOptions));
updatePaymentOptions();


document.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button || !form.contains(button))return;
  const open=(id)=>{const dialog=document.getElementById(id);if(dialog?.showModal)dialog.showModal();else dialog?.setAttribute('open','');};
  const close=(id)=>{const dialog=document.getElementById(id);dialog?.close?.();dialog?.removeAttribute('open');};
  if(button.dataset.closeBookingDialog){close(button.dataset.closeBookingDialog);return;}
  if(button.id==='open-voucher-dialog'){open('booking-voucher-dialog');return;}
  if(button.id==='close-voucher-dialog'){close('booking-voucher-dialog');return;}
if(button.id==='remove-voucher-preview'){
    const input=form.querySelector('[name=voucher_code]');if(input)input.value='';
    renderVoucherPricing(null);
    const status=document.getElementById('booking-perk-status');if(status)status.textContent='Voucher removed. Your original quote total is restored.';
    const preview=document.getElementById('booking-voucher-preview');if(preview)preview.textContent='No voucher applied.';
    close('booking-voucher-dialog');return;
  }
  if(button.id==='apply-voucher-preview'){
    const input=form.querySelector('[name=voucher_code]');
    const code=input?.value.trim()||'';
    const status=document.getElementById('booking-voucher-preview');
    const perkStatus=document.getElementById('booking-perk-status');
    if(!currentQuote||new Date(currentQuote.expires_at).getTime()<=Date.now()){
      if(status)status.textContent='Calculate a fresh route quote before checking a voucher.';return;
    }
    if(!code){if(status)status.textContent='Enter your redeemed Dash Rewards voucher code.';return;}
    button.disabled=true;button.textContent='Checking…';
    try{
      const result=await customerApi('POST',{action:'voucher_preview',quote_id:currentQuote.id,voucher_code:code});
      if(!result?.valid)throw new Error('This voucher could not be validated.');
      renderVoucherPricing(result);
      if(status)status.textContent='Voucher verified: −'+money(Number(result.discount_cents||0)/100)+' from the delivery fare. Revised total including the R60 platform fee; VAT is not included pending accountant confirmation: '+money(Number(result.customer_total_cents||0)/100)+'. The voucher is reserved only when you submit the booking.';
      if(perkStatus)perkStatus.textContent='Dash Rewards voucher applied to the quote: −'+money(Number(result.discount_cents||0)/100)+'.';
      close('booking-voucher-dialog');
    }catch(error){
      renderVoucherPricing(null);
      if(status)status.textContent=error.message||'Unable to validate this voucher. Please try again.';
      if(perkStatus)perkStatus.textContent='Voucher not applied. Your original quote total remains unchanged.';
    }finally{button.disabled=false;button.textContent='Check & apply';}
  }
});

document.addEventListener('wallet-updated',loadOrders);
