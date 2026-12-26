(() => {
  const body = document.body;
  if (body.dataset.app !== 'driver') return;

  const storageKey = 'swifthaul.driver.theme';
  const allowed = new Set(['dark', 'light', 'system']);
  const media = window.matchMedia('(prefers-color-scheme: light)');
  let preference = 'dark';
  try {
    const saved = localStorage.getItem(storageKey);
    if (allowed.has(saved)) preference = saved;
  } catch {}

  const select = document.createElement('select');
  select.id = 'driver-theme-select';
  select.name = 'driver_theme';
  select.setAttribute('aria-label', 'Driver app appearance theme');
  select.innerHTML = '<option value="dark">Dark</option><option value="light">Light</option><option value="system">System default</option>';

  function applyTheme() {
    const resolved = preference === 'system' ? (media.matches ? 'light' : 'dark') : preference;
    body.dataset.driverTheme = resolved;
    body.dataset.driverThemePreference = preference;
    select.value = preference;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'light' ? '#f3f5f8' : '#080a0e';
  }

  select.addEventListener('change', () => {
    preference = allowed.has(select.value) ? select.value : 'dark';
    try { localStorage.setItem(storageKey, preference); } catch {}
    applyTheme();
  });
  media.addEventListener?.('change', () => {
    if (preference === 'system') applyTheme();
  });
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    preference = allowed.has(event.newValue) ? event.newValue : 'dark';
    applyTheme();
  });

  applyTheme();

  function installAppearance() {
    const panel = document.getElementById('driver-account-settings');
    if (!panel || panel.querySelector('.driver-appearance-group')) return;
    const appearance = document.createElement('details');
    appearance.className = 'driver-setting-group driver-appearance-group';
    appearance.innerHTML = '<summary><span class="driver-setting-icon" aria-hidden="true">A</span><span><strong>Appearance</strong><small>Choose how SwiftHaul looks on this device</small></span><b aria-hidden="true">+</b></summary><div class="driver-theme-controls"><label for="driver-theme-select">App theme</label></div>';
    appearance.querySelector('.driver-theme-controls').append(select);
    const profilePhoto = panel.querySelector('.driver-profile-photo');
    panel.insertBefore(appearance, profilePhoto || panel.querySelector('.driver-setting-group'));
  }
  document.addEventListener('account-ready', installAppearance);
  installAppearance();
})();