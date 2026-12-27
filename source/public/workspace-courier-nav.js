(() => {
  const app = document.body.dataset.app;
  if (app !== 'driver' && app !== 'company') return;
  const workspace = document.getElementById('workspace');
  const originalNav = workspace?.querySelector('.section-links');
  if (!workspace || !originalNav || workspace.querySelector('.courier-bottom-nav')) return;

  const primary = app === 'company'
    ? [
        {key:'overview',label:'Home',icon:'⌂'},
        {key:'dispatch',label:'Dispatch',icon:'▣'},
        {key:'map',label:'Map',href:'map.html',icon:'⌖'},
        {key:'drivers',label:'Drivers',icon:'◎'},
        {key:'notifications',label:'Alerts',icon:'♧'}
      ]
    : [
        {key:'home',label:'Home',icon:'⌂'},
        {key:'deliveries',label:'Deliveries',icon:'▣'},
        {key:'availability',label:'Availability',icon:'◉'},
        {key:'earnings',label:'Earnings',icon:'R'}
      ];

  const nav = document.createElement('nav');
  nav.className = 'courier-bottom-nav';
  nav.setAttribute('aria-label', app === 'driver' ? 'Driver main navigation' : 'Company Admin main navigation');
  const morePanel = document.createElement('div');
  morePanel.className = 'courier-more-panel';
  morePanel.hidden = true;
  morePanel.setAttribute('aria-label','More workspace pages');

  const originalFor = key => [...originalNav.querySelectorAll('a[data-page]')].find(a => a.dataset.page === key);
  const currentKey = () => new URLSearchParams(location.search).get('page') || (app === 'driver' ? 'home' : 'overview');

  function makeLink(item, isMore = false) {
    const original = item.key === 'map' ? null : originalFor(item.key);
    const link = document.createElement('a');
    link.href = item.href || original?.getAttribute('href') || '#';
    link.className = isMore ? 'courier-more-link' : 'courier-bottom-link';
    if (item.key) link.dataset.courierKey = item.key;
    if (!isMore) {
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden','true');
      icon.textContent = item.icon;
      const label = document.createElement('small');
      label.textContent = item.label;
      link.append(icon,label);
    } else link.textContent = item.label;
    if (original) link.addEventListener('click', event => {
      event.preventDefault();
      if (app === 'company') {
        const changed = window.swiftHaulCompanyNavigate?.(item.key);
        if (changed !== true) return;
      } else {
        original.click();
      }
      updateActive(item.key);
      closeMore();
    });
    return link;
  }

  primary.forEach(item => nav.append(makeLink(item)));
  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.className = 'courier-bottom-link courier-more-button';
  moreButton.setAttribute('aria-expanded','false');
  moreButton.innerHTML = '<span aria-hidden="true">•••</span><small>More</small>';
  nav.append(moreButton);

  const primaryKeys = new Set(primary.map(item => item.key));
  [...originalNav.querySelectorAll('a[data-page]')].filter(a => !primaryKeys.has(a.dataset.page)).forEach(original => {
    morePanel.append(makeLink({key:original.dataset.page,label:original.textContent.trim()},true));
  });
  if (app === 'driver') {
    const help = makeLink({key:'help',label:'Help & support',href:'https://wa.me/27615083880'},true);
    help.target = '_blank';
    help.rel = 'noopener noreferrer';
    morePanel.append(help);
  }

  function updateActive(key = currentKey()) {
    let inMore = false;
    nav.querySelectorAll('[data-courier-key]').forEach(link => {
      const active = link.dataset.courierKey === key;
      link.classList.toggle('is-active',active);
      if (active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    morePanel.querySelectorAll('[data-courier-key]').forEach(link => {
      const active = link.dataset.courierKey === key;
      link.classList.toggle('is-active',active);
      if (active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
      if (active) inMore = true;
    });
    moreButton.classList.toggle('is-active',inMore);
  }
  function closeMore() {
    morePanel.hidden = true;
    moreButton.setAttribute('aria-expanded','false');
  }
  moreButton.addEventListener('click',() => {
    const open = morePanel.hidden;
    morePanel.hidden = !open;
    moreButton.setAttribute('aria-expanded',String(open));
  });
  originalNav.addEventListener('click',event => {
    const link = event.target.closest('a[data-page]');
    if (!link) return;
    updateActive(link.dataset.page);
    closeMore();
  },true);
  addEventListener('popstate',() => updateActive());
  // Keep the shared bar in sync when a page controller changes sections programmatically.
  document.addEventListener('swifthaul:page-change',event => {
    if(event.detail?.app===app && event.detail?.page) updateActive(event.detail.page);
  });
  document.addEventListener('click',event => {
    if (!nav.contains(event.target) && !morePanel.contains(event.target)) closeMore();
  });
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') closeMore();
  });
  workspace.append(morePanel,nav);
  updateActive();
})();