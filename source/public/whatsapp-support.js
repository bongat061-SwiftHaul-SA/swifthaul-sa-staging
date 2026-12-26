(() => {
  'use strict';
  if (window.__swiftHaulWhatsAppSupportMounted) return;
  window.__swiftHaulWhatsAppSupportMounted = true;

  const number = '27615083880';
  const platform = document.currentScript?.dataset.platform || document.body?.dataset.app || 'website';
  const labels = {
    customer: 'Customer app',
    driver: 'Driver app',
    company: 'Company Admin app',
    support: 'Support Centre',
    website: 'SwiftHaul website'
  };
  const platformLabel = labels[platform] || labels.website;
  const message = 'Hello SwiftHaul, I need assistance. I am contacting you from the ' + platformLabel + '.';
  const chatUrl = 'https://wa.me/' + number + '?text=' + encodeURIComponent(message);

  const style = document.createElement('style');
  style.textContent = '';
  document.head.appendChild(style);

  const wrap = document.createElement('div');
  wrap.id = 'swift-haul-whatsapp-launcher-wrap';
  wrap.innerHTML = `
    <button id="swift-haul-whatsapp-launcher" type="button" aria-label="Open SwiftHaul WhatsApp support" aria-expanded="false">
      <span class="shwa-icon" aria-hidden="true">◉</span>
      <span class="shwa-launch-copy"><strong>Message SwiftHaul</strong><small>WhatsApp Business support</small></span>
      <span class="shwa-arrow" aria-hidden="true">↗</span>
    </button>
    <button id="swift-haul-whatsapp-dismiss" type="button" aria-label="Hide WhatsApp support launcher" title="Hide WhatsApp support">×</button>`;
  document.body.appendChild(wrap);

  const popup = document.createElement('section');
  popup.id = 'swift-haul-whatsapp-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'false');
  popup.setAttribute('aria-labelledby', 'shwa-title');
  popup.hidden = true;
  popup.innerHTML = `
    <header class="shwa-header">
      <span class="shwa-brand"><span class="shwa-brand-icon" aria-hidden="true">◉</span><span><strong id="shwa-title">SwiftHaul WhatsApp Support</strong><small>WhatsApp Business · 061 508 3880</small></span></span>
      <button type="button" id="shwa-close" aria-label="Close WhatsApp support">×</button>
    </header>
    <div class="shwa-content">
      <p class="shwa-intro">Hello! Choose an option to contact our team. Your message will identify which SwiftHaul platform you are using.</p>
      <a class="shwa-chat-button" href="${chatUrl}" target="_blank" rel="noopener noreferrer">
        <span aria-hidden="true">◉</span><span><strong>Message SwiftHaul on WhatsApp</strong><small>Open a direct WhatsApp conversation</small></span><b aria-hidden="true">↗</b>
      </a>
      <div class="shwa-notification-row">
        <span class="shwa-bell" aria-hidden="true">🔔</span>
        <span class="shwa-notification-copy"><strong>New-message notifications</strong><small id="shwa-notification-status">Enable device notifications for SwiftHaul alerts.</small></span>
        <button type="button" id="shwa-enable-notifications" aria-label="Enable notifications">Enable</button>
      </div>
      <p class="shwa-notice" id="shwa-notice" role="status" aria-live="polite">Background WhatsApp message alerts will work once the WhatsApp Business inbox is connected to SwiftHaul's push-notification service.</p>
    </div>`;
  document.body.appendChild(popup);

  const launcher = document.getElementById('swift-haul-whatsapp-launcher');
  const dismiss = document.getElementById('swift-haul-whatsapp-dismiss');
  const close = document.getElementById('shwa-close');
  const enable = document.getElementById('shwa-enable-notifications');
  const status = document.getElementById('shwa-notification-status');
  const notice = document.getElementById('shwa-notice');
  const chatButton = popup.querySelector('.shwa-chat-button');

  function openPopup() {
    popup.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    close.focus();
  }
  function closePopup() {
    popup.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }
  launcher.addEventListener('click', openPopup);
  close.addEventListener('click', closePopup);
  dismiss.addEventListener('click', () => { wrap.hidden = true; popup.hidden = true; });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !popup.hidden) closePopup();
  });
  document.addEventListener('click', event => {
    if (!popup.hidden && !popup.contains(event.target) && !wrap.contains(event.target)) {
      popup.hidden = true;
      launcher.setAttribute('aria-expanded', 'false');
    }
  });

  async function enableNotifications() {
    if (!('Notification' in window)) {
      status.textContent = 'This browser does not support device notifications.';
      notice.textContent = 'Use WhatsApp directly for replies. Device notifications are not supported by this browser.';
      return;
    }
    // Reuse the app's existing authenticated push-subscription flow where it exists.
    if (['customer', 'driver', 'company'].includes(platform)) {
      const appPushButton = document.querySelector('.push-alert-toggle');
      if (appPushButton) {
        status.textContent = 'Connecting this signed-in account to SwiftHaul device alerts…';
        appPushButton.click();
        notice.textContent = 'The existing SwiftHaul push service is being enabled for this account. Incoming WhatsApp alerts will begin only after the Business inbox webhook is connected.';
        return;
      }
      status.textContent = 'Sign in to your SwiftHaul account before enabling app notifications.';
      notice.textContent = 'After signing in, open this WhatsApp panel again and enable notifications. The app will use its existing secure push-subscription service.';
      return;
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== 'granted') {
        status.textContent = 'Notifications are not enabled. Check your phone or browser settings.';
        notice.textContent = 'SwiftHaul cannot send alerts while notification permission is blocked.';
        return;
      }
      status.textContent = 'Device notification permission is enabled.';
      enable.textContent = 'Enabled';
      enable.disabled = true;
      notice.textContent = 'Permission is ready. Incoming WhatsApp alerts still require a browser push subscription and the WhatsApp Business webhook connection.';
    } catch (error) {
      status.textContent = 'Could not enable notifications on this device.';
    }
  }
  enable.addEventListener('click', enableNotifications);
  if ('Notification' in window && Notification.permission === 'granted') {
    status.textContent = 'Device notification permission is enabled.';
    enable.textContent = 'Enabled';
    enable.disabled = true;
  }

  // The existing app service workers forward push payloads to open app windows.
  // When the Business webhook is connected, WhatsApp message payloads can light
  // the bell and show the unread count without changing this shared UI.
  let unread = 0;
  function markUnread(payload) {
    if (!payload || payload.type !== 'whatsapp-message') return;
    unread = Math.min(99, unread + 1);
    let badge = launcher.querySelector('.shwa-unread');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'shwa-unread';
      badge.setAttribute('aria-label', 'Unread WhatsApp messages');
      launcher.appendChild(badge);
    }
    badge.textContent = String(unread);
    badge.hidden = false;
    status.textContent = unread + ' new WhatsApp message notification' + (unread === 1 ? '' : 's') + ' received.';
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'swifthaul:push-notification') markUnread(event.data.payload);
    });
  }
  window.addEventListener('swifthaul:whatsapp-message', event => markUnread(event.detail));
  chatButton.addEventListener('click', () => {
    unread = 0;
    const badge = launcher.querySelector('.shwa-unread');
    if (badge) badge.hidden = true;
  });
})();