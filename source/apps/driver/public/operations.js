const app = document.body.dataset.app;
if (app === 'driver' || app === 'company') {
  const panel = document.getElementById('dispatches');
  const historyList = () => document.getElementById('driver-delivery-history-list');
  const heading = panel.querySelector('h2');
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Refresh deliveries';
  const offerPanel = document.createElement('section');
  offerPanel.className = 'driver-stacked-offers';
  offerPanel.setAttribute('aria-label', 'Incoming delivery offers');
  const seenOfferIds = new Set();
  let latestDriverOrders = [];
  const offerSheet = document.createElement('div');
  offerSheet.className = 'driver-offer-sheet-backdrop';
  offerSheet.hidden = true;
  offerSheet.setAttribute('role','dialog');
  offerSheet.setAttribute('aria-modal','true');
  offerSheet.setAttribute('aria-label','New delivery offer');
  const offerSheetStyle = document.createElement('style');
  offerSheetStyle.textContent = `
    .driver-offer-sheet-backdrop{position:fixed;inset:0;z-index:2147482000;display:flex;align-items:flex-end;justify-content:center;padding:12px 12px max(12px,env(safe-area-inset-bottom));background:rgba(5,12,20,.72);backdrop-filter:blur(5px)}
    .driver-offer-sheet-backdrop[hidden]{display:none!important}
    .driver-offer-sheet{width:min(100%,560px);max-height:82dvh;overflow:auto;border:1px solid #465567;border-radius:22px;background:#172432;color:#f5f7fa;padding:18px;box-shadow:0 18px 60px #0008}
    .driver-offer-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .driver-offer-sheet-head h3{margin:0;font-size:17px}
    .driver-offer-sheet-close{width:40px!important;min-width:40px;min-height:40px;padding:0!important;border-radius:50%!important}
    .driver-offer-sheet-route{display:grid;gap:10px;margin:16px 0}
    .driver-offer-sheet-stop{display:flex;gap:10px;align-items:flex-start;padding:11px;border-radius:12px;background:#223244}
    .driver-offer-sheet-stop strong,.driver-offer-sheet-stop span{display:block}
    .driver-offer-sheet-stop span{font-size:12px;color:#c4d0dc;margin-top:3px;overflow-wrap:anywhere}
    .driver-offer-sheet-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:12px 0}
    .driver-offer-sheet-stat{padding:11px;border:1px solid #405164;border-radius:12px}
    .driver-offer-sheet-stat small,.driver-offer-sheet-stat strong{display:block}
    .driver-offer-sheet-stat small{color:#bdc9d5;font-size:11px}
    .driver-offer-sheet-stat strong{font-size:16px;margin-top:4px}
    .driver-offer-sheet-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px}
    .driver-offer-sheet-actions button{min-height:48px;border-radius:13px;font-weight:800}
    .driver-offer-sheet-actions button:first-child{background:#18734f;color:#fff}
    .driver-offer-sheet-actions button:last-child{background:#354354;color:#fff}
    .driver-customer-identity{display:flex;align-items:center;gap:11px;padding:11px;margin:10px 0;border:1px solid #354658;border-radius:14px;background:#1b2937}
    .driver-customer-avatar{width:44px;height:44px;flex:0 0 44px;border-radius:50%;object-fit:cover;background:#dce3e9;color:#17212d;display:grid;place-items:center;font-weight:900}
    .driver-customer-meta{min-width:0}.driver-customer-meta small,.driver-customer-meta strong{display:block}
    .driver-customer-meta small{font-size:10px;letter-spacing:.08em;color:#aebdca}.driver-customer-meta strong{font-size:14px;overflow-wrap:anywhere}
    #dispatches .operations-list>.order{padding:13px;border-radius:17px;margin:10px 0;box-shadow:0 7px 22px #0002}
    #dispatches .driver-parcel-waybill{font-size:12px;letter-spacing:.08em;opacity:.78;margin:0 0 8px}
    #dispatches .driver-parcel-route{display:grid;gap:8px;margin:8px 0}
    #dispatches .driver-parcel-stop{display:flex;align-items:flex-start;gap:9px;padding:9px 10px;border-radius:11px;background:#1b2937}
    #dispatches .driver-next-step{padding:12px;border-radius:13px;background:#202f3e;margin-top:10px}
    #dispatches .driver-next-step-label{font-size:10px;letter-spacing:.1em}
    #dispatches .driver-delivery-details{margin:8px 0}
    #dispatches .driver-tracking{margin-top:10px}
    #dispatches .driver-stacked-offers>.order{padding:12px;border-radius:14px}
    @media(max-width:520px){.driver-offer-sheet{padding:15px;border-radius:20px 20px 16px 16px}.driver-offer-sheet-stat strong{font-size:15px}#dispatches .operations-list>.order{padding:11px;margin:8px 0}}
  `;
  document.head.append(offerSheetStyle);
  const offerSheetCard = document.createElement('section');
  offerSheetCard.className = 'driver-offer-sheet';
  offerSheet.append(offerSheetCard);
  document.body.append(offerSheet);
  offerSheet.addEventListener('click',event=>{if(event.target===offerSheet)closeOfferSheet();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!offerSheet.hidden)closeOfferSheet();});
  function closeOfferSheet(){offerSheet.hidden=true;}
  function showOfferSheet(offer,booking,currentNet){
    offerSheetCard.replaceChildren();
    const head=document.createElement('div');head.className='driver-offer-sheet-head';
    const heading=document.createElement('h3');heading.textContent=offer.add_on_order?'New add-on delivery':'New delivery offer';
    const close=document.createElement('button');close.type='button';close.className='driver-offer-sheet-close';close.textContent='×';close.setAttribute('aria-label','Close offer');close.addEventListener('click',closeOfferSheet);
    head.append(heading,close);
    const route=document.createElement('div');route.className='driver-offer-sheet-route';
    for(const [label,value] of [['PICKUP',booking.pickup||'Pickup details available after opening'],['DROP-OFF',booking.dropoff||'Drop-off details available after opening']]){
      const stop=document.createElement('div');stop.className='driver-offer-sheet-stop';
      const icon=document.createElement('strong');icon.textContent=label==='PICKUP'?'●':'◆';
      const detail=document.createElement('div');const name=document.createElement('strong');name.textContent=label;const address=document.createElement('span');address.textContent=value;detail.append(name,address);stop.append(icon,detail);route.append(stop);
    }
    const stats=document.createElement('div');stats.className='driver-offer-sheet-stats';
    const values=[
      ['Your net payout',money(offer.net_payout_zar)],
      ['Pickup distance',offer.add_on_order?(offer.extra_detour_km==null?'Route match':'+'+Number(offer.extra_detour_km).toFixed(1)+' km detour'):(Number(offer.distance_meters||0)/1000).toFixed(1)+' km'],
      ['Combined route net',offer.add_on_order?money(currentNet+Number(offer.net_payout_zar||0)):'New delivery'],
      ['Offer expiry',new Date(offer.expires_at).toLocaleTimeString('en-ZA',{hour:'2-digit',minute:'2-digit'})]
    ];
    for(const [label,value] of values){const cell=document.createElement('div');cell.className='driver-offer-sheet-stat';const small=document.createElement('small');small.textContent=label;const strong=document.createElement('strong');strong.textContent=value;cell.append(small,strong);stats.append(cell);}
    const actions=document.createElement('div');actions.className='driver-offer-sheet-actions';
    for(const [label,response] of [['Accept delivery','accept'],['Decline','decline']]){const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',()=>respondToOffer(offer,response,button));actions.append(button);}
    offerSheetCard.append(head,route,stats,actions);
    offerSheet.hidden=false;
  }
  const scorePanel = document.createElement('section');
  scorePanel.className = 'driver-performance-card';
  scorePanel.setAttribute('aria-label', 'Driver performance and ratings');
  const itineraryPanel = document.createElement('section');
  itineraryPanel.className = 'driver-itinerary-panel';
  const secondaryDetails = document.createElement('details');
  secondaryDetails.className = 'driver-secondary-details';
  const secondarySummary = document.createElement('summary');
  secondarySummary.textContent = 'Performance, route preferences & earnings';
  const secondaryContent = document.createElement('div');
  secondaryContent.className = 'driver-secondary-content';
  secondaryDetails.append(secondarySummary,secondaryContent);
  secondaryContent.append(scorePanel,itineraryPanel);
  const deliveryPickerPanel = document.createElement('section');
  deliveryPickerPanel.className = 'driver-delivery-picker';
  const deliveryPickerLabel = document.createElement('label');
  deliveryPickerLabel.textContent = 'Choose active delivery';
  const deliveryPicker = document.createElement('select');
  deliveryPicker.setAttribute('aria-label','Choose active delivery');
  deliveryPickerPanel.append(deliveryPickerLabel,deliveryPicker);
  const list = document.createElement('div');
  list.className = 'operations-list';
  panel.replaceChildren(heading, refresh, message, offerPanel, deliveryPickerPanel, list, secondaryDetails);
  const requestedDriverWaybill = new URLSearchParams(location.search).get('waybill') || '';
  let selectedDriverWaybill = requestedDriverWaybill;
  let pendingDriverWaybill = requestedDriverWaybill;
  function syncDriverDeliveryPicker() {
    const all = [...list.querySelectorAll(':scope > .order')];
    const activeCards = all.filter(card => ['assigned','accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus));
    const requestedCard = pendingDriverWaybill && activeCards.find(card => card.dataset.waybill === pendingDriverWaybill);
    if (requestedCard) { selectedDriverWaybill = pendingDriverWaybill; pendingDriverWaybill = ''; }
    else if (!pendingDriverWaybill && !activeCards.some(card => card.dataset.waybill === selectedDriverWaybill)) selectedDriverWaybill = activeCards[0]?.dataset.waybill || '';
    deliveryPicker.replaceChildren();
    activeCards.forEach((card,index) => {
      const option = document.createElement('option');
      option.value = card.dataset.waybill;
      option.textContent = (index+1)+'. '+card.dataset.waybill+' · '+(card.dataset.deliveryStatus||'active').replaceAll('_',' ');
      deliveryPicker.append(option);
    });
    deliveryPicker.value = selectedDriverWaybill;
    deliveryPickerPanel.hidden = activeCards.length < 2;
    all.forEach(card => { card.hidden = !activeCards.includes(card) || card.dataset.waybill !== selectedDriverWaybill; });
  }
  deliveryPicker.addEventListener('change',() => { pendingDriverWaybill=''; selectedDriverWaybill=deliveryPicker.value; syncDriverDeliveryPicker(); });

  let active = false;
  let requestNumber = 0;
  let offerCountdowns = [];
  const activeTrackingCleanups = new Set();
  const money = value => 'R' + Number(value || 0).toFixed(2);
  const statusLabel = value => ({
    pending: 'Awaiting dispatch', assigned: 'Assigned', accepted: 'Accepted',
    picked_up: 'Picked up', in_transit: 'In transit', delivered: 'Delivered',
    failed: 'Failed delivery', cancelled: 'Cancelled'
  }[value] || value || 'Unknown');

  async function invoke(method, body) {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error('Secure account connection is unavailable. Reload the page.');
    const { data, error } = await client.functions.invoke('dispatch-operations', {
      method,
      ...(body ? { body } : {})
    });
    if (error) throw new Error(data?.error || error.message || 'Dispatch request failed.');
    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function respondToOffer(offer,response,button){
    const client=window.swiftHaulSupabase;
    button.disabled=true;
    try{
      const result=await client.functions.invoke('dispatch-offers',{body:{action:'respond_offer',offer_id:offer.id,response}});
      if(result.error||result.data?.error)throw new Error(result.data?.error||result.error?.message||'Unable to respond to offer.');
      closeOfferSheet();
      await load();
    }catch(error){
      message.textContent=error.message||'Unable to respond to offer.';
      button.disabled=false;
    }
  }

  async function loadIncomingOffers(currentOrders = []) {
    if (app !== 'driver') return;
    for (const timer of offerCountdowns) clearInterval(timer);
    offerCountdowns = [];
    offerPanel.replaceChildren();
    try {
      const client = window.swiftHaulSupabase;
      const { data, error } = await client.functions.invoke('dispatch-offers', { method: 'GET' });
      if (error || data?.error) throw new Error(data?.error || error?.message || 'Unable to load offers.');
      const offers = data?.offers || [];
      if (!offers.length) return;
      const currentNet = currentOrders.filter(o => !['delivered','failed','cancelled'].includes(o.status)).reduce((sum,o)=>sum+Number(o.price||0)*0.75,0);
      const freshOffer=offers.find(offer=>!seenOfferIds.has(String(offer.id)));
      offers.forEach(offer=>seenOfferIds.add(String(offer.id)));
      if(freshOffer){
        const freshBooking=Array.isArray(freshOffer.customer_bookings)?freshOffer.customer_bookings[0]:freshOffer.customer_bookings||{};
        showOfferSheet(freshOffer,freshBooking,currentNet);
      }
      const heading = document.createElement('h3');
      heading.textContent = 'Incoming delivery requests';
      offerPanel.append(heading);
      for (const offer of offers) {
        const booking = Array.isArray(offer.customer_bookings) ? offer.customer_bookings[0] : offer.customer_bookings || {};
        const card = document.createElement('article');
        card.className = 'order driver-offer-card';
        const title = document.createElement('h4');
        title.textContent = offer.add_on_order ? 'Add-On Order' : 'New delivery request';
        const payout = document.createElement('p');
        payout.className = 'driver-offer-payout';
        payout.textContent = (offer.add_on_order ? 'Add-On Order · ' : 'Net payout · ') + money(offer.net_payout_zar);
        const route = document.createElement('p');
        route.textContent = (booking.pickup || 'Pickup') + ' → ' + (booking.dropoff || 'Drop-off');
        if (booking.load?.customer_description) { const items=document.createElement('p'); items.className='driver-offer-items'; items.textContent='Items: '+booking.load.customer_description; card.append(items); }
        else if (booking.load?.chargeable > 0) { const items=document.createElement('p'); items.className='driver-offer-items'; items.textContent='Estimated load: '+Number(booking.load.chargeable).toFixed(1)+' kg'; card.append(items); }
        const actions = document.createElement('div');
        actions.className = 'driver-offer-actions';
        const countdown = document.createElement('small');
        countdown.className = 'driver-offer-countdown';
        const updateCountdown = () => {
          const remaining = Math.max(0, Math.ceil((new Date(offer.expires_at).getTime() - Date.now()) / 1000));
          countdown.textContent = remaining ? 'Offer expires in ' + remaining + 's' : 'Offer expired';
          if (!remaining) {
            for (const button of actions.querySelectorAll('button')) button.disabled = true;
          }
        };
        updateCountdown();
        const timer = setInterval(updateCountdown, 250);
        offerCountdowns.push(timer);
        const detail = document.createElement('p');
        detail.textContent = offer.add_on_order
          ? (offer.extra_detour_km == null ? 'Matches your active route corridor' : '+' + Number(offer.extra_detour_km).toFixed(1) + ' km estimated detour') + ' · Combined route net ' + money(currentNet + Number(offer.net_payout_zar || 0))
          : (Number(offer.distance_meters || 0) / 1000).toFixed(1) + ' km pickup distance';
        for (const [label,response] of [['Accept','accept'],['Decline','decline']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.addEventListener('click', () => respondToOffer(offer,response,button));
          actions.append(button);
        }
        card.append(title,payout,route,countdown,detail,actions);
        offerPanel.append(card);
      }
    } catch (error) {
      const note = document.createElement('p');
      note.textContent = error.message || 'Incoming offers are temporarily unavailable.';
      offerPanel.append(note);
    }
  }

  async function renderItinerary(routeStops = [], orders = [], driverProfile = {}) {
    if (app !== 'driver') return;
    const activeOrders = orders.filter(o => ['assigned','accepted','picked_up','in_transit'].includes(o.status));
    const capacity = Number(driverProfile.max_concurrent_orders || (/motor/i.test(driverProfile.vehicle_type || '') ? 2 : /bakkie|van|panel/i.test(driverProfile.vehicle_type || '') ? 3 : /truck|ton/i.test(driverProfile.vehicle_type || '') ? 4 : 2));
    const section = document.createElement('section');
    section.className = 'driver-multi-itinerary';
    const header = document.createElement('div');
    header.className = 'driver-itinerary-header';
    const title = document.createElement('h3');
    title.textContent = 'Multi-Stop Active Itinerary';
    const counter = document.createElement('span');
    counter.className = 'driver-active-order-counter';
    counter.textContent = activeOrders.length + ' / ' + capacity + ' Active Deliveries';
    header.append(title,counter);
    const preference = document.createElement('label');
    preference.className = 'driver-stacked-preference';
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = driverProfile.allow_stacked_orders !== false;
    toggle.addEventListener('change',async()=>{
      toggle.disabled=true;
      try{
        const client=window.swiftHaulSupabase;
        const {data,error}=await client.functions.invoke('dispatch-offers',{body:{action:'set_stacked_orders',enabled:toggle.checked}});
        if(error||data?.error)throw new Error(data?.error||error?.message||'Unable to update stacked delivery preference.');
        message.textContent=toggle.checked?'Add-on delivery offers enabled.':'Add-on delivery offers paused.';
      }catch(error){toggle.checked=!toggle.checked;message.textContent=error.message||'Unable to update preference.';}
      finally{toggle.disabled=false;}
    });
    preference.append(toggle,document.createTextNode(' Allow stacked delivery offers'));
    const stopList = document.createElement('ol');
    stopList.className = 'driver-itinerary-stops';
    const visibleStops = routeStops;
    if(!visibleStops.length){
      const empty=document.createElement('li');
      empty.textContent='Your next pickup and drop-off stops will appear here.';
      stopList.append(empty);
    } else {
      visibleStops.forEach((stop,index)=>{
        const item=document.createElement('li');
        item.className='driver-itinerary-stop';
        const meta=document.createElement('strong');
        meta.textContent='Stop '+(index+1)+' of '+visibleStops.length+' · '+String(stop.stop_type||'').toUpperCase();
        const address=document.createElement('span');
        address.textContent=stop.address||'Address confirmed on delivery';
        const ref=document.createElement('small');
        ref.textContent='Order '+String(stop.order_id||'').slice(0,10)+' · '+(stop.status==='completed'?'Completed':stop.status==='arrived'?'Arrived':'Upcoming');
        item.append(meta,address,ref);
        const open=document.createElement('button');
        open.type='button';
        open.textContent='Open delivery';
        open.addEventListener('click',()=>{
          const target=[...list.querySelectorAll('[data-waybill]')].find(card=>card.dataset.waybill===stop.order_id);
          target?.scrollIntoView({behavior:'smooth',block:'center'});
        });
        item.append(open);
        stopList.append(item);
      });
    }
    section.append(header,preference,stopList);
    itineraryPanel.replaceChildren(section);
  }

  async function load() {
    if (!active || document.body.dataset.guestPreview === 'true') return;
    const current = ++requestNumber;
    message.textContent = 'Loading deliveries…';
    try {
      const data = await invoke('GET');
      if (current !== requestNumber) return;
      latestDriverOrders = data.orders || [];
      for (const cleanup of activeTrackingCleanups) cleanup();
      activeTrackingCleanups.clear();
      list.replaceChildren();
      historyList()?.replaceChildren();
      if (app === 'driver') {
        const earnings = data.earningsSummary || { earned: 0, adjustments: 0, total: 0 };
        let earningsPanel = document.getElementById('driver-live-earnings-ledger');
        if (!earningsPanel) {
          earningsPanel = document.createElement('section');
          earningsPanel.id = 'driver-live-earnings-ledger';
          earningsPanel.className = 'driver-earnings-ledger panel';
          secondaryContent.append(earningsPanel);
        }
        earningsPanel.replaceChildren();
        const earningsTitle = document.createElement('h3'); earningsTitle.textContent = 'Earnings from completed deliveries';
        const earningsTotal = document.createElement('p'); earningsTotal.className = 'driver-earnings-total';
        earningsTotal.textContent = money(Number(earnings.earned || 0) / 100) + ' earned · 75% driver share';
        const earningsHint = document.createElement('p'); earningsHint.className = 'subtle';
        earningsHint.textContent = 'Only paid deliveries with verified recipient PIN and completed settlement appear here. Pending or failed deliveries are excluded. Payout requests are shown separately.';
        const ledgerList = document.createElement('div'); ledgerList.className = 'driver-earnings-entries';
        const entries = data.earningsLedger || [];
        if (!entries.length) {
          const empty = document.createElement('p'); empty.textContent = 'No settled delivery earnings yet. Earnings are credited after delivery completion, payment and recipient PIN verification.'; ledgerList.append(empty);
        } else {
          for (const entry of entries) {
            const row = document.createElement('article'); row.className = 'driver-earnings-entry';
            const title = document.createElement('strong'); title.textContent = entry.description || 'Earnings ledger entry';
            const detail = document.createElement('span'); detail.textContent = (entry.waybill ? 'Waybill ' + entry.waybill + ' · ' : '') + (entry.created_at ? new Date(entry.created_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' }) : '');
            const amount = document.createElement('b'); amount.textContent = money(Number(entry.amount_cents || 0) / 100);
            row.append(title, detail, amount); ledgerList.append(row);
          }
        }
        earningsPanel.append(earningsTitle, earningsTotal, earningsHint, ledgerList);
      }
      if(app==='driver'){
        const score=data.driverProfile||{};
        scorePanel.replaceChildren();
        const title=document.createElement('h3');title.textContent='Performance & Ratings';
        const main=document.createElement('div');main.className='driver-score-main';
        const value=document.createElement('strong');value.textContent=String(score.performance_score??100)+'/100';
        const tier=document.createElement('span');tier.className='driver-score-tier tier-'+(score.performance_tier||'gold');tier.textContent=String(score.performance_tier||'gold').replace('_',' ').toUpperCase();
        main.append(value,tier);
        const metrics=document.createElement('p');metrics.textContent='★ '+Number(score.average_rating??5).toFixed(2)+' average · '+Number(score.total_ratings||0)+' ratings · '+Number(score.on_time_percentage??100).toFixed(1)+'% on time · '+Number(score.completion_percentage??100).toFixed(1)+'% completion';
        const tips=document.createElement('p');tips.className='driver-score-tips';tips.textContent=Number(score.average_rating??5)<4.5?'Tip: communicate clearly, protect parcels and confirm delivery details with the recipient.':Number(score.on_time_percentage??100)<95?'Tip: plan pickup routes early and update customers if delayed.':Number(score.completion_percentage??100)<95?'Tip: accept only deliveries you can complete and report issues promptly.':'Great work. Keep punctual pickups, careful handling and verified proof of delivery.';
        const breakdown=document.createElement('p');breakdown.className='driver-score-breakdown';const dist=data.ratingBreakdown||{};breakdown.textContent='Recent star ratings · '+[1,2,3,4,5].map(n=>n+'★ '+Number(dist[String(n)]||0)).join('  ·  ');
        scorePanel.append(title,main,metrics,breakdown,tips);
      }
      if (app === 'driver' && data.driverProfile?.verification_status !== 'approved') {
        const notice = document.createElement('p');
        notice.textContent = 'Your driver application is awaiting verification. Dispatch access will be enabled after approval.';
        list.append(notice);
      }
      await loadIncomingOffers(data.orders || []);
      if (app === 'driver') await renderItinerary(data.routeStops || [], data.orders || [], data.driverProfile || {});
      if (!data.orders?.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No deliveries are currently assigned to this account.';
        list.append(empty);
      }

      for (const order of data.orders || []) render(order);
      if (requestedDriverWaybill && (data.orders || []).some(order => String(order.waybill) === requestedDriverWaybill)) selectedDriverWaybill = requestedDriverWaybill;
      syncDriverDeliveryPicker();
      document.dispatchEvent(new CustomEvent('dispatches-rendered', { detail: { orders: data.orders || [] } }));
      if (app === 'driver' && historyList() && !historyList().children.length) { const empty=document.createElement('p'); empty.textContent='No completed, failed or cancelled deliveries yet.'; historyList().append(empty); }
      if (app === 'driver' && !list.children.length) { const empty=document.createElement('p'); empty.textContent='No active deliveries are assigned right now.'; list.append(empty); }
      message.textContent = '';
    } catch (error) {
      if (current === requestNumber) message.textContent = error.message || 'Unable to load deliveries.';
    }
  }

  async function action(body, button) {
    const current = requestNumber;
    button.disabled = true;
    try {
      await invoke('POST', body);
      if (current !== requestNumber) return;
      await load();
      message.textContent = 'Delivery updated.';
    } catch (error) {
      if (current === requestNumber) message.textContent = error.message || 'Unable to update delivery.';
    } finally {
      button.disabled = false;
    }
  }

  function makeButton(parent, label, body) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => action(body, button));
    parent.append(button);
    return button;
  }

  function makeWaitingButton(parent, label, reason) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.disabled = true;
    button.setAttribute('aria-disabled', 'true');
    button.title = reason;
    button.className = 'delivery-action-waiting';
    parent.append(button);
    return button;
  }

  function addCashReceiptForm(order, parent) {
    const section = document.createElement('section');
    section.className = 'driver-cash-collection';
    const heading = document.createElement('h4');
    heading.textContent = 'Cash payment required before collection';
    const explanation = document.createElement('p');
    explanation.textContent = 'Collect the full booking total from the customer now. Ask the customer to sign below, then save the receipt. Pickup will unlock only after the receipt is verified.';
    const amount = document.createElement('strong');
    const amountCents = Number(order.customer_total_cents ?? Math.round(Number(order.price || 0) * 100));
    amount.textContent = 'Cash to collect: ' + money(amountCents / 100);
    const form = document.createElement('form');
    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Customer full name';
    const nameInput = document.createElement('input');
    nameInput.name = 'customer_signed_name';
    nameInput.maxLength = 120;
    nameInput.required = true;
    nameLabel.append(nameInput);
    const signatureLabel = document.createElement('label');
    signatureLabel.textContent = 'Customer signature';
    const canvas = document.createElement('canvas');
    canvas.className = 'driver-cash-signature';
    canvas.width = 720;
    canvas.height = 220;
    canvas.setAttribute('aria-label', 'Customer signature confirming cash payment');
    canvas.setAttribute('role', 'img');
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = 'Clear signature';
    clear.className = 'driver-cash-clear-signature';
    const status = document.createElement('p');
    status.className = 'driver-cash-receipt-status';
    status.setAttribute('role', 'status');
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Confirm cash received';
    submit.className = 'primary';
    const context = canvas.getContext('2d');
    context.strokeStyle = '#17212d';
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    let drawing = false;
    let signed = false;
    const point = event => {
      const rect = canvas.getBoundingClientRect();
      return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};
    };
    canvas.addEventListener('pointerdown', event => {
      drawing = true;
      canvas.setPointerCapture(event.pointerId);
      const p = point(event);
      context.beginPath();
      context.moveTo(p.x,p.y);
    });
    canvas.addEventListener('pointermove', event => {
      if (!drawing) return;
      const p = point(event);
      context.lineTo(p.x,p.y);
      context.stroke();
      signed = true;
    });
    for (const eventName of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(eventName,()=>{drawing=false;});
    clear.addEventListener('click',()=>{context.clearRect(0,0,canvas.width,canvas.height);signed=false;});
    signatureLabel.append(canvas);
    form.append(nameLabel,signatureLabel,clear,status,submit);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (!signed) { status.textContent='Ask the customer to sign before confirming cash.'; return; }
      if (submit.disabled) return;
      submit.disabled=true;
      status.textContent='Saving signed cash receipt…';
      try {
        const client=window.swiftHaulSupabase;
        if(!client)throw new Error('Secure account connection is unavailable. Reload the app.');
        const {data:authData,error:authError}=await client.auth.getUser();
        if(authError||!authData.user)throw new Error('Sign in again before recording cash.');
        const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Signature image could not be created.')),'image/png'));
        const safeWaybill=String(order.waybill).replace(/[^a-zA-Z0-9_-]/g,'_');
        const path=authData.user.id+'/'+safeWaybill+'-'+crypto.randomUUID()+'.png';
        const {error:uploadError}=await client.storage.from('driver-cash-receipts').upload(path,blob,{contentType:'image/png',upsert:false});
        if(uploadError)throw uploadError;
        const {data,error}=await client.functions.invoke('driver-cash-operations',{body:{
          action:'record_receipt',waybill:order.waybill,amount_cents:amountCents,
          customer_signed_name:nameInput.value.trim(),signature_object:path
        }});
        if(error||data?.error)throw new Error(data?.detail||data?.error||error?.message||'Cash receipt could not be saved.');
        status.textContent='Cash received and signed receipt recorded. Confirm pickup is now available.';
        await load();
      } catch(error) {
        status.textContent=error.message||'Unable to record cash receipt.';
        submit.disabled=false;
      }
    });
    section.append(heading,explanation,amount,form);
    parent.append(section);
  }

  function render(order) {
    const card = document.createElement('article');
    card.className = 'order';
  card.dataset.deliveryStatus = order.status || '';
    card.dataset.waybill = order.waybill;
    card.dataset.trackingCode = order.tracking_code || '';
    const title = document.createElement('h3');
    title.className = 'driver-parcel-waybill';
    title.textContent = order.waybill;
    const route = document.createElement('div');
    route.className = 'driver-parcel-route';
    const pickupRow = document.createElement('div');
    pickupRow.className = 'driver-parcel-stop';
    const pickupDot = document.createElement('span');
    pickupDot.className = 'driver-parcel-dot pickup';
    const pickupText = document.createElement('span');
    pickupText.textContent = order.pickup || 'Pickup address unavailable';
    pickupRow.append(pickupDot, pickupText);
    const dropoffRow = document.createElement('div');
    dropoffRow.className = 'driver-parcel-stop';
    const dropoffDot = document.createElement('span');
    dropoffDot.className = 'driver-parcel-dot dropoff';
    const dropoffText = document.createElement('span');
    dropoffText.textContent = order.dropoff || 'Drop-off address unavailable';
    dropoffRow.append(dropoffDot, dropoffText);
    route.append(pickupRow, dropoffRow);
    const summary = document.createElement('p');
    summary.textContent = [String(order.vehicle || '').toUpperCase(), 'Driver fare ' + money(order.price), order.payment_method === 'cash' && !order.paid_at ? 'Cash to collect ' + money(order.customer_total_cents == null ? order.price : Number(order.customer_total_cents) / 100) : ''].filter(Boolean).join(' · ');
    if (app === 'driver') {
      const customer=order.customer_display||{};
      const identity=document.createElement('div');identity.className='driver-customer-identity';
      const avatar=document.createElement('img');avatar.className='driver-customer-avatar';avatar.alt='Customer profile picture';avatar.hidden=true;
      const fallback=document.createElement('span');fallback.className='driver-customer-avatar';
      const customerName=String(customer.name||order.recipient||'Customer');
      fallback.textContent=customerName.split(/\\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'C';
      if(customer.avatar_url){avatar.src=customer.avatar_url;avatar.alt=customerName+' profile picture';avatar.hidden=false;fallback.hidden=true;avatar.onerror=()=>{avatar.hidden=true;fallback.hidden=false;};}
      const meta=document.createElement('div');meta.className='driver-customer-meta';
      const label=document.createElement('small');label.textContent='CUSTOMER';
      const name=document.createElement('strong');name.textContent=customerName;
      meta.append(label,name);identity.append(avatar,fallback,meta);card.append(identity);
      const details = document.createElement('details');
      details.className = 'driver-delivery-details';
      const detailsLabel = document.createElement('summary');
      detailsLabel.textContent = 'Delivery details';
      details.append(detailsLabel, summary);
      card.append(title, route, details);
    } else {
      card.append(title, route, summary);
    }
    const nextStep = document.createElement('section');
    nextStep.className = 'driver-next-step';
    nextStep.setAttribute('aria-label', 'Next delivery action');
    const nextStepLabel = document.createElement('span');
    nextStepLabel.className = 'driver-next-step-label';
    nextStepLabel.textContent = 'YOUR NEXT STEP';
    const nextStepDetail = document.createElement('p');
    nextStepDetail.className = 'driver-next-step-detail';
    const progress = document.createElement('ol');
    progress.className = 'driver-parcel-progress';
    progress.setAttribute('aria-label', 'Delivery progress');
    const progressNames = ['Accept', 'Pickup', 'On the way', 'Delivered'];
    const progressIndex = ({ assigned: 0, accepted: 1, picked_up: 2, in_transit: 2, delivered: 3 })[order.status] ?? 0;
    progressNames.forEach((name, index) => {
      const item = document.createElement('li');
      item.textContent = name;
      if (index < progressIndex || order.status === 'delivered') item.className = 'is-complete';
      else if (index === progressIndex) item.className = 'is-current';
      progress.append(item);
    });
    nextStep.append(nextStepLabel, progress, nextStepDetail);
    card.append(nextStep);

    // Driver-only delivery tracking. GPS is shown locally and securely shared for this assigned delivery.
    if (app === 'driver' && ['accepted', 'picked_up', 'in_transit'].includes(order.status)) {
      const pickup = { lat: Number(order.pickup_latitude), lng: Number(order.pickup_longitude) };
      const dropoff = { lat: Number(order.dropoff_latitude), lng: Number(order.dropoff_longitude) };
      const validPoint = point => Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
        Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 && !(point.lat === 0 && point.lng === 0);
      const tracking = document.createElement('section');
      tracking.className = 'driver-tracking';
      const trackingHead = document.createElement('div');
      trackingHead.className = 'tracking-head';
      const trackingTitle = document.createElement('h4');
      trackingTitle.textContent = order.status === 'accepted' ? 'Head to pickup' : 'Continue to drop-off';
      const trackingState = document.createElement('span');
      trackingState.className = 'tracking-state';
      trackingState.textContent = 'GPS not started';
      const mapToggle = document.createElement('button');
      mapToggle.type = 'button';
      mapToggle.className = 'tracking-map-tool';
      mapToggle.textContent = 'Show route map';
      trackingHead.append(trackingTitle, trackingState, mapToggle);

      const mapStage = document.createElement('div');
      mapStage.className = 'tracking-map-stage';
      mapStage.hidden = true;
      mapToggle.addEventListener('click',() => {
        mapStage.hidden = !mapStage.hidden;
        mapToggle.textContent = mapStage.hidden ? 'Show route map' : 'Hide route map';
        if (!mapStage.hidden && map && mapsApi) requestAnimationFrame(() => { mapsApi.event.trigger(map,'resize'); fitRoute(); });
      });
      const trackingMap = document.createElement('div');
      trackingMap.className = 'driver-tracking-map';
      trackingMap.setAttribute('role', 'region');
      trackingMap.setAttribute('aria-label', 'Live delivery route map');
      const mapTools = document.createElement('div');
      mapTools.className = 'tracking-map-tools';
      const recenter = document.createElement('button');
      recenter.type = 'button'; recenter.className = 'tracking-map-tool';
      recenter.textContent = '◎  Recenter';
      const expandMap = document.createElement('button');
      expandMap.type = 'button';
      expandMap.className = 'tracking-map-tool tracking-map-expand';
      expandMap.textContent = '⛶ Enlarge';
      let mapStagePlaceholder = null;
      let mapStageOriginalParent = mapStage.parentNode;
      expandMap.addEventListener('click', () => {
        if (mapStage.classList.contains('is-expanded')) {
          if (mapStagePlaceholder?.isConnected) mapStagePlaceholder.replaceWith(mapStage);
          else mapStageOriginalParent?.append(mapStage);
          mapStage.classList.remove('is-expanded');
          ['position','inset','width','height','maxHeight','minHeight','zIndex'].forEach(key => mapStage.style.removeProperty(key.replace(/[A-Z]/g, m => '-' + m.toLowerCase())));
          document.body.classList.remove('sh-map-expanded');
          expandMap.textContent = '⛶ Enlarge';
          mapStagePlaceholder = null;
        } else {
          mapStageOriginalParent = mapStage.parentNode;
          mapStagePlaceholder = document.createComment('Driver map position');
          mapStage.before(mapStagePlaceholder);
          document.body.append(mapStage);
          mapStage.classList.add('is-expanded');
          mapStage.style.position = 'fixed';
          mapStage.style.inset = '0';
          mapStage.style.width = '100vw';
          mapStage.style.height = '100dvh';
          mapStage.style.maxHeight = '100dvh';
          mapStage.style.minHeight = '100dvh';
          mapStage.style.zIndex = '2147483600';
          document.body.classList.add('sh-map-expanded');
          expandMap.textContent = '× Close map';
          expandMap.setAttribute('aria-label', 'Close full-screen route map');
        }
        requestAnimationFrame(() => requestAnimationFrame(() => { if (map && mapsApi) { mapsApi.event.trigger(map, 'resize'); fitRoute(); } }));
      });
      mapStage.style.position = 'relative';
      mapStage.style.isolation = 'isolate';
      mapTools.style.setProperty('position','absolute','important');
      mapTools.style.setProperty('top','12px','important');
      mapTools.style.setProperty('left','12px','important');
      mapTools.style.setProperty('right','12px','important');
      mapTools.style.setProperty('width','auto','important');
      mapTools.style.setProperty('height','44px','important');
      mapTools.style.setProperty('display','flex','important');
      mapTools.style.setProperty('align-items','flex-start','important');
      mapTools.style.setProperty('justify-content','space-between','important');
      mapTools.style.setProperty('z-index','2147483646','important');
      mapTools.style.setProperty('pointer-events','none','important');
      [recenter,expandMap].forEach(control=>{
        control.style.setProperty('position','relative','important');
        control.style.setProperty('inset','auto','important');
        control.style.setProperty('left','auto','important');
        control.style.setProperty('right','auto','important');
        control.style.setProperty('top','0','important');
        control.style.setProperty('margin','0','important');
        control.style.setProperty('transform','none','important');
        control.style.setProperty('max-width','calc(50% - 6px)','important');
        control.style.setProperty('pointer-events','auto','important');
        control.style.setProperty('z-index','2147483647','important');
        control.style.setProperty('white-space','nowrap','important');
      });
      mapTools.append(recenter, expandMap);
      const mapLegend = document.createElement('div');
      mapLegend.className = 'tracking-map-legend';
      mapLegend.innerHTML = '<span><i class="pickup-dot"></i> Pickup</span><span><i class="dropoff-dot"></i> Drop-off</span><span><i class="driver-dot"></i> You</span>';
      mapStage.append(trackingMap, mapTools, mapLegend);

      const tripSheet = document.createElement('div');
      tripSheet.className = 'tracking-trip-sheet';
      const etaRow = document.createElement('div');
      etaRow.className = 'tracking-eta-row';
      const etaBlock = document.createElement('div');
      etaBlock.className = 'tracking-eta';
      const etaValue = document.createElement('strong');
      etaValue.textContent = '—';
      const etaCaption = document.createElement('span');
      etaCaption.textContent = 'Estimated arrival';
      etaBlock.append(etaValue, etaCaption);
      const distanceBlock = document.createElement('div');
      distanceBlock.className = 'tracking-distance';
      const distanceValue = document.createElement('strong');
      distanceValue.textContent = 'Route pending';
      const distanceCaption = document.createElement('span');
      distanceCaption.textContent = 'Road distance';
      distanceBlock.append(distanceValue, distanceCaption);
      etaRow.append(etaBlock, distanceBlock);

      const routeProgress = document.createElement('div');
      routeProgress.className = 'tracking-route-progress';
      const progressTrack = document.createElement('div');
      progressTrack.className = 'tracking-progress-track';
      const progressFill = document.createElement('span');
      progressFill.className = 'tracking-progress-fill';
      progressTrack.append(progressFill);
      const routeLabels = document.createElement('div');
      routeLabels.className = 'tracking-route-labels';
      const pickupLabel = document.createElement('span');
      pickupLabel.textContent = order.pickup || 'Pickup location';
      const dropoffLabel = document.createElement('span');
      dropoffLabel.textContent = order.dropoff || 'Destination';
      routeLabels.append(pickupLabel, dropoffLabel);
      routeProgress.append(progressTrack, routeLabels);

      const trackingActions = document.createElement('div');
      trackingActions.className = 'tracking-actions';
      const startTracking = document.createElement('button');
      startTracking.type = 'button'; startTracking.className = 'primary';
      startTracking.textContent = 'Start GPS tracking';
      const stopTracking = document.createElement('button');
      stopTracking.type = 'button'; stopTracking.textContent = 'Stop';
      stopTracking.disabled = true;
      trackingActions.append(startTracking, stopTracking);
      const trackingNote = document.createElement('p');
      trackingNote.className = 'tracking-note';
      trackingNote.textContent = 'Start GPS tracking to share your live position with this delivery’s customer and authorised dispatch.';
      const trackingUpdated = document.createElement('small');
      trackingUpdated.className = 'tracking-updated';
      trackingUpdated.textContent = 'Allow location access to show your live position.';
      tripSheet.append(etaRow, routeProgress, trackingActions, trackingNote, trackingUpdated);
      tracking.append(trackingHead, mapStage, tripSheet);
      card.append(tracking);

      let map = null, driverMarker = null, accuracyRing = null, routeLine = null, watchId = null, mapsApi = null;
      let currentDriverPoint = null, currentDriverPosition = null;
      let lastLocationUploadAt = 0, locationUploadInFlight = false;
      const publishDeliveryLocation = async position => {
        if (!order.waybill || locationUploadInFlight || Date.now() - lastLocationUploadAt < 8000) return;
        const client = window.swiftHaulSupabase;
        if (!client) { trackingNote.textContent = 'Secure account connection unavailable. Your GPS is currently visible on this device only.'; return; }
        locationUploadInFlight = true;
        lastLocationUploadAt = Date.now();
        const coords = position.coords;
        try {
          const { data, error } = await client.functions.invoke('driver-location', { body: {
            waybill: order.waybill, sharing: true,
            latitude: coords.latitude, longitude: coords.longitude, accuracy_m: coords.accuracy
          }});
          if (error || data?.error) throw new Error(data?.error || error?.message || 'Secure location upload failed.');
          trackingNote.textContent = 'Live GPS is being shared securely with this delivery’s customer and authorised dispatch.';
        } catch (error) {
          trackingNote.textContent = 'GPS is visible on this device only. Customer and dispatch sharing failed: ' + error.message;
        } finally { locationUploadInFlight = false; }
      };
      const points = [];
      if (validPoint(pickup)) points.push([pickup.lat, pickup.lng]);
      if (validPoint(dropoff)) points.push([dropoff.lat, dropoff.lng]);
      let mapLoaded = false;
      const fitRoute = () => {
        if (!map || !points.length || !mapsApi) return;
        const all = [...points, ...(currentDriverPoint ? [currentDriverPoint] : [])];
        if (all.length > 1) { const bounds = new mapsApi.LatLngBounds(); all.forEach(([lat,lng]) => bounds.extend({lat,lng})); map.fitBounds(bounds,52); }
        else { map.setCenter({lat:all[0][0],lng:all[0][1]}); map.setZoom(14); }
      };
      const updateRoute = async origin => {
        if (!validPoint(dropoff) || !origin) return;
        try {
          const url = 'https://router.project-osrm.org/route/v1/driving/' + origin[1] + ',' + origin[0] + ';' + dropoff.lng + ',' + dropoff.lat + '?overview=full&geometries=geojson&steps=false';
          const response = await fetch(url, { headers: { Accept: 'application/json' } });
          if (!response.ok) throw new Error('Routing unavailable');
          const data = await response.json(), route = data.routes?.[0];
          if (!route) throw new Error('No road route found');
          if (routeLine && mapsApi) routeLine.setPath(route.geometry.coordinates.map(([lng,lat])=>({lat,lng})));
          const km = route.distance / 1000;
          distanceValue.textContent = km < 10 ? km.toFixed(1) + ' km' : Math.round(km) + ' km';
          const mins = Math.max(1, Math.round(route.duration / 60));
          etaValue.textContent = mins >= 60 ? Math.floor(mins / 60) + ' hr ' + (mins % 60) + ' min' : mins + ' min';
          etaCaption.textContent = 'Estimated driving time'; distanceCaption.textContent = 'Road distance · route estimate';
        } catch { distanceValue.textContent = 'Unavailable'; etaValue.textContent = '—'; etaCaption.textContent = 'ETA unavailable'; distanceCaption.textContent = 'Road routing service unavailable'; }
      };
      const showPosition = position => {
        currentDriverPosition = position;
        publishDeliveryLocation(position);
        const coords = position.coords;
        currentDriverPoint = [coords.latitude, coords.longitude];
        if (map && mapLoaded && mapsApi) {
          const point={lat:coords.latitude,lng:coords.longitude};
          if (!driverMarker) driverMarker = window.SwiftHaulGoogleMaps.createVehicleMarker(map,mapsApi,point,'Your vehicle location');
          else driverMarker.setPosition(point);
          if (!accuracyRing) accuracyRing = new mapsApi.Circle({map,center:point,radius:Math.max(10,coords.accuracy||10),strokeColor:'#176b52',strokeOpacity:.7,strokeWeight:1,fillColor:'#176b52',fillOpacity:.06,clickable:false,zIndex:1});
          else {accuracyRing.setCenter(point);accuracyRing.setRadius(Math.max(10,coords.accuracy||10));}
        }
        trackingState.textContent = '● GPS active';
        trackingUpdated.textContent = 'Updated ' + new Date(position.timestamp).toLocaleTimeString('en-ZA') + ' · accuracy ±' + Math.round(coords.accuracy || 0) + ' m';
        progressFill.style.width = order.status === 'in_transit' ? '68%' : order.status === 'picked_up' ? '45%' : '18%';
        if (order.status === 'in_transit') updateRoute([coords.latitude, coords.longitude]);
      };
      if (window.SwiftHaulGoogleMaps && points.length) {
        window.SwiftHaulGoogleMaps.load().then(maps => {
          if (!trackingMap.isConnected) return;
          mapsApi=maps;
          map=new maps.Map(trackingMap,{center:{lat:points[0][0],lng:points[0][1]},zoom:12,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,zoomControl:true,gestureHandling:'greedy',backgroundColor:'#17212b',styles:window.SwiftHaulGoogleMaps?.darkStyles||[]});
          const addPin=(point,title,color)=>new maps.Marker({map,position:{lat:point[0],lng:point[1]},title,icon:{path:maps.SymbolPath.CIRCLE,scale:10,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeWeight:3}});
          if(validPoint(pickup))addPin([pickup.lat,pickup.lng],'Pickup','#e9edf2');
          if(validPoint(dropoff))addPin([dropoff.lat,dropoff.lng],'Drop-off','#9eb6d4');
          routeLine=new maps.Polyline({map,path:points.map(([lat,lng])=>({lat,lng})),strokeColor:'#42d7ff',strokeOpacity:1,strokeWeight:6});
          mapLoaded=true;fitRoute();if(points.length===2)updateRoute(order.status==='in_transit'&&currentDriverPoint?currentDriverPoint:[pickup.lat,pickup.lng]);
          if(currentDriverPosition)showPosition(currentDriverPosition);
          maps.event.addListener(map,'tilesloaded',()=>{trackingMap.dataset.googleMapReady='true';});
        }).catch(error=>{trackingNote.textContent=error.message+' Pickup and drop-off details remain available.';});
      } else { trackingMap.hidden=true; trackingNote.textContent='A route map needs valid pickup and destination coordinates. GPS can still be checked on this device.'; }
      startTracking.addEventListener('click', () => {
        if (!navigator.geolocation) {
          trackingState.textContent = 'GPS unavailable';
          trackingUpdated.textContent = 'This browser does not support device location.';
          return;
        }
        if (watchId !== null) return;
        trackingState.textContent = 'Getting GPS fix…';
        trackingNote.textContent = 'Connecting secure customer and dispatch sharing…';
        startTracking.disabled = true;
        navigator.geolocation.getCurrentPosition(position => {
          showPosition(position);
          startTracking.disabled = true;
          stopTracking.disabled = false;
          watchId = navigator.geolocation.watchPosition(showPosition, error => {
            trackingState.textContent = 'GPS signal interrupted';
            trackingUpdated.textContent = error.code === 1
              ? 'Location permission denied. Enable location access in browser settings.'
              : 'GPS refresh failed. Check device location services.';
            startTracking.disabled = false; stopTracking.disabled = true;
            if (watchId !== null) navigator.geolocation.clearWatch(watchId);
            watchId = null;
          }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
        }, error => {
          trackingState.textContent = 'GPS permission needed';
          trackingUpdated.textContent = error.code === 1
            ? 'Allow location access to start tracking.'
            : 'Could not get a GPS fix. Check device location services.';
          startTracking.disabled = false;
        }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      });
      stopTracking.addEventListener('click', () => {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        watchId = null;
        trackingState.textContent = 'Tracking paused';
        trackingUpdated.textContent = 'GPS updates have stopped on this device.';
        const client = window.swiftHaulSupabase;
        if (client && order.waybill) client.functions.invoke('driver-location', { body: { waybill: order.waybill, sharing: false } })
          .then(({data,error}) => { trackingNote.textContent = error || data?.error ? 'Device tracking stopped. The server could not confirm that sharing was stopped.' : 'Live location sharing has been stopped for this delivery.'; })
          .catch(() => { trackingNote.textContent = 'Device tracking stopped. Server sharing status could not be confirmed.'; });
        startTracking.disabled = false; stopTracking.disabled = true;
      });
      recenter.addEventListener('click', () => {
        if (map && currentDriverPoint) { map.panTo({lat:currentDriverPoint[0],lng:currentDriverPoint[1]}); map.setZoom(16); }
        else fitRoute();
      });
      const cleanupTracking = () => {
        if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
        watchId = null;
        if (map && mapsApi) mapsApi.event.clearInstanceListeners(map); if (driverMarker) driverMarker.setMap(null); if (accuracyRing) accuracyRing.setMap(null); if (routeLine) routeLine.setMap(null); map = null;
        activeTrackingCleanups.delete(cleanupTracking);
      };
      activeTrackingCleanups.add(cleanupTracking);
    }
    if (app !== 'driver') {
      for (const [kind,label] of [['pickup','Pickup'],['dropoff','Drop-off']]) {
        const lat = order[kind + '_latitude'], lng = order[kind + '_longitude'];
        if (lat == null || lng == null || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) continue;
        const location = document.createElement('p');
        location.textContent = label + ' coordinates: ' + Number(lat).toFixed(6) + ', ' + Number(lng).toFixed(6);
        card.append(location);
        const mapLink = document.createElement('a');
        mapLink.href = 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng);
        mapLink.target = '_blank'; mapLink.rel = 'noopener noreferrer'; mapLink.textContent = 'Open ' + label.toLowerCase() + ' pin in Maps';
        card.append(mapLink);
      }
    }

    if (order.scheduled_at) {
      const scheduled = document.createElement('p');
      scheduled.textContent = 'Requested pickup: ' + new Date(order.scheduled_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
      card.append(scheduled);
    }
    if (order.proof && app === 'company') {
      const proof = document.createElement('p');
      proof.textContent = 'Proof of delivery received' + (order.proof.recipient_name ? ' · ' + order.proof.recipient_name : '') + '.';
      card.append(proof);
    }
    if (order.status === 'failed' && order.failure_reason) {
      const reason = document.createElement('p');
      reason.textContent = 'Failure reason: ' + order.failure_reason;
      card.append(reason);
    }

    if (app === 'driver') {
      const nextCopy = {
        assigned: 'Review the route, then accept this delivery to begin.',
        accepted: order.arrived_pickup_at ? (order.paid_at || order.payment_method === 'cash' ? 'Pickup arrival is saved. Confirm pickup when the parcel is ready.' : 'Pickup arrival is saved. Waiting for customer payment before pickup.') : 'Travel to the pickup address. Tap the button here when you arrive.',
        picked_up: 'The parcel is collected. Start the trip to the delivery address.',
        in_transit: order.arrived_dropoff_at ? 'Drop-off arrival is saved. Complete the recipient and proof-of-delivery steps below.' : 'Travel to the drop-off address. Tap the button here when you arrive.'
      };
      nextStepDetail.textContent = nextCopy[order.status] || 'Follow the delivery details below.';
      if (order.recipient) {
        const recipient = document.createElement('p');
        recipient.textContent = 'Recipient: ' + order.recipient;
        card.append(recipient);
      }
      if (order.status === 'assigned') makeButton(nextStep, 'Accept delivery', { waybill: order.waybill, action: 'accept' });
      if (order.status === 'accepted') {
        if (!order.arrived_pickup_at) {
          makeButton(nextStep, "I've arrived at pickup", { waybill: order.waybill, action: 'arrive_pickup' });
          const arrivalHint = document.createElement('p');
          arrivalHint.className = 'delivery-payment-wait';
          arrivalHint.textContent = 'Save your arrival at the pickup address first. Pickup confirmation becomes available after that is recorded.';
          nextStep.append(arrivalHint);
        } else if (order.paid_at) {
          const arrived = document.createElement('p');
          arrived.className = 'delivery-checkpoint-saved';
          arrived.textContent = 'Pickup arrival recorded · Payment confirmed · ' + new Date(order.arrived_pickup_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
          nextStep.append(arrived);
          makeButton(nextStep, 'Confirm pickup', { waybill: order.waybill, action: 'pickup' });
        } else {
          if (order.payment_method === 'cash') addCashReceiptForm(order, nextStep);
          const arrived = document.createElement('p');
          arrived.className = 'delivery-checkpoint-saved';
          arrived.textContent = 'Pickup arrival recorded. Waiting for customer payment before pickup confirmation.';
          nextStep.append(arrived);
          const waiting = document.createElement('p');
          waiting.className = 'delivery-payment-wait';
          waiting.textContent = order.payment_method === 'card'
            ? 'Waiting for Paystack payment confirmation before pickup.'
            : 'Waiting for the customer to choose Paystack or cash before pickup.';
          nextStep.append(waiting);
          makeWaitingButton(nextStep, 'Confirm pickup', 'This becomes available after the customer payment is confirmed. No pickup action has been sent.');
        }
      }
      if (order.status === 'picked_up') makeButton(nextStep, 'Start delivery', { waybill: order.waybill, action: 'in_transit' });
      if (order.status === 'in_transit') {
        if (!order.arrived_dropoff_at) {
          makeButton(nextStep, "I've arrived at drop-off", { waybill: order.waybill, action: 'arrive_dropoff' });
          const arrivalHint = document.createElement('p');
          arrivalHint.className = 'delivery-payment-wait';
          arrivalHint.textContent = 'Record your arrival at the delivery address. You can then confirm delivery with the recipient PIN.';
          nextStep.append(arrivalHint);
        } else {
          const arrived = document.createElement('p');
          arrived.className = 'delivery-checkpoint-saved';
          arrived.textContent = 'Drop-off arrival recorded · ' + new Date(order.arrived_dropoff_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
          nextStep.append(arrived);
        }
        if (order.proof) {
          const proofNote = document.createElement('p');
          proofNote.textContent = 'Proof photo uploaded' + (order.proof.recipient_name ? ' · Recipient: ' + order.proof.recipient_name : '') + '.';
          card.append(proofNote);
          const form = document.createElement('form');
          const label = document.createElement('label');
          label.textContent = 'Recipient four-digit PIN';
          const pin = document.createElement('input');
          pin.name = 'pin';
          pin.inputMode = 'numeric';
          pin.pattern = '[0-9]{4}';
          pin.maxLength = 4;
          pin.required = true;
          pin.autocomplete = 'off';
          label.append(pin);
          const submit = document.createElement('button');
          submit.type = 'submit';
          submit.textContent = 'Confirm delivery';
          form.append(label, submit);
          form.addEventListener('submit', event => {
            event.preventDefault();
            action({ waybill: order.waybill, action: 'complete', pin: pin.value }, submit);
            pin.value = '';
          });
          card.append(form);
        } else {
          const form = document.createElement('form');
          const cameraLabel = document.createElement('label');
          cameraLabel.textContent = 'Take a photo with your camera';
          const camera = document.createElement('input');
          camera.type = 'file';
          camera.accept = 'image/*';
          camera.setAttribute('capture', 'environment');
          cameraLabel.append(camera);
          const fileLabel = document.createElement('label');
          fileLabel.textContent = 'Or choose an existing photo';
          const file = document.createElement('input');
          file.type = 'file';
          file.accept = 'image/jpeg,image/png,image/webp';
          fileLabel.append(file);
          const recipientLabel = document.createElement('label');
          recipientLabel.textContent = 'Recipient name (optional)';
          const recipient = document.createElement('input');
          recipient.maxLength = 120;
          recipientLabel.append(recipient);
          const notesLabel = document.createElement('label');
          notesLabel.textContent = 'Delivery notes (optional)';
          const notes = document.createElement('input');
          notes.maxLength = 500;
          notesLabel.append(notes);
          const submit = document.createElement('button');
          submit.type = 'submit';
          submit.textContent = 'Save proof photo';
          form.append(cameraLabel, fileLabel, recipientLabel, notesLabel, submit);
          form.addEventListener('submit', async event => {
            event.preventDefault();
            const selected = camera.files?.[0] || file.files?.[0];
            if (!selected) return;
            if (selected.size > 10 * 1024 * 1024) {
              message.textContent = 'Choose an image smaller than 10 MB.';
              return;
            }
            submit.disabled = true;
            message.textContent = 'Uploading proof photo…';
            try {
              const client = window.swiftHaulSupabase;
              const { data: upload, error: initError } = await client.functions.invoke('pod-upload', {
                body: { action: 'create', waybill: order.waybill, content_type: selected.type, size: selected.size }
              });
              if (initError || upload?.error) throw new Error(upload?.error || initError.message);
              const { error: storageError } = await client.storage.from('delivery-proof')
                .uploadToSignedUrl(upload.path, upload.token, selected, { contentType: selected.type, upsert: false });
              if (storageError) throw storageError;
              const { data: confirmed, error: confirmError } = await client.functions.invoke('pod-upload', {
                body: { action: 'confirm', waybill: order.waybill, path: upload.path, recipient_name: recipient.value, notes: notes.value }
              });
              if (confirmError || confirmed?.error) throw new Error(confirmed?.error || confirmError.message);
              await load();
              message.textContent = 'Proof photo uploaded. Enter the recipient PIN to complete delivery.';
            } catch (error) {
              message.textContent = error.message || 'Unable to upload proof photo.';
            } finally {
              submit.disabled = false;
            }
          });
          card.append(form);
        }
      }
      if (['accepted', 'picked_up', 'in_transit'].includes(order.status)) {
        const form = document.createElement('form');
        const label = document.createElement('label');
        label.textContent = 'Reason delivery cannot be completed';
        const reason = document.createElement('input');
        reason.maxLength = 300;
        reason.required = true;
        label.append(reason);
        const submit = document.createElement('button');
        submit.type = 'submit';
        submit.textContent = 'Report failed delivery';
        form.append(label, submit);
        form.addEventListener('submit', event => {
          event.preventDefault();
          action({ waybill: order.waybill, action: 'fail', reason: reason.value.trim() }, submit);
        });
        card.append(form);
      }
    } else if (!['delivered', 'failed', 'cancelled'].includes(order.status)) {
      const form = document.createElement('form');
      const label = document.createElement('label');
      label.textContent = 'Approved driver account ID';
      const id = document.createElement('input');
      id.required = true;
      id.maxLength = 36;
      id.pattern = '[0-9a-fA-F-]{36}';
      label.append(id);
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.textContent = 'Assign driver';
      form.append(label, submit);
      form.addEventListener('submit', event => {
        event.preventDefault();
        action({ waybill: order.waybill, action: 'assign', driver_id: id.value.trim() }, submit);
      });
      card.append(form);
    }
    if (app === 'driver' && ['delivered','failed','cancelled'].includes(order.status) && historyList()) { const history=historyList(); if(history.children.length===1 && history.firstElementChild?.textContent?.includes('No completed')) history.replaceChildren(); history.append(card); }
    else list.append(card);
  }

  refresh.addEventListener('click', load);
  // Offer cards refresh independently of the full delivery list so a new request
  // can appear promptly without repeatedly reloading profile and financial data.
  setInterval(() => {
    if(active&&app==='driver'&&!document.hidden) loadIncomingOffers(latestDriverOrders);
  },10000);
  document.addEventListener('account-ready', () => { active = true; load(); });
  document.addEventListener('account-cleared', () => {
    active = false;
    closeOfferSheet();
    seenOfferIds.clear();
    latestDriverOrders=[];
    for(const timer of offerCountdowns)clearInterval(timer);
    offerCountdowns=[];
    offerPanel.replaceChildren();
    requestNumber++;
    for (const cleanup of activeTrackingCleanups) cleanup();
    activeTrackingCleanups.clear();
    list.replaceChildren();
    historyList()?.replaceChildren();
    message.textContent = '';
  });
  document.addEventListener('guest-preview', () => {
    active = false;
    closeOfferSheet();
    seenOfferIds.clear();
    latestDriverOrders=[];
    requestNumber++;
    list.replaceChildren();
    historyList()?.replaceChildren();
    message.textContent = 'Sign in to access assigned deliveries and company dispatch.';
  });
}
