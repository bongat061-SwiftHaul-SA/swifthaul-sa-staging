(() => {
  const root = document.querySelector('body[data-app="driver"] #workspace .page');
  if (!root) return;
  const nav = root.querySelector('.section-links');
  const heading = root.querySelector('.page-heading h1');
  const description = root.querySelector('.page-heading .subtle');
  const stats = root.querySelector('#earnings');
  const grid = root.querySelector('.workspace-grid');
  const dispatches = root.querySelector('#dispatches');
  const homeHero = root.querySelector('.driver-home-hero');
  const historyPanel = document.createElement('section');
  historyPanel.id = 'driver-delivery-history';
  historyPanel.className = 'panel';
  historyPanel.innerHTML = '<h2>Delivery history</h2><p class="subtle">Completed, failed and cancelled deliveries are listed here after your account loads its dispatch records.</p><div id="driver-delivery-history-list" class="operations-list"><p>No completed deliveries yet.</p></div>';
  grid?.insertAdjacentElement('afterend', historyPanel);
  const account = root.querySelector('#account-details');
  const learningPanel = document.createElement('section');
  learningPanel.id = 'driver-learning-centre'; learningPanel.className = 'panel driver-learning-centre'; learningPanel.hidden = true;
  learningPanel.innerHTML = '<div id="driver-learning-centre-content"><p>Loading Driver Learning Centre…</p></div>';
  root.append(learningPanel);
  const inboxPanel = document.createElement('section');
  inboxPanel.id = 'driver-inbox-panel';
  inboxPanel.className = 'panel driver-inbox-panel';
  inboxPanel.hidden = true;
  inboxPanel.innerHTML = '<h2>Delivery inbox</h2><p class="subtle">Private conversations linked to your assigned dispatches.</p><div data-inbox-content><p>Sign in to view your delivery messages.</p></div>';
  root.append(inboxPanel);
  const availability = root.querySelector('#availability');
  const payouts = root.querySelector('#payouts');
  const premium = root.querySelector('#premium');
  const insuranceClaims = root.querySelector('#insurance-claims');
  const cash = root.querySelector('#cash-management');
  const pages = {
    home: { title: 'Ready for the road.', description: 'Your driver home, with a quick view of your delivery activity.', show: ['stats'] },
    deliveries: { title: 'Your deliveries.', description: 'Review assigned work and follow each active route from one focused page.', show: ['dispatches'] },
    history: { title: 'Delivery history.', description: 'Review completed, failed and cancelled deliveries from your dispatch history.', show: ['history'] },
    availability: { title: 'Choose when to drive.', description: 'Manage your online status and delivery offer availability.', show: ['availability'] },
    earnings: { title: 'Your earnings.', description: 'Track completed work and your driver earnings at a glance.', show: ['stats','earnings-note'] },
    payouts: { title: 'Payouts.', description: 'Review your available balance, bank payout requests and payout history.', show: ['payouts'] },
    cash: { title: 'Cash & deposits.', description: 'Record customer cash held for SwiftHaul and reconcile your company deposits.', show: ['cash'] },
    membership: { title: 'Premium membership.', description: 'Manage membership, priority benefits and rewards.', show: ['premium'] },
    'insurance-claims': { title: 'Insurance claims.', description: 'Submit and track accident claims linked to your active assigned dispatches.', show: ['insurance-claims'] },
    account: { title: 'Your account.', description: 'Your driver profile and support details.', show: ['account'] },
    inbox: { title: 'Your delivery inbox.', description: 'Private conversations with customers linked to your assigned deliveries.', show: ['inbox'] },
    learning: { title: 'Driver Learning Centre.', description: 'Eight mandatory modules for safe, reliable delivery work.', show: ['learning'] }
  };
  const pageNodes = { stats, dispatches, history: historyPanel, availability, payouts, cash, premium, account, inbox: inboxPanel, learning: learningPanel, 'insurance-claims': insuranceClaims };
  let currentPageKey = new URLSearchParams(location.search).get('page') || 'home';
  let userNavigated = false;
  const bottomNav = document.createElement('nav');
  bottomNav.className = 'driver-bottom-nav';
  bottomNav.setAttribute('aria-label','Driver navigation');
  const driverNavItems = [['home','Home','⌂'],['deliveries','Dispatch','↗'],['earnings','Earnings','R'],['account','Account','◎']];
  driverNavItems.forEach(([key,label,mark]) => {
    const link = document.createElement('a'); link.href='?page='+key; link.dataset.driverPage=key;
    link.innerHTML='<span aria-hidden="true">'+mark+'</span><small>'+label+'</small>';
    bottomNav.append(link);
  });
  const moreButton = document.createElement('button');
  moreButton.type='button'; moreButton.className='driver-bottom-nav-link driver-more-button';
  moreButton.setAttribute('aria-expanded','false');
  moreButton.innerHTML='<span aria-hidden="true">•••</span><small>More</small>';
  bottomNav.append(moreButton);
  const morePanel = document.createElement('div'); morePanel.className='driver-more-panel'; morePanel.hidden=true;
  [['history','History'],['availability','Availability'],['payouts','Payouts'],['cash','Cash & deposits'],['membership','Premium & rewards'],['insurance-claims','Insurance claims'],['learning','Learning Centre'],['inbox','Delivery inbox']].forEach(([key,label])=>{
    const link=document.createElement('a'); link.href='?page='+key; link.dataset.driverPage=key; link.textContent=label; morePanel.append(link);
  });
  root.append(bottomNav,morePanel);
  moreButton.addEventListener('click',()=>{morePanel.hidden=!morePanel.hidden;moreButton.setAttribute('aria-expanded',String(!morePanel.hidden));});
  document.addEventListener('click',event=>{if(!bottomNav.contains(event.target)&&!morePanel.contains(event.target)){morePanel.hidden=true;moreButton.setAttribute('aria-expanded','false');}});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){morePanel.hidden=true;moreButton.setAttribute('aria-expanded','false');}});
  document.addEventListener('dispatches-rendered',event=>{
    const active=(event.detail?.orders||[]).filter(order=>['accepted','picked_up','in_transit'].includes(order.status));
    document.body.dataset.driverActiveDelivery=active.length?'true':'false';
    if(active.length && currentPageKey==='home' && !userNavigated){
      const params=new URLSearchParams(location.search);params.set('page','deliveries');
      history.replaceState({page:'deliveries'},'','?'+params.toString());
      render('deliveries',false);
    }
  });
  const earningsNote = document.createElement('section');
  earningsNote.className = 'panel driver-earnings-note';
  earningsNote.innerHTML = '<h2>How delivery earnings work</h2><p>For completed deliveries, the current standard split is 75% to the driver and 25% to the platform. Vehicle-specific rates may be introduced after operating costs are established.</p>';
  root.insertBefore(earningsNote, grid.nextSibling);
  pageNodes['earnings-note'] = earningsNote;
  function render(key, updateUrl) {
    const page = pages[key] || pages.home;
    currentPageKey = pages[key] ? key : 'home';
    if (homeHero) homeHero.hidden = currentPageKey !== 'home';
    Object.entries(pageNodes).forEach(([name,node]) => { if (node) node.hidden = !page.show.includes(name); });
    if (grid) {
      const visibleChild = [dispatches, account].some(node => node && !node.hidden);
      grid.hidden = !visibleChild;
    }
    if (heading) heading.textContent = page.title;
    if (description) description.textContent = page.description;
    const navCurrent = nav?.closest('.workspace-navigation')?.querySelector('[data-nav-current]');
    if (navCurrent) navCurrent.textContent = page.title.replace(/\.$/,'');
    bottomNav.querySelectorAll('a[data-driver-page]').forEach(link=>{
      const selected=link.dataset.driverPage===currentPageKey;
      link.classList.toggle('is-active',selected);
      if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    const moreSelected=['history','availability','payouts','cash','membership','insurance-claims','learning','inbox'].includes(currentPageKey);
    moreButton.classList.toggle('is-active',moreSelected);
    morePanel.querySelectorAll('a[data-driver-page]').forEach(link=>{
      const selected=link.dataset.driverPage===currentPageKey;
      link.classList.toggle('is-active',selected);
    });
    morePanel.hidden=true;moreButton.setAttribute('aria-expanded','false');
    nav?.querySelectorAll('a').forEach(link => {
      const selected = link.dataset.page === key;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    document.title = 'SwiftHaul SA · Driver · ' + page.title.replace(/\.$/,'');
    if (updateUrl) history.pushState({ page:key }, '', '?page=' + encodeURIComponent(key));
    nav?.closest('details')?.removeAttribute('open');
    document.dispatchEvent(new CustomEvent('swifthaul:page-change', { detail: { app: 'driver', page: key } }));
    window.scrollTo({ top:0, behavior:'instant' });
  }
  root.querySelectorAll('a[data-page]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      userNavigated = true;
      render(link.dataset.page || 'home', true);
    });
  });
  bottomNav.querySelectorAll('a[data-driver-page]').forEach(link=>link.addEventListener('click',event=>{
    event.preventDefault(); userNavigated=true; render(link.dataset.driverPage||'home',true);
  }));
  morePanel.querySelectorAll('a[data-driver-page]').forEach(link=>link.addEventListener('click',event=>{
    event.preventDefault(); userNavigated=true; render(link.dataset.driverPage||'home',true);
  }));
  window.addEventListener('popstate', () => { userNavigated=true; render(new URLSearchParams(location.search).get('page') || 'home', false); });
  const key = new URLSearchParams(location.search).get('page') || 'home';
  render(key, false);
})();