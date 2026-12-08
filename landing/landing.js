(() => {
  const menuButton = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.main-nav');
  menuButton?.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('open');
    menuButton?.setAttribute('aria-expanded', 'false');
  }));
  const items = {
    bike: {title:'Motorbike delivery.', description:'A nimble option for smaller parcels and quick point-to-point deliveries.', price:'R49', art:'bike-drawing', symbol:'◉━━━━◉'},
    van: {title:'Bakkie / Van delivery.', description:'A flexible option for everyday parcels, boxes and medium-sized items.', price:'R89', art:'van-drawing', symbol:'▰━━━━▰'},
    truck4: {title:'4-ton truck delivery.', description:'More room for larger loads and deliveries that need extra carrying capacity.', price:'R249', art:'truck-drawing', symbol:'▰━━━▰'},
    truck8: {title:'8-ton truck delivery.', description:'A larger-capacity option for substantial loads and bigger delivery requirements.', price:'R349', art:'truck-drawing', symbol:'▰━━━━▰'}
  };
  document.querySelectorAll('.vehicle-tab').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('.vehicle-tab').forEach(item => {
      item.classList.toggle('active', item === tab);
      item.setAttribute('aria-selected', String(item === tab));
    });
    const item = items[tab.dataset.vehicle];
    if (!item) return;
    document.getElementById('vehicle-title').textContent = item.title;
    document.getElementById('vehicle-description').textContent = item.description;
    document.getElementById('vehicle-price').textContent = item.price;
    const art = document.getElementById('vehicle-illustration');
    art.querySelector('.bike-drawing').textContent = item.symbol;
  }));
  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    }), {threshold:0.12});
    revealItems.forEach(item => observer.observe(item));
  } else revealItems.forEach(item => item.classList.add('visible'));
  document.getElementById('year').textContent = new Date().getFullYear();
})();