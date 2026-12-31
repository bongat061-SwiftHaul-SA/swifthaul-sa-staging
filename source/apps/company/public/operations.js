(() => {
const app = document.body.dataset.app;
  if(app==='company'&&!document.getElementById('company-dispatch-identity-style')){
    const style=document.createElement('style');style.id='company-dispatch-identity-style';
    style.textContent=`
      .company-dispatch-people{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:12px 0}
      .company-dispatch-person{display:flex;align-items:center;gap:9px;min-width:0;padding:10px;border:1px solid #3a4653;border-radius:13px;background:#202b37}
      .company-dispatch-avatar{width:42px;height:42px;flex:0 0 42px;border-radius:50%;object-fit:cover;background:#dce3e9;color:#17212d;display:grid;place-items:center;font-weight:900}
      .company-dispatch-person-meta{min-width:0}.company-dispatch-person-meta small,.company-dispatch-person-meta strong,.company-dispatch-person-meta span{display:block}
      .company-dispatch-person-meta small{font-size:10px;letter-spacing:.07em;color:#aebdca}.company-dispatch-person-meta strong{font-size:13px;overflow-wrap:anywhere}.company-dispatch-person-meta span{font-size:11px;color:#c5d0da;overflow-wrap:anywhere;margin-top:2px}
      @media(max-width:560px){.company-dispatch-people{grid-template-columns:1fr}}
    `;
    document.head.append(style);
  }
if (app === 'driver' || app === 'company') {
  const panel = document.getElementById('dispatches');
  const heading = panel.querySelector('h2');
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.textContent = 'Refresh deliveries';
  const qualityPanel = document.createElement('section');
  qualityPanel.className = 'admin-quality-panel';
  const overview = document.createElement('section');
  overview.className = 'dispatch-overview';
  const filters = document.createElement('div');
  filters.className = 'dispatch-toolbar';
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Search waybill, pickup, drop-off or driver…';
  search.setAttribute('aria-label', 'Search deliveries');
  const statusFilter = document.createElement('select');
  statusFilter.setAttribute('aria-label', 'Filter deliveries by status');
  statusFilter.innerHTML = '<option value="all">All deliveries</option><option value="pending">Awaiting assignment</option><option value="assigned">Assigned</option><option value="accepted">Accepted</option><option value="picked_up">Picked up</option><option value="in_transit">In transit</option><option value="delivered">Delivered</option><option value="failed">Failed delivery</option><option value="cancelled">Cancelled</option>';
  filters.append(search, statusFilter);
  const list = document.createElement('div');
  list.className = 'operations-list';
  panel.replaceChildren(heading, refresh, message, overview, filters, qualityPanel, list);

  function filterDispatchCards() {
    const query = search.value.trim().toLowerCase();
    for (const card of list.children) {
      const statusMatch = statusFilter.value === 'all' || card.dataset.deliveryStatus === statusFilter.value;
      const queryMatch = !query || (card.dataset.searchText || '').includes(query);
      card.hidden = !(statusMatch && queryMatch);
    }
  }
  search.addEventListener('input', filterDispatchCards);
  statusFilter.addEventListener('change', filterDispatchCards);

  function drawDispatchOverview(orders = []) {
    const counts = {
      pending: orders.filter(o => ['pending','awaiting_assignment'].includes(o.status) && !o.driver_user_id).length,
      assigned: orders.filter(o => o.status === 'assigned').length,
      active: orders.filter(o => ['accepted','picked_up','in_transit'].includes(o.status)).length,
      delivered: orders.filter(o => o.status === 'delivered').length
    };
    overview.replaceChildren();
    const head = document.createElement('div');
    head.className = 'dispatch-overview-heading';
    const label = document.createElement('strong'); label.textContent = 'Live dispatch overview';
    const hint = document.createElement('span'); hint.textContent = 'Refresh to sync latest booking activity';
    head.append(label,hint);
    const tiles = document.createElement('div'); tiles.className = 'dispatch-stat-grid';
    for (const [labelText,value,key] of [['Needs assignment',counts.pending,'pending'],['Assigned',counts.assigned,'assigned'],['In progress',counts.active,'active'],['Delivered',counts.delivered,'delivered']]) {
      const tile = document.createElement('button'); tile.type = 'button'; tile.className = 'dispatch-stat-tile';
      const name = document.createElement('span'); name.textContent = labelText;
      const count = document.createElement('strong'); count.textContent = value;
      const hint = document.createElement('small'); hint.textContent = 'View deliveries';
      tile.append(name,count,hint);
      tile.addEventListener('click', () => {
        statusFilter.value = key === 'active' ? 'all' : key;
        filterDispatchCards();
        if (key === 'active') for (const card of list.children) card.hidden = !(['accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus) && (!search.value.trim() || (card.dataset.searchText||'').includes(search.value.trim().toLowerCase())));
        list.scrollIntoView({behavior:'smooth',block:'start'});
      });
      tiles.append(tile);
    }
    overview.append(head,tiles);
  }

  // Render the redesigned board shell immediately; account-ready replaces the
  // placeholder counts and loads secured booking data without waiting for a refresh click.
  drawDispatchOverview([]);
  message.textContent = 'Waiting for a verified Company Admin session to load live deliveries…';

  let active = false;
  let requestNumber = 0;
  let gpsRefreshTimer = null;
  let dispatchPollTimer = null;
  let knownBookingWaybills = null;
  let notificationBanner = null;

  function announceNewBookings(bookings) {
    if (!bookings.length) return;
    const count = bookings.length;
    const first = bookings[0];
    if (!notificationBanner) {
      notificationBanner = document.createElement('section');
      notificationBanner.className = 'company-new-booking-alert';
      notificationBanner.setAttribute('role', 'alert');
      notificationBanner.style.cssText = 'position:sticky;top:10px;z-index:30;margin:10px 0;padding:14px 16px;border:1px solid #bfc8d2;border-radius:14px;background:#202833;color:#f7f8fa;box-shadow:0 8px 24px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:space-between;gap:12px';
      panel.insertBefore(notificationBanner, panel.children[1] || null);
    }
    notificationBanner.replaceChildren();
    const copy = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = count === 1 ? 'New dispatch booking received' : count + ' new dispatch bookings received';
    const detail = document.createElement('p');
    detail.style.cssText = 'margin:4px 0 0;font-size:13px;color:#d5dbe2';
    detail.textContent = count === 1 ? first.waybill + ' · ' + (first.pickup || 'Pickup') + ' → ' + (first.dropoff || 'Drop-off') : 'Open the dispatch board to review the new bookings.';
    copy.append(title, detail);
    const open = document.createElement('button');
    open.type = 'button'; open.textContent = 'View bookings';
    open.addEventListener('click', () => { notificationBanner.remove(); notificationBanner = null; panel.scrollIntoView({behavior:'smooth',block:'start'}); });
    const dismiss = document.createElement('button');
    dismiss.type = 'button'; dismiss.textContent = '×'; dismiss.setAttribute('aria-label','Dismiss new booking alert');
    dismiss.addEventListener('click', () => { notificationBanner.remove(); notificationBanner = null; });
    notificationBanner.append(copy, open, dismiss);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('SwiftHaul · New dispatch booking', { body: detail.textContent, tag: 'swifthaul-new-booking-' + first.waybill }); } catch {}
    }
  }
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
    if (error) {
      let detail = data?.error;
      if (!detail && error.context && typeof error.context.json === 'function') {
        try { detail = (await error.context.json())?.error; } catch {}
      }
      throw new Error(detail || error.message || 'Dispatch request failed.');
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function load() {
    if (!active || document.body.dataset.guestPreview === 'true') return;
    const current = ++requestNumber;
    message.textContent = 'Loading deliveries…';
    try {
      const data = await invoke('GET');
      if (current !== requestNumber) return;
      if (app === 'company') {
        const latest = (data.orders || []).filter(order => !order.refunded_at && ['pending','awaiting_assignment'].includes(order.status));
        if (knownBookingWaybills === null) knownBookingWaybills = new Set((data.orders || []).map(order => order.waybill));
        else {
          const fresh = latest.filter(order => !knownBookingWaybills.has(order.waybill));
          for (const order of (data.orders || [])) knownBookingWaybills.add(order.waybill);
          announceNewBookings(fresh);
        }
      }
      qualityPanel.replaceChildren();
      const qHead=document.createElement('h3');qHead.textContent='Quality & Ratings';
      const qFilter=document.createElement('select');qFilter.setAttribute('aria-label','Filter quality alerts');qFilter.innerHTML='<option value="all">All quality alerts</option><option value="high">High priority</option><option value="critical">Critical only</option>';
      const qList=document.createElement('div');qList.className='admin-quality-list';
      const alerts=data.qualityAlerts||[],scores=new Map((data.driverScores||[]).map(x=>[x.user_id,x]));
      const drawQuality=()=>{qList.replaceChildren();const filtered=alerts.filter(a=>qFilter.value==='all'||a.priority===qFilter.value);if(!filtered.length){const empty=document.createElement('p');empty.textContent='No quality alerts match this filter.';qList.append(empty);}for(const alert of filtered){const card=document.createElement('article');card.className='admin-quality-card';const score=scores.get(alert.driver_id)||{};const h=document.createElement('strong');h.textContent=alert.priority.toUpperCase()+' · '+alert.reason;const detail=document.createElement('p');detail.textContent='Order '+alert.order_id+' · Driver score '+(score.performance_score??'—')+'/100 · '+(score.performance_tier||'unrated');const tags=document.createElement('p');tags.textContent=(alert.tags||[]).join(' · ');card.append(h,detail,tags);qList.append(card);}};
      qFilter.addEventListener('change',drawQuality);qualityPanel.append(qHead,qFilter,qList);drawQuality();
      list.replaceChildren();
      if(app==='company'){
        drawDispatchOverview(data.orders || []);
        search.value = '';
        statusFilter.value = 'all';
        const waybillInput=document.getElementById('offer-waybill');
        if(waybillInput){
          let choices=document.getElementById('offer-waybill-options');
          if(!choices){choices=document.createElement('datalist');choices.id='offer-waybill-options';waybillInput.setAttribute('list',choices.id);waybillInput.insertAdjacentElement('afterend',choices);}
          choices.replaceChildren();
          for(const booking of (data.orders||[]).filter(item=>item.status==='pending'&&!item.driver_user_id&&!item.refunded_at)){
            const option=document.createElement('option');option.value=booking.waybill;option.label=(booking.pickup||'Pickup')+' → '+(booking.dropoff||'Drop-off');choices.append(option);
          }
        }
      }
      if (app === 'driver' && data.driverProfile?.verification_status !== 'approved') {
        const notice = document.createElement('p');
        notice.textContent = 'Your driver application is awaiting verification. Dispatch access will be enabled after approval.';
        list.append(notice);
      }
      if (!data.orders?.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No deliveries are currently assigned to this account.';
        list.append(empty);
      }
      for (const order of data.orders || []) render(order, data.driverOrderCounts || {}, data.orders || [], data.fleetRouteStops || [], data.approvedDrivers || [], data.stagingTestDrivers || []);
      message.textContent = '';
    } catch (error) {
      if (current === requestNumber) message.textContent = error.message || 'Unable to load deliveries.';
    }
  }

  async function action(body, button, feedback = null) {
    const current = requestNumber;
    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = body.action === 'assign' ? 'Assigning…' : 'Saving…';
    message.textContent = body.action === 'assign' ? 'Assigning driver…' : 'Updating delivery…';
    if (feedback) feedback.textContent = 'Sending the assignment request securely…';
    try {
      const result = await invoke('POST', body);
      if (body.action === 'assign' && result?.assigned !== true) {
        throw new Error('The server did not confirm this assignment. Refresh the dispatch list and try again.');
      }
      if (body.action === 'counter_offer_decision' && result?.updated !== true) {
        throw new Error('The server did not confirm the counteroffer decision. Refresh and try again.');
      }
      if (current !== requestNumber) return;
      if (feedback) feedback.textContent = body.action === 'assign'
        ? 'Assignment confirmed. Refreshing the dispatch list…'
        : 'Update saved. Refreshing the dispatch list…';
      await load();
      message.textContent = body.action === 'assign' ? 'Driver assignment confirmed.' : 'Delivery updated.';
      if (feedback) feedback.textContent = body.action === 'assign'
        ? 'Driver assigned successfully. The booking should now show as Assigned.'
        : 'Update saved successfully.';
    } catch (error) {
      const detail = error.message || 'Unable to update delivery.';
      if (current === requestNumber) message.textContent = detail;
      if (feedback) feedback.textContent = detail;
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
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

  function appendAdminDeliveryProgress(card, order) {
    const stages = ['Booking received','Driver assigned','Driver accepted','Picked up','On the way','Delivered'];
    const status = order.status;
    const stageIndex = ({pending:0,awaiting_assignment:0,assigned:1,accepted:2,picked_up:3,in_transit:4,delivered:5})[status] ?? (order.completed_at ? 5 : 0);
    const section = document.createElement('section');
    section.className = 'admin-delivery-progress';
    section.setAttribute('aria-label','Recorded delivery progress');
    const heading = document.createElement('div');
    heading.className = 'admin-progress-heading';
    const title = document.createElement('strong'); title.textContent = 'Delivery progress';
    const current = document.createElement('span');
    current.textContent = status === 'failed' ? 'Delivery issue' : status === 'cancelled' ? 'Cancelled' : statusLabel(status);
    heading.append(title,current);
    const list = document.createElement('ol');
    list.className = 'admin-progress-steps';
    stages.forEach((label,index)=>{
      const item=document.createElement('li');
      item.className=index<stageIndex?'is-complete':index===stageIndex?'is-current':'';
      if(index===stageIndex)item.setAttribute('aria-current','step');
      const marker=document.createElement('span');marker.className='admin-progress-marker';marker.setAttribute('aria-hidden','true');
      const text=document.createElement('span');text.textContent=label;
      item.append(marker,text);list.append(item);
    });
    const note=document.createElement('p');
    note.className='admin-progress-note';
    note.textContent=status==='failed'?'Delivery is marked failed. Review the delivery record and any submitted evidence.'
      :status==='cancelled'?'This booking is cancelled.'
      :status==='delivered'||order.completed_at?'Delivery is marked complete in the saved booking record.'
      :status==='in_transit'?'Driver has started the delivery journey.'
      :status==='picked_up'?'Pickup has been recorded. Delivery has not yet been marked in transit.'
      :status==='accepted'?'Driver acceptance is saved. The next recorded stage is pickup.'
      :status==='assigned'?'Driver assigned. Waiting for acceptance.'
      :'Booking received. Awaiting driver assignment.';
    section.append(heading,list,note);
    card.append(section);
  }

  function render(order, driverOrderCounts = {}, allOrders = [], fleetRouteStops = [], approvedDrivers = [], stagingTestDrivers = []) {
    const card = document.createElement('article');
    card.className = 'order';
  card.dataset.deliveryStatus = order.status || '';
    card.dataset.searchText = [order.waybill,order.pickup,order.dropoff,order.vehicle,order.status,order.driver_user_id].filter(Boolean).join(' ').toLowerCase();
    const title = document.createElement('h3');
    title.textContent = order.waybill;
    const route = document.createElement('p');
    route.textContent = order.pickup + ' → ' + order.dropoff;
    const summary = document.createElement('p');
    const platformFee = Number(order.platform_fee_cents || 0) / 100;
    const customerTotal = Number(order.customer_total_cents ?? (Math.round(Number(order.price || 0) * 100) + Number(order.platform_fee_cents || 0))) / 100;
    summary.textContent = [
      String(order.vehicle || '').toUpperCase(),
      'Delivery fare ' + money(order.price),
      'Platform fee ' + money(platformFee),
      'Customer total ' + money(customerTotal),
      statusLabel(order.status),
      order.paid_at ? 'Paid' : 'Payment pending'
    ].filter(Boolean).join(' · ');
    card.append(title, route, summary);
    if (app === 'company') appendAdminDeliveryProgress(card, order);
    if(app==='company'&&order.waybill){
      const waybillRow=document.createElement('p');
      waybillRow.className='dispatch-waybill-reference';
      waybillRow.textContent='Waybill reference: '+String(order.waybill);
      const copyWaybill=document.createElement('button');
      copyWaybill.type='button';copyWaybill.textContent='Copy waybill';
      copyWaybill.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(order.waybill));message.textContent='Waybill '+order.waybill+' copied.';}catch{message.textContent='Copy unavailable. Select the waybill shown above: '+order.waybill;}});
      card.append(waybillRow,copyWaybill);
    }
    if(app==='company'){
      const selectedDriver=order.driver_user_id?[...approvedDrivers,...stagingTestDrivers].find(d=>d.user_id===order.driver_user_id):null;
      const people=document.createElement('div');people.className='company-dispatch-people';
      const appendPerson=(label,identity,fallbackName,extra='')=>{
        const person=document.createElement('div');person.className='company-dispatch-person';
        const avatar=document.createElement('img');avatar.className='company-dispatch-avatar';avatar.alt=label+' profile picture';avatar.hidden=true;
        const initials=document.createElement('span');initials.className='company-dispatch-avatar';
        const name=String(identity?.name||fallbackName||label);
        initials.textContent=name.split(/\\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||label[0];
        if(identity?.avatar_url){avatar.src=identity.avatar_url;avatar.alt=name+' profile picture';avatar.hidden=false;initials.hidden=true;avatar.onerror=()=>{avatar.hidden=true;initials.hidden=false;};}
        const meta=document.createElement('div');meta.className='company-dispatch-person-meta';
        const tag=document.createElement('small');tag.textContent=label.toUpperCase();
        const title=document.createElement('strong');title.textContent=name;
        meta.append(tag,title);
        if(extra){const detail=document.createElement('span');detail.textContent=extra;meta.append(detail);}
        person.append(avatar,initials,meta);people.append(person);
      };
      appendPerson('Customer',order.customer_display,'Customer');
      if(order.driver_user_id){
        const vehicle=[order.driver_display?.vehicle_type,order.driver_display?.vehicle_registration,selectedDriver?.vehicle_type,selectedDriver?.vehicle_registration].filter(Boolean).filter((value,index,array)=>array.indexOf(value)===index).join(' · ')||String(order.vehicle||'Vehicle details pending');
        appendPerson('Assigned driver',order.driver_display,selectedDriver?.user_profiles?.full_name||'Driver',vehicle);
      }else{
        appendPerson('Driver','', 'Not assigned','Awaiting dispatch');
      }
      card.append(people);
    }
    if(app==='company'&&order.driver_user_id&&Number(driverOrderCounts[order.driver_user_id]||0)>1){
      const count=Number(driverOrderCounts[order.driver_user_id]);
      const badge=document.createElement('span');badge.className='driver-multi-order-badge';badge.textContent=count+' Orders';card.append(badge);
      const inspector=document.createElement('details');inspector.className='driver-stacked-inspector';
      const summaryLabel=document.createElement('summary');summaryLabel.textContent='Open driver inspector · stacked deliveries';inspector.append(summaryLabel);
      const stacked=allOrders.filter(item=>item.driver_user_id===order.driver_user_id&&!['delivered','failed','cancelled'].includes(item.status));
      for(const item of stacked){const row=document.createElement('p');row.textContent=item.waybill+' · '+item.pickup+' → '+item.dropoff+' · '+statusLabel(item.status);inspector.append(row);}
      const orderedStops=fleetRouteStops.filter(stop=>stop.driver_id===order.driver_user_id);
      if(orderedStops.length){
        const stopHeading=document.createElement('strong');stopHeading.textContent='Next route stops';inspector.append(stopHeading);
        for(const stop of orderedStops){const row=document.createElement('p');row.textContent='Stop '+stop.sequence_order+' · '+String(stop.stop_type).toUpperCase()+' · '+(stop.address||'Address unavailable')+' · '+String(stop.order_id).slice(0,10);inspector.append(row);}
      }
      card.append(inspector);
    }
    if (app === 'company' && order.counter_offer != null) {
      const offer = document.createElement('section');
      offer.className = 'counteroffer-review';
      const offerTitle = document.createElement('h4');
      offerTitle.textContent = 'Customer counteroffer';
      const offerDetails = document.createElement('p');
      offerDetails.textContent = 'Offered fare: ' + money(order.counter_offer) +
        ' · Original quoted fare: ' + money(order.original_price ?? order.price) +
        ' · Status: ' + String(order.counter_offer_status || 'unknown');
      offer.append(offerTitle, offerDetails);
      if (order.counter_offer_status === 'pending') {
        const note = document.createElement('p');
        note.textContent = 'Review the proposed fare. Accepting changes the booking fare; rejecting leaves the original fare unchanged.';
        offer.append(note);
        const actions = document.createElement('div');
        actions.className = 'order-actions';
        makeButton(actions, 'Accept counteroffer', {
          waybill: order.waybill, action: 'counter_offer_decision', decision: 'accepted'
        });
        makeButton(actions, 'Reject counteroffer', {
          waybill: order.waybill, action: 'counter_offer_decision', decision: 'rejected'
        });
        offer.append(actions);
      }
      card.append(offer);
    }
    if(order.assistance_requested){
      const assistance=document.createElement('p');
      assistance.textContent='Customer requested handling assistance · '+Number(order.assistance_minutes||0)+' min · '+money((Number(order.assistance_fee_cents)||0)/100)+' · '+String(order.assistance_status||'pending confirmation').replaceAll('_',' ');
      card.append(assistance);
      if(order.assistance_status==='requested_pending_dispatch_confirmation'){
        const actions=document.createElement('div');actions.className='order-actions';
        for(const [decision,label] of [['accepted','Confirm assistance'],['declined','Decline assistance']]){
          const control=document.createElement('button');control.type='button';control.textContent=label;
          control.addEventListener('click',async()=>{
            control.disabled=true;
            try{
              const result=await invoke('POST',{action:'assistance_decision',waybill:order.waybill,decision});
              order.assistance_status=result.assistance_status;
              assistance.textContent='Customer requested handling assistance · '+Number(order.assistance_minutes||0)+' min · '+money((Number(order.assistance_fee_cents)||0)/100)+' · '+order.assistance_status;
              actions.remove();
            }catch(error){message.textContent=error.message||'Unable to update assistance request.';control.disabled=false;}
          });
          actions.append(control);
        }
        card.append(actions);
      }
    }
    const fullMap=document.createElement('a');fullMap.className='open-booking-map';fullMap.textContent='Open full-screen tracking map ↗';
    fullMap.href='map.html';
  fullMap.addEventListener('click',()=>{try{sessionStorage.setItem('swiftHaulMapContext',JSON.stringify({waybill:order.waybill,pickup:order.pickup,dropoff:order.dropoff,status:order.status||'Booking route',pickupLat:order.pickup_latitude,pickupLng:order.pickup_longitude,dropoffLat:order.dropoff_latitude,dropoffLng:order.dropoff_longitude}));}catch{} });card.append(fullMap);

    // Company dispatch tracking preview: trip details first, full-width planned route map second.
    if (app === 'company' && ['pending', 'awaiting_assignment', 'assigned', 'accepted', 'picked_up', 'in_transit'].includes(order.status)) {
      const pickup = { lat: Number(order.pickup_latitude), lng: Number(order.pickup_longitude) };
      const dropoff = { lat: Number(order.dropoff_latitude), lng: Number(order.dropoff_longitude) };
      const validPoint = point => Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
        Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 && !(point.lat === 0 && point.lng === 0);
      const tracking = document.createElement('section');
      tracking.className = 'company-tracking';
      const head = document.createElement('div');
      head.className = 'company-tracking-head';
      const label = document.createElement('strong');
      label.textContent = 'Delivery route';
      const state = document.createElement('span');
      state.className = 'company-tracking-state';
      state.textContent = statusLabel(order.status);
      head.append(label, state);

      const details = document.createElement('div');
      details.className = 'company-trip-details';
      const stop = (kind, caption, value) => {
        const item = document.createElement('div');
        item.className = 'company-trip-stop';
        const name = document.createElement('span');
        name.textContent = caption;
        const address = document.createElement('strong');
        address.textContent = value || 'Location not supplied';
        item.append(name, address);
        return item;
      };
      details.append(stop('pickup', 'PICKUP', order.pickup), stop('dropoff', 'DROP-OFF', order.dropoff));
      const note = document.createElement('p');
      note.className = 'company-tracking-note';
      note.textContent = 'Planned road route · live driver position appears here while sharing is active. Live traffic is not included.';
      const stage = document.createElement('div');
      stage.className = 'company-tracking-map-stage';
      const mapElement = document.createElement('div');
      mapElement.className = 'company-tracking-map';
      mapElement.setAttribute('role', 'region');
      mapElement.setAttribute('aria-label', 'Planned delivery route map');
      const tools = document.createElement('div');
      tools.className = 'company-tracking-map-tools';
      const recenter = document.createElement('button');
      recenter.type = 'button';
      recenter.textContent = '◎  Fit route';
      const expandMap = document.createElement('button');
      expandMap.type = 'button';
      expandMap.textContent = '⛶ Enlarge';
      expandMap.setAttribute('aria-label', 'Enlarge delivery map');
      let mapStagePlaceholder = null;
      let mapStageOriginalParent = stage.parentNode;
      expandMap.addEventListener('click', () => {
        if (stage.classList.contains('is-expanded')) {
          if (mapStagePlaceholder?.isConnected) mapStagePlaceholder.replaceWith(stage);
          else mapStageOriginalParent?.append(stage);
          stage.classList.remove('is-expanded');
          document.body.classList.remove('sh-map-expanded');
          expandMap.textContent = '⛶ Enlarge';
          mapStagePlaceholder = null;
        } else {
          mapStageOriginalParent = stage.parentNode;
          mapStagePlaceholder = document.createComment('Company map position');
          stage.before(mapStagePlaceholder);
          document.body.append(stage);
          stage.classList.add('is-expanded');
          document.body.classList.add('sh-map-expanded');
          expandMap.textContent = '× Close map';
        }
        requestAnimationFrame(() => { if (googleRoute) googleRoute.fitRoute(); });
      });
      tools.append(recenter, expandMap);
      const legend = document.createElement('div');
      legend.className = 'company-tracking-legend';
      legend.innerHTML = '<span><i class="company-pickup-dot"></i> Pickup</span><span><i class="company-dropoff-dot"></i> Drop-off</span><span><i class="company-driver-dot"></i> Driver</span>';
      stage.append(mapElement, tools, legend);
      const liveGps = document.createElement('section');
      liveGps.className = 'company-live-gps';
      const liveGpsHeading = document.createElement('strong');
      liveGpsHeading.textContent = 'Driver location';
      const liveGpsState = document.createElement('p');
      liveGpsState.setAttribute('role', 'status');
      liveGpsState.textContent = order.status === 'assigned'
        ? 'GPS tracking becomes available after the driver accepts the delivery and starts sharing.'
        : order.driver_user_id
          ? 'Checking the latest driver location…'
          : 'No driver has been assigned yet.';
      const mapLink = document.createElement('a');
      mapLink.className = 'company-live-gps-map-link';
      mapLink.textContent = 'View driver on map';
      mapLink.target = '_blank';
      mapLink.rel = 'noopener noreferrer';
      mapLink.hidden = true;
      const refreshGps = document.createElement('button');
      refreshGps.type = 'button';
      refreshGps.textContent = 'Refresh GPS';
      refreshGps.disabled = !order.driver_user_id || !['accepted','picked_up','in_transit'].includes(order.status);
      let googleRoute = null;
      let latestDriverPoint = null;
      const refreshLiveGps = async () => {
        if (!order.driver_user_id || !['accepted','picked_up','in_transit'].includes(order.status)) return;
        refreshGps.disabled = true;
        liveGpsState.textContent = 'Checking the latest driver location…';
        try {
          const client = window.swiftHaulSupabase;
          if (!client) throw new Error('Secure account connection is unavailable.');
          const { data, error } = await client.functions.invoke(
            'driver-location?waybill=' + encodeURIComponent(order.waybill),
            { method: 'GET' }
          );
          if (error || data?.error) throw new Error(data?.error || error?.message || 'Location lookup failed.');
          const location = data?.location;
          if (data?.sharing === true && location &&
              Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))) {
            const updated = new Date(location.updated_at);
            const time = Number.isNaN(updated.getTime()) ? 'time unavailable' :
              updated.toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });
            const accuracy = Number.isFinite(Number(location.accuracy_m))
              ? ' · accuracy ±' + Math.round(Number(location.accuracy_m)) + ' m' : '';
            liveGpsState.textContent = 'Live GPS · last update ' + time + accuracy;
            latestDriverPoint = { lat: Number(location.latitude), lng: Number(location.longitude) };
            googleRoute?.setDriverPosition(latestDriverPoint);
            mapLink.href = 'https://www.google.com/maps/search/?api=1&query=' +
              encodeURIComponent(Number(location.latitude) + ',' + Number(location.longitude));
            mapLink.hidden = false;
            liveGps.dataset.gpsState = 'live';
          } else {
            liveGpsState.textContent = 'GPS unavailable · the driver is not currently sharing a recent location.';
            mapLink.hidden = true;
            mapLink.removeAttribute('href');
            liveGps.dataset.gpsState = 'unavailable';
          }
        } catch (error) {
          liveGpsState.textContent = 'GPS status unavailable · ' + (error.message || 'Try again shortly.');
          liveGps.dataset.gpsState = 'unavailable';
        } finally {
          refreshGps.disabled = false;
        }
      };
      refreshGps.addEventListener('click', refreshLiveGps);
      liveGps.refreshGps = refreshLiveGps;
      liveGps.append(liveGpsHeading, liveGpsState, mapLink, refreshGps);
      tracking.append(head, details, note, liveGps, stage);
      card.append(tracking);
      if (order.driver_user_id && ['accepted','picked_up','in_transit'].includes(order.status)) {
        refreshLiveGps();
        const liveGpsTimer = setInterval(() => {
          if (!card.isConnected) { clearInterval(liveGpsTimer); return; }
          if (!document.hidden) refreshLiveGps();
        }, 10000);
      }

      const points = [];
      if (validPoint(pickup)) points.push([pickup.lat, pickup.lng]);
      if (validPoint(dropoff)) points.push([dropoff.lat, dropoff.lng]);
      const fitRoute = () => googleRoute?.fitRoute();
      if (points.length === 2 && window.SwiftHaulGoogleMaps) {
        window.SwiftHaulGoogleMaps.createRouteMap(mapElement, pickup, dropoff, error => {
          note.textContent = error.message + ' Live driver GPS and traffic are not included.';
        }).then(result => { googleRoute = result; if (latestDriverPoint) googleRoute.setDriverPosition(latestDriverPoint); recenter.disabled = false; })
          .catch(error => { note.textContent = error.message + ' Pickup and drop-off details remain visible.'; });
        recenter.addEventListener('click', fitRoute);
      } else {
        mapElement.hidden = true;
        stage.classList.add('company-tracking-map-unavailable');
        note.textContent = points.length === 2
          ? 'Google Maps is not available. Pickup and drop-off details remain visible above.'
          : 'Map coordinates are not available for this delivery yet. The pickup and drop-off details remain visible above.';
        recenter.disabled = true;
      }
    }
    for (const [kind,label] of [['pickup','Pickup'],['dropoff','Drop-off']]) {
      const plus = order[kind + '_plus_code'];
      const lat = order[kind + '_latitude'], lng = order[kind + '_longitude'];
      if (!plus && (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)))) continue;
      const location = document.createElement('p');
      location.textContent = label + ' pin: ' + (plus || 'coordinates saved') + (order[kind + '_geohash'] ? ' · Geohash ' + order[kind + '_geohash'] : '');
      card.append(location);
      if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
        const mapLink = document.createElement('a');
        mapLink.href = 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng);
        mapLink.target = '_blank'; mapLink.rel = 'noopener noreferrer'; mapLink.textContent = 'Open ' + label.toLowerCase() + ' pin in Maps';
        card.append(mapLink);
      }
      if (plus) {
        const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy ' + label.toLowerCase() + ' Plus Code';
        copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(plus); message.textContent = label + ' Plus Code copied.'; } catch { message.textContent = 'Copy was blocked; select the code manually: ' + plus; } });
        card.append(copy);
      }
    }

    if (order.scheduled_at) {
      const scheduled = document.createElement('p');
      scheduled.textContent = 'Requested pickup: ' + new Date(order.scheduled_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
      card.append(scheduled);
    }
    if (order.proof && app === 'company') {
      const proofPanel = document.createElement('section');
      proofPanel.className = 'admin-proof-review';
      const proofHeading = document.createElement('h4');
      proofHeading.textContent = 'Proof of delivery';
      const proofMeta = document.createElement('p');
      proofMeta.textContent = 'Uploaded ' + (order.proof.created_at ? new Date(order.proof.created_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' }) : '—') + (order.proof.recipient_name ? ' · Recipient: ' + order.proof.recipient_name : '');
      proofPanel.append(proofHeading, proofMeta);
      if (order.proof.review_url) {
        const image = document.createElement('img');
        image.src = order.proof.review_url;
        image.alt = 'Proof-of-delivery photograph for ' + order.waybill;
        image.loading = 'lazy';
        image.className = 'admin-proof-image';
        const open = document.createElement('a');
        open.href = order.proof.review_url;
        open.target = '_blank';
        open.rel = 'noopener noreferrer';
        open.textContent = 'Open full-size proof image';
        proofPanel.append(image, open);
      } else {
        const unavailable = document.createElement('p');
        unavailable.textContent = 'Proof image preview is temporarily unavailable. Refresh deliveries to request a new secure link.';
        proofPanel.append(unavailable);
      }
      if (order.proof.notes) {
        const notes = document.createElement('p');
        notes.textContent = 'Driver notes: ' + order.proof.notes;
        proofPanel.append(notes);
      }
      const verification = document.createElement('p');
      verification.textContent = order.proof.recipient_pin_verified_at
        ? 'Recipient PIN verified: ' + new Date(order.proof.recipient_pin_verified_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })
        : 'Recipient PIN has not yet been verified.';
      proofPanel.append(verification);

      card.append(proofPanel);
    }
    if (app === 'company' && order.status === 'delivered' && order.financial) {
      const financial = order.financial;
      const panel = document.createElement('section');
      panel.className = 'admin-proof-review dispatch-financial-summary';
      const title = document.createElement('h4'); title.textContent = 'Payment & settlement';
      panel.append(title);
      const payment = financial.payment;
      const paymentLine = document.createElement('p');
      paymentLine.textContent = payment
        ? 'Customer payment: ' + String(payment.status || 'unknown').replaceAll('_',' ') +
          ' · ' + money(payment.amount) + ' ' + (payment.currency || 'ZAR') +
          (payment.provider_reference ? ' · Ref ' + payment.provider_reference : '')
        : 'Customer payment record not found.';
      panel.append(paymentLine);
      const earnings = Array.isArray(financial.driverEarnings) ? financial.driverEarnings : [];
      const earnedCents = earnings.reduce((sum, row) => sum + Number(row.amount_cents || 0), 0);
      const driverLine = document.createElement('p');
      driverLine.textContent = earnings.length
        ? 'Driver earnings accrued for this waybill: ' + money(earnedCents / 100) +
          '. Driver bank payout remains part of the approved driver payout request process.'
        : 'No driver earning entry is recorded against this waybill.';
      panel.append(driverLine);
      const payoutRequest = financial.driverPayoutRequest;
      if (payoutRequest) {
        const payoutLine = document.createElement('p');
        payoutLine.textContent = 'Linked driver payout request: ' + String(payoutRequest.status || 'unknown').replaceAll('_', ' ') +
          ' · Request total ' + money(Number(payoutRequest.amount_cents || 0) / 100) +
          (payoutRequest.admin_reference ? ' · Admin ref ' + payoutRequest.admin_reference : '');
        panel.append(payoutLine);
        const payoutNote = document.createElement('small');
        payoutNote.textContent = 'This is the driver’s approved payout request, which may cover multiple deliveries; it is not proof of a separate payment for this waybill.';
        panel.append(payoutNote);
        if (payoutRequest.paystackTransfer) {
          const payoutTransferLine = document.createElement('p');
          payoutTransferLine.textContent = 'Paystack transfer: ' + String(payoutRequest.paystackTransfer.status || 'unknown') +
            (payoutRequest.paystackTransfer.reference ? ' · Ref ' + payoutRequest.paystackTransfer.reference : '');
          panel.append(payoutTransferLine);
        }
      } else {
        const payoutPending = document.createElement('small');
        payoutPending.textContent = 'No approved driver payout request is linked to this delivery earning yet.';
        panel.append(payoutPending);
      }
      const transfer = financial.fleetTransfer;
      if (transfer) {
        const transferLine = document.createElement('p');
        transferLine.textContent = 'Waybill-linked fleet transfer: ' + money(Number(transfer.amount_cents || 0) / 100) +
          ' · ' + String(transfer.status || 'unknown') +
          (transfer.reference ? ' · Ref ' + transfer.reference : '');
        panel.append(transferLine);
      }
      const refund = financial.refundRequest;
      if (refund) {
        const refundLine = document.createElement('p');
        refundLine.textContent = 'Customer refund request: ' + String(refund.status || 'pending') +
          ' · ' + money(Number(refund.refund_amount_cents || 0) / 100) +
          (refund.reason ? ' · ' + refund.reason : '');
        panel.append(refundLine);
        const notice = document.createElement('small');
        notice.textContent = 'Review and approval remain in the Refunds workflow. No refund is initiated from this delivery card.';
        panel.append(notice);
        if (['pending','provider_pending'].includes(String(refund.status))) {
          const review = document.createElement('button');
          review.type = 'button';
          review.textContent = 'Open refund review';
          review.addEventListener('click', () => {
            if (typeof window.swiftHaulCompanyNavigate === 'function') {
              window.swiftHaulCompanyNavigate('refunds');
            } else {
              const target = document.querySelector('[data-page="refunds"]');
              target?.click();
            }
          });
          panel.append(review);
        }
      } else {
        const noRefund = document.createElement('small');
        noRefund.textContent = 'No pending customer refund request for this waybill.';
        panel.append(noRefund);
      }
      card.append(panel);
    }
    if (order.status === 'failed' && order.failure_reason) {
      const reason = document.createElement('p');
      reason.textContent = 'Failure reason: ' + order.failure_reason;
      card.append(reason);
    }
    if (app === 'company' && order.status === 'failed') {
      const recovery = document.createElement('section');
      recovery.className = 'failed-delivery-recovery';
      const heading = document.createElement('h4');
      heading.textContent = 'Dispatch recovery';
      const explanation = document.createElement('p');
      explanation.textContent = 'Review the recorded failure, then reassign this delivery to a different approved driver who is available and cleared to accept work.';
      const form = document.createElement('form');
      const driverLabel = document.createElement('label');
      driverLabel.textContent = 'Replacement driver';
      const driverSelect = document.createElement('select');
      driverSelect.required = true;
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Choose an approved available driver';
      driverSelect.append(placeholder);
      const replacements = approvedDrivers.filter(driver => driver.user_id !== order.driver_user_id);
      for (const driver of replacements) {
        const option = document.createElement('option');
        option.value = driver.user_id;
        option.textContent = (driver.user_profiles?.full_name || 'Driver') + ' · ' +
          String(driver.vehicle_type || 'Vehicle not recorded') + ' · ' + driver.user_id;
        driverSelect.append(option);
      }
      if (!replacements.length) {
        const unavailable = document.createElement('option');
        unavailable.disabled = true;
        unavailable.textContent = 'No other approved, available drivers are listed';
        driverSelect.append(unavailable);
      }
      driverLabel.append(driverSelect);
      const noteLabel = document.createElement('label');
      noteLabel.textContent = 'Dispatch resolution note';
      const note = document.createElement('textarea');
      note.required = true;
      note.maxLength = 300;
      note.placeholder = 'Record what was checked or arranged before reassignment';
      noteLabel.append(note);
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.textContent = 'Reassign failed delivery';
      submit.disabled = replacements.length === 0;
      form.append(driverLabel, noteLabel, submit);
      form.addEventListener('submit', event => {
        event.preventDefault();
        action({
          waybill: order.waybill,
          action: 'failed_delivery_reassign',
          driver_id: driverSelect.value,
          resolution_note: note.value.trim()
        }, submit);
      });
      recovery.append(heading, explanation, form);
      card.append(recovery);
    }

    if (app === 'driver') {
      if (order.recipient) {
        const recipient = document.createElement('p');
        recipient.textContent = 'Recipient: ' + order.recipient;
        card.append(recipient);
      }
      if (order.status === 'assigned') makeButton(card, 'Accept delivery', { waybill: order.waybill, action: 'accept' });
      if (order.status === 'accepted') makeButton(card, 'Confirm pickup', { waybill: order.waybill, action: 'pickup' });
      if (order.status === 'picked_up') makeButton(card, 'Start delivery', { waybill: order.waybill, action: 'in_transit' });
      if (order.status === 'in_transit') {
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
          const fileLabel = document.createElement('label');
          fileLabel.textContent = 'Proof-of-delivery photo (JPEG, PNG or WebP; max 10 MB)';
          const file = document.createElement('input');
          file.type = 'file';
          file.accept = 'image/jpeg,image/png,image/webp';
          file.required = true;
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
          submit.textContent = 'Upload proof photo';
          form.append(fileLabel, recipientLabel, notesLabel, submit);
          form.addEventListener('submit', async event => {
            event.preventDefault();
            const selected = file.files?.[0];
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
    } else if (app === 'company' && order.status === 'pending' && !order.driver_user_id &&
        !order.refunded_at && order.counter_offer && order.counter_offer_status === 'pending') {
      const review = document.createElement('section');
      review.className = 'dispatch-counteroffer-review';
      const heading = document.createElement('h4');
      heading.textContent = 'Customer counteroffer awaiting your decision';
      const details = document.createElement('p');
      const previewTotal = Number(order.load?.counterOfferPreview?.customerTotalCents || 0) / 100;
      details.textContent = 'Original fare: ' + money(order.price) + ' · Customer offer: ' + money(order.counter_offer) +
        (previewTotal > 0 ? ' · Proposed total incl. platform fee & VAT: ' + money(previewTotal) : '');
      const note = document.createElement('p');
      note.textContent = 'Choose whether to accept the offered fare or keep the original fare. Driver assignment is paused until this decision is saved.';
      const controls = document.createElement('div');
      controls.className = 'dispatch-counteroffer-actions';
      const accept = document.createElement('button');
      accept.type = 'button';
      accept.textContent = 'Accept customer offer';
      const reject = document.createElement('button');
      reject.type = 'button';
      reject.textContent = 'Reject offer';
      const status = document.createElement('p');
      status.className = 'dispatch-assignment-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      accept.addEventListener('click', () => action({
        waybill: order.waybill, action: 'counter_offer_decision', decision: 'accepted'
      }, accept, status));
      reject.addEventListener('click', () => action({
        waybill: order.waybill, action: 'counter_offer_decision', decision: 'rejected'
      }, reject, status));
      controls.append(accept, reject);
      review.append(heading, details, note, controls, status);
      card.append(review);
    } else if (app === 'company' && order.status === 'pending' && !order.driver_user_id &&
        !order.refunded_at && order.counter_offer && order.counter_offer_status !== 'pending') {
      const decision = document.createElement('p');
      decision.className = 'dispatch-counteroffer-result';
      decision.textContent = order.counter_offer_status === 'accepted'
        ? 'Customer counteroffer accepted · Confirmed fare ' + money(order.price)
        : 'Customer counteroffer rejected · Original fare ' + money(order.price);
      card.append(decision);
    }

    if (app === 'company' && order.status === 'pending' && !order.driver_user_id &&
        !order.refunded_at && order.counter_offer_status === 'pending') {
      // The server requires an Admin decision before assignment; keep controls unavailable.
    } else if (app === 'company' && order.status === 'pending' && !order.driver_user_id && !order.refunded_at) {
      const form = document.createElement('form');
      const label = document.createElement('label');
      label.textContent = 'Select an approved driver or staging-only test driver';
      const id = document.createElement('select');
      id.required = true;
      const placeholder=document.createElement('option');
      placeholder.value='';
      const allowStagingTestDrivers=['b83c79d6-bed3-4af3-bced-5357f3e66667','8ee9bb78-36f7-4fcd-939c-94948ec18a15','d13ad963-4181-4418-ad18-716321dcea13'].includes(String(order.owner_hash||''));
      const availableStagingDrivers=allowStagingTestDrivers?stagingTestDrivers:[];
      placeholder.textContent=(approvedDrivers.length||availableStagingDrivers.length)?'Choose a driver':'No eligible drivers available';
      id.append(placeholder);
      for(const driver of approvedDrivers){
        const option=document.createElement('option');
        option.value=driver.user_id;
        const name=driver.user_profiles?.full_name||'Driver';
        option.textContent=name+' · '+String(driver.vehicle_type||'Vehicle not recorded')+' · '+driver.user_id;
        id.append(option);
      }
      for(const driver of availableStagingDrivers){
        const option=document.createElement('option');
        option.value=driver.user_id;
        const name=driver.user_profiles?.full_name||'Test driver';
        option.textContent=name+' · STAGING TEST ONLY · '+String(driver.vehicle_type||'Vehicle not recorded')+' · '+driver.user_id;
        id.append(option);
      }
      label.append(id);
      const hint = document.createElement('p');
      hint.className = 'dispatch-assignment-hint';
      hint.textContent = 'The driver receives an acceptance request first. The customer is asked to pay only after the driver accepts.';
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.textContent = 'Assign selected driver';
      submit.disabled=approvedDrivers.length===0&&availableStagingDrivers.length===0;
      const assignmentStatus = document.createElement('p');
      assignmentStatus.className = 'dispatch-assignment-status';
      assignmentStatus.setAttribute('role', 'status');
      assignmentStatus.setAttribute('aria-live', 'polite');
      form.append(label, hint, submit, assignmentStatus);
      form.addEventListener('submit', event => {
        event.preventDefault();
        const selectedDriverId = id.value.trim();
        if (!selectedDriverId) {
          assignmentStatus.textContent = 'Choose a driver before assigning this booking.';
          id.focus();
          return;
        }
        assignmentStatus.textContent = '';
        action({ waybill: order.waybill, action: 'assign', driver_id: selectedDriverId }, submit, assignmentStatus);
      });
      card.append(form);
    }
    list.append(card);
  }

  refresh.addEventListener('click', load);
  document.addEventListener('visibilitychange', () => { if (active && !document.hidden && app === 'company') load(); });
  document.addEventListener('account-ready', () => {
    active = true;
    load();
    if (app === 'company') {
      knownBookingWaybills = null;
      if (dispatchPollTimer) clearInterval(dispatchPollTimer);
      dispatchPollTimer = setInterval(() => { if (active && !document.hidden) load(); }, 20000);
      if (gpsRefreshTimer) clearInterval(gpsRefreshTimer);
      gpsRefreshTimer = setInterval(() => {
        if (!active || document.hidden) return;
        for (const section of list.querySelectorAll('.company-live-gps')) {
          const refreshButton = section.querySelector('button');
          if (typeof section.refreshGps === 'function' && refreshButton && !refreshButton.disabled) section.refreshGps();
        }
      }, 15000);
    }
  });
  document.addEventListener('account-cleared', () => {
    active = false;
    if (gpsRefreshTimer) clearInterval(gpsRefreshTimer);
    if (dispatchPollTimer) clearInterval(dispatchPollTimer);
    gpsRefreshTimer = null;
    dispatchPollTimer = null;
    knownBookingWaybills = null;
    if (notificationBanner) notificationBanner.remove();
    notificationBanner = null;
    requestNumber++;
    list.replaceChildren();
    message.textContent = '';
  });
  document.addEventListener('guest-preview', () => {
    active = false;
    if (gpsRefreshTimer) clearInterval(gpsRefreshTimer);
    if (dispatchPollTimer) clearInterval(dispatchPollTimer);
    gpsRefreshTimer = null;
    dispatchPollTimer = null;
    knownBookingWaybills = null;
    requestNumber++;
    list.replaceChildren();
    message.textContent = 'Sign in to access assigned deliveries and company dispatch.';
  });
}

})();
