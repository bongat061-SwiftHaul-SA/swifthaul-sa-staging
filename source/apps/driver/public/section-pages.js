(() => {
  const root = document.querySelector('body[data-app="driver"] #workspace .page');
  if (!root) return;
  const nav = root.querySelector('.section-links');
  const heading = root.querySelector('.page-heading h1');
  const description = root.querySelector('.page-heading .subtle');
  const stats = root.querySelector('#earnings');
  const grid = root.querySelector('.workspace-grid');
  const dispatches = root.querySelector('#dispatches');
  let cargo = root.querySelector('#cargo-measurements');
  const historyPanel = document.createElement('section');
  historyPanel.id = 'driver-delivery-history';
  historyPanel.className = 'panel';
  historyPanel.innerHTML = '<h2>Delivery history</h2><p class="subtle">Completed, failed and cancelled deliveries are listed here after your account loads its dispatch records.</p><div id="driver-delivery-history-list" class="operations-list"><p>No completed deliveries yet.</p></div>';
  grid?.insertAdjacentElement('afterend', historyPanel);
  const account = root.querySelector('#account-details');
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
    cargo: { title: 'Cargo & vehicle verification.', description: 'Record vehicle payload capacity, measure parcels and confirm combined physical cargo space.', show: ['cargo'] }
  };
  const pageNodes = { stats, dispatches, history: historyPanel, availability, payouts, cash, premium, account, cargo, 'insurance-claims': insuranceClaims };
  const earningsNote = document.createElement('section');
  earningsNote.className = 'panel driver-earnings-note';
  earningsNote.innerHTML = '<h2>How delivery earnings work</h2><p>For completed deliveries, the current standard split is 75% to the driver and 25% to the platform. Vehicle-specific rates may be introduced after operating costs are established.</p>';
  root.insertBefore(earningsNote, grid.nextSibling);
  pageNodes['earnings-note'] = earningsNote;
  function render(key, updateUrl) {
    const page = pages[key] || pages.home;
    // Cargo UI is mounted by cargo-measurements.js. Resolve it at render time as
    // a safeguard for Android WebViews where deferred script timing can vary.
    cargo = root.querySelector('#cargo-measurements') || cargo;
    if (cargo) pageNodes.cargo = cargo;
    Object.entries(pageNodes).forEach(([name,node]) => { if (node) node.hidden = !page.show.includes(name); });
    if (grid) {
      const visibleChild = [dispatches, account].some(node => node && !node.hidden);
      grid.hidden = !visibleChild;
    }
    if (heading) heading.textContent = page.title;
    if (description) description.textContent = page.description;
    const navCurrent = nav?.closest('.workspace-navigation')?.querySelector('[data-nav-current]');
    if (navCurrent) navCurrent.textContent = page.title.replace(/\.$/,'');
    nav?.querySelectorAll('a').forEach(link => {
      const selected = link.dataset.page === key;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    document.title = 'SwiftHaul SA · Driver · ' + page.title.replace(/\.$/,'');
    if (updateUrl) history.pushState({ page:key }, '', '?page=' + encodeURIComponent(key));
    nav?.closest('details')?.removeAttribute('open');
    window.scrollTo({ top:0, behavior:'instant' });
  }
  // Delegate navigation so links added by feature modules remain functional.
  nav?.addEventListener('click', event => {
    const link = event.target.closest('a[data-page]');
    if (!link || !nav.contains(link)) return;
    event.preventDefault();
    render(link.dataset.page || 'home', true);
  });
  window.addEventListener('popstate', () => render(new URLSearchParams(location.search).get('page') || 'home', false));
  const key = new URLSearchParams(location.search).get('page') || 'home';
  render(key, false);
})();