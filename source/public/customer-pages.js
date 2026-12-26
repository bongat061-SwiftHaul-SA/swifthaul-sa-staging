(() => {
  const body = document.body;
  if (body.dataset.app !== 'customer') return;

  // Normalize the legacy direct-file URL to the Customer app directory URL.
  if (/\/customer\.html$/i.test(location.pathname)) {
    const canonical = new URL('./', location.href);
    canonical.search = location.search;
    canonical.hash = location.hash;
    history.replaceState(history.state, '', canonical.pathname + canonical.search + canonical.hash);
  }
  const workspace = document.getElementById('workspace');
  const root = workspace?.querySelector('main.page');
  if (!root) return;
  const nav = root.querySelector('.section-links');
  const grid = root.querySelector('.workspace-grid');
  const bookingColumn = root.querySelector('#new-delivery');
  const activityColumn = root.querySelector('#bookings')?.parentElement;
  const wallet = root.querySelector('#wallet');
  const account = root.querySelector('#settings');
  const inboxPanel = document.createElement('section');
  inboxPanel.id = 'customer-inbox-panel';
  inboxPanel.className = 'panel customer-inbox-panel';
  inboxPanel.hidden = true;
  inboxPanel.innerHTML = '<h2>Delivery inbox</h2><p class="subtle">Private conversations linked to your SwiftHaul bookings.</p><div data-inbox-content><p>Sign in to view your delivery messages.</p></div>';
  root.append(inboxPanel);
  const heading = root.querySelector('.page-heading h1');
  const description = root.querySelector('.page-heading .subtle');
  const navCurrent = nav?.closest('.workspace-navigation')?.querySelector('[data-nav-current]');
  if (!nav || !grid || !bookingColumn || !activityColumn) return;

  nav.innerHTML = '';
  const home = document.createElement('section');
  home.className = 'customer-home';
  home.id = 'customer-home';
  home.innerHTML = '<div class="customer-home-intro"><span class="customer-kicker">YOUR CUSTOMER SPACE</span><h2>What can we move for you?</h2><p>Book a pickup, then follow your delivery from one simple place.</p><a class="customer-book-cta" data-page="book" href="?page=book"><span><small>READY WHEN YOU ARE</small><strong>Book a delivery</strong></span><b aria-hidden="true">→</b></a></div>';
  grid.before(home);
  const profileWelcome = document.createElement('div');
  profileWelcome.className = 'customer-profile-welcome';
  profileWelcome.innerHTML = '<img class="customer-profile-avatar" alt="" hidden><span class="customer-profile-fallback" aria-hidden="true">◎</span><span class="customer-profile-copy"><small>WELCOME BACK</small><strong data-customer-welcome-name>Your SwiftHaul account</strong></span>';
  home.prepend(profileWelcome);
  function applyCustomerProfile(user = {}) {
    const name = String(user.name || user.full_name || user.email || 'Customer').trim();
    profileWelcome.querySelector('[data-customer-welcome-name]').textContent = name.split(/\s+/)[0] || 'Customer';
    const photo = user.photo_url || user.avatar_url || user.profile_photo_url || '';
    const avatar = profileWelcome.querySelector('.customer-profile-avatar');
    const fallback = profileWelcome.querySelector('.customer-profile-fallback');
    if (photo) { avatar.src = photo; avatar.hidden = false; fallback.hidden = true; }
    else { avatar.removeAttribute('src'); avatar.hidden = true; fallback.hidden = false; }
  }
  document.addEventListener('account-ready', event => applyCustomerProfile(event.detail || {}));
  document.addEventListener('customer-profile-updated', event => applyCustomerProfile(event.detail || {}));
  const trackingIntro = document.createElement('section');
  trackingIntro.className = 'customer-tracking-intro';
  trackingIntro.innerHTML = '<h2>Your delivery is on the move</h2><p>Your selected booking is now the focus. Follow its delivery progress, view the route and open live driver location when sharing is enabled. Other bookings remain available under Orders.</p>';
  grid.before(trackingIntro);

  trackingIntro.insertAdjacentHTML('beforeend', '<p class="subtle customer-pin-reminder">Delivery PIN reminder: share your PIN only after the intended recipient has physically received the parcel. <a href="./customer-guide.html" target="_blank" rel="noopener noreferrer">Customer Guide</a>.</p>');
  const ordersContainer = root.querySelector('#ordersContainer');
  const orderPicker = document.createElement('section');
  orderPicker.className = 'customer-order-picker';
  const pickerLabel = document.createElement('label');
  pickerLabel.textContent = 'Choose a booking';
  const picker = document.createElement('select');
  picker.setAttribute('aria-label','Choose a booking');
  const pickerHint = document.createElement('p');
  pickerHint.className = 'subtle';
  orderPicker.append(pickerLabel,picker,pickerHint);
  activityColumn.insertBefore(orderPicker,activityColumn.firstChild);
  const noTrackable = document.createElement('p');
  noTrackable.className = 'customer-no-trackable';
  noTrackable.textContent = 'Live tracking becomes available after your driver accepts and payment is verified.';
  noTrackable.hidden = true;
  activityColumn.append(noTrackable);
  const requestedWaybill = new URLSearchParams(location.search).get('waybill') || '';
  let selectedWaybill = requestedWaybill;
  let pendingWaybill = requestedWaybill;
  function syncOrderPicker() {
    if (!ordersContainer) return;
    const all = [...ordersContainer.querySelectorAll(':scope > .order')];
    const trackingOrders = all.filter(card => card.dataset.deliveryPaid === 'true' && ['accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus));
    const page = body.dataset.customerPage;
    const choices = page === 'tracking' ? trackingOrders : all;
    const requestedCard = pendingWaybill && choices.find(card => card.dataset.waybill === pendingWaybill);
    if (requestedCard) { selectedWaybill = pendingWaybill; pendingWaybill = ''; }
    else if (!pendingWaybill && !choices.some(card => card.dataset.waybill === selectedWaybill)) selectedWaybill = choices[0]?.dataset.waybill || '';
    picker.replaceChildren();
    choices.forEach((card,index) => {
      const option = document.createElement('option');
      option.value = card.dataset.waybill;
      const status = card.querySelector('.status')?.textContent?.trim() || 'Booking';
      option.textContent = (index+1)+'. '+card.dataset.waybill+' · '+status;
      picker.append(option);
    });
    picker.value = selectedWaybill;
    pickerLabel.textContent = page === 'tracking' ? 'Choose delivery to track' : 'Choose a booking';
    pickerHint.textContent = choices.length > 1 ? 'Select a booking to view it. Only one is shown at a time.' : page === 'tracking' ? 'Only accepted deliveries with live-tracking eligibility appear here.' : 'Your selected booking is shown below.';
    orderPicker.hidden = !['activity','tracking'].includes(page) || choices.length === 0;
    noTrackable.hidden = page !== 'tracking' || trackingOrders.length > 0;
    all.forEach(card => {
      const selected = choices.includes(card) && card.dataset.waybill === selectedWaybill;
      card.hidden = !selected;
      card.classList.toggle('is-tracking-view',page === 'tracking' && selected);
    });
  }
  picker.addEventListener('change', () => { pendingWaybill = ''; selectedWaybill = picker.value; syncOrderPicker(); });
  window.addEventListener('swifthaul:open-booking', event => {
    const waybill = String(event.detail?.waybill || '');
    if (!waybill) return;
    selectedWaybill = waybill;
    pendingWaybill = waybill;
    render('activity', true);
    const params = new URLSearchParams(location.search);
    params.set('waybill', waybill);
    history.replaceState({page:'activity',waybill},'',location.pathname+'?'+params.toString());
    syncOrderPicker();
    const card = [...(ordersContainer?.querySelectorAll(':scope > .order') || [])].find(item => item.dataset.waybill === waybill);
    if (card) card.scrollIntoView({behavior:'smooth',block:'start'});
  });
  window.addEventListener('swifthaul:open-tracking', event => {
    const waybill = String(event.detail?.waybill || '');
    if (!waybill) return;
    selectedWaybill = waybill;
    pendingWaybill = waybill;
    const params = new URLSearchParams(location.search);
    params.set('page','tracking');
    params.set('waybill',waybill);
    history.replaceState({page:'tracking',waybill},'',location.pathname+'?'+params.toString());
    render('tracking',false);
    syncOrderPicker();
    const card = [...(ordersContainer?.querySelectorAll(':scope > .order') || [])].find(item => item.dataset.waybill === waybill);
    if (card) card.scrollIntoView({behavior:'smooth',block:'start'});
  });
  let autoFocusedActiveDelivery = false;
  function maybeFocusActiveDelivery() {
    if (autoFocusedActiveDelivery || body.dataset.guestPreview === 'true') return;
    const params = new URLSearchParams(location.search);
    const requestedPage = params.get('page');
    if (requestedPage && requestedPage !== 'home') return;
    const active = [...(ordersContainer?.querySelectorAll(':scope > .order') || [])]
      .filter(card => card.dataset.deliveryPaid === 'true' && ['accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus));
    if (!active.length) return;
    const preferred = active.find(card => card.dataset.waybill === requestedWaybill) || active[0];
    autoFocusedActiveDelivery = true;
    selectedWaybill = preferred.dataset.waybill;
    pendingWaybill = selectedWaybill;
    params.set('page','tracking');
    params.set('waybill',selectedWaybill);
    history.replaceState({page:'tracking',waybill:selectedWaybill},'',location.pathname+'?'+params.toString());
    render('tracking',false);
  }
  if (ordersContainer) new MutationObserver(() => { syncOrderPicker(); maybeFocusActiveDelivery(); }).observe(ordersContainer,{childList:true});

  const pages = {
    home: { title: 'Welcome to SwiftHaul.', description: 'Your deliveries, payments and account — all in one place.', current: 'Home' },
    book: { title: 'Book a delivery.', description: 'Set your pickup and destination, review the route and confirm your delivery.', current: 'Book' },
    activity: { title: 'Your bookings.', description: 'Choose one booking to view its details, payment and delivery progress.', current: 'Orders' },
    tracking: { title: 'Track a delivery.', description: 'Follow the planned route and check live driver location when it is shared.', current: 'Tracking' },
    wallet: { title: 'Your wallet.', description: 'Check refund balances, rewards, withdrawals and pay-later activity.', current: 'Wallet' },
    account: { title: 'Your account.', description: 'Manage your profile, picture, sign-in details, PIN and preferences.', current: 'Account' },
    inbox: { title: 'Your delivery inbox.', description: 'Private messages with the driver assigned to each of your deliveries.', current: 'Inbox' }
  };
  const bottomNav = document.createElement('nav');
  bottomNav.className = 'customer-bottom-nav';
  bottomNav.setAttribute('aria-label','Customer navigation');
  const navItems = [
    ['home','Home','⌂'],['book','Book','＋'],['activity','Orders','↗'],['tracking','Track','⌖']
  ];
  navItems.forEach(([key,label,icon]) => {
    const link = document.createElement('a');
    const params = new URLSearchParams(location.search);
    params.set('page',key);
    link.href = location.pathname + '?' + params.toString();
    link.className = 'customer-bottom-nav-link';
    link.dataset.navPage = key;
    link.dataset.page = key;
    link.innerHTML = '<span aria-hidden="true">'+icon+'</span><small>'+label+'</small>';
    bottomNav.append(link);
  });
  root.append(bottomNav);
  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.className = 'customer-bottom-nav-link customer-more-button';
  moreButton.setAttribute('aria-expanded','false');
  moreButton.innerHTML = '<span aria-hidden="true">•••</span><small>More</small>';
  bottomNav.append(moreButton);
  const morePanel = document.createElement('div');
  morePanel.className = 'customer-more-panel';
  morePanel.hidden = true;
  [['wallet','Wallet','R'],['inbox','Delivery inbox','✉'],['account','Account','◎']].forEach(([key,label,icon]) => {
    const link = document.createElement('a');
    const params = new URLSearchParams(location.search); params.set('page',key);
    link.href = location.pathname + '?' + params.toString();
    link.className = 'customer-more-link'; link.dataset.morePage = key; link.dataset.page = key;
    link.innerHTML = '<span aria-hidden="true">'+icon+'</span><span>'+label+'</span>';
    morePanel.append(link);
  });
  const guideLink = document.createElement('a');
  guideLink.className = 'customer-more-link';
  guideLink.href = './customer-guide.html';
  guideLink.target = '_blank';
  guideLink.rel = 'noopener noreferrer';
  guideLink.innerHTML = '<span aria-hidden="true">▤</span><span>Customer Guide · Help &amp; Safety</span>';
  morePanel.append(guideLink);
  const codeLink = document.createElement('a');
  codeLink.className = 'customer-more-link';
  codeLink.href = './customer-code-of-conduct.html';
  codeLink.target = '_blank';
  codeLink.rel = 'noopener noreferrer';
  codeLink.innerHTML = '<span aria-hidden="true">§</span><span>Customer Code of Conduct</span>';
  morePanel.append(codeLink);
  if (account && !account.querySelector('[data-customer-code-link]')) {
    const accountCodeLink = document.createElement('a');
    accountCodeLink.href = './customer-code-of-conduct.html';
    accountCodeLink.target = '_blank';
    accountCodeLink.rel = 'noopener noreferrer';
    accountCodeLink.dataset.customerCodeLink = 'true';
    accountCodeLink.className = 'customer-code-account-link';
    accountCodeLink.textContent = 'Read the Customer Code of Conduct ↗';
    account.append(accountCodeLink);
  }
  if (account && !account.querySelector('[data-customer-help-safety]')) {
    const helpSafety = document.createElement('section');
    helpSafety.dataset.customerHelpSafety = 'true';
    helpSafety.className = 'customer-help-safety-card';
    helpSafety.innerHTML = '<h3>Help &amp; Safety</h3><p class="subtle">Read the quick Customer Guide before booking, paying or receiving a delivery.</p><p><a href="./customer-guide.html" target="_blank" rel="noopener noreferrer">Open Customer Guide ↗</a></p><p><a href="https://swifthaul-sa.co.za/support/" target="_blank" rel="noopener noreferrer">Support &amp; Community Centre ↗</a></p>';
    account.append(helpSafety);
  }
  const bookingForm = root.querySelector('#booking-form');
  if (bookingForm && !bookingForm.querySelector('[data-customer-code-reminder]')) {
    const reminder = document.createElement('p');
    reminder.dataset.customerCodeReminder = 'true';
    reminder.className = 'subtle customer-code-reminder';
    reminder.innerHTML = 'Before confirming, check your parcel details, permitted goods, packaging and vehicle choice. <a href="./customer-guide.html" target="_blank" rel="noopener noreferrer">Read Customer Responsibilities</a> · <a href="./customer-code-of-conduct.html" target="_blank" rel="noopener noreferrer">Full Customer Code of Conduct</a>.';
    bookingForm.prepend(reminder);
  }
  const helpLink = document.createElement('a');
  helpLink.className = 'customer-more-link';
  helpLink.href = 'https://wa.me/27615083880';
  helpLink.target = '_blank';
  helpLink.rel = 'noopener noreferrer';
  helpLink.innerHTML = '<span aria-hidden="true">↗</span><span>Help &amp; support</span>';
  morePanel.append(helpLink);
  const aiSupportButton = document.createElement('button');
  aiSupportButton.type = 'button';
  aiSupportButton.className = 'customer-more-link customer-ai-support-link';
  aiSupportButton.innerHTML = '<span aria-hidden="true">✦</span><span>SwiftHaul AI Assistant</span>';
  aiSupportButton.addEventListener('click', () => {
    morePanel.hidden = true;
    moreButton.setAttribute('aria-expanded','false');
    if (window.SwiftHaulAI) window.SwiftHaulAI.open();
  });
  morePanel.append(aiSupportButton);
  root.append(morePanel);
  moreButton.addEventListener('click', () => {
    const open = morePanel.hidden; morePanel.hidden = !open;
    moreButton.setAttribute('aria-expanded',String(open));
  });
  document.addEventListener('click', event => {
    if (!bottomNav.contains(event.target) && !morePanel.contains(event.target)) {
      morePanel.hidden = true; moreButton.setAttribute('aria-expanded','false');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { morePanel.hidden = true; moreButton.setAttribute('aria-expanded','false'); }
  });
  function render(key, updateUrl) {
    const selected = pages[key] ? key : 'home';
    const page = pages[selected];
    home.hidden = selected !== 'home';
    bookingColumn.hidden = selected !== 'book';
    activityColumn.hidden = !['activity','tracking'].includes(selected);
    syncOrderPicker();
    trackingIntro.hidden = selected !== 'tracking';
    grid.hidden = !['book','activity','tracking'].includes(selected);
    wallet.hidden = selected !== 'wallet';
    if (account) account.hidden = selected !== 'account';
    inboxPanel.hidden = selected !== 'inbox';
    if (heading) heading.textContent = page.title;
    if (description) description.textContent = page.description;
    if (navCurrent) navCurrent.textContent = page.current;
    bottomNav.querySelectorAll('a[data-nav-page]').forEach(link => {
      const active = link.dataset.navPage === selected;
      link.classList.toggle('is-active',active);
      if(active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    const moreActive = ['wallet','account','inbox'].includes(selected);
    moreButton.classList.toggle('is-active',moreActive);
    morePanel.querySelectorAll('a[data-more-page]').forEach(link => {
      const active = link.dataset.morePage === selected;
      link.classList.toggle('is-active',active);
      if(active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    morePanel.hidden = true; moreButton.setAttribute('aria-expanded','false');
    nav.querySelectorAll('a[data-page]').forEach(link => {
      const active = link.dataset.page === selected;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    body.dataset.customerPage = selected;
    document.dispatchEvent(new CustomEvent('swifthaul:page-change', { detail: { app: 'customer', page: selected } }));
    syncOrderPicker();
    document.title = 'SwiftHaul SA · Customer · ' + page.current;
    if (updateUrl) {
      const params = new URLSearchParams(location.search);
      params.set('page', selected);
      if (selected !== 'activity' && selected !== 'tracking') params.delete('waybill');
      history.pushState({ page:selected }, '', location.pathname + '?' + params.toString());
    }
    window.scrollTo({ top:0, behavior:'instant' });
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-page]');
    if (!link || link.target === '_blank' || event.defaultPrevented) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin) return;
    event.preventDefault();
    render(link.dataset.page || 'home', true);
  });
  window.addEventListener('popstate', () => render(new URLSearchParams(location.search).get('page') || 'book', false));
  render(new URLSearchParams(location.search).get('page') || 'book', false);
})();