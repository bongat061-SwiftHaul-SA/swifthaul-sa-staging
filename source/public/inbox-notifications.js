(() => {
  const APP_IDS = {
    customer: 'za.co.swifthaul.customer',
    driver: 'za.co.swifthaul.driver',
    company: 'za.co.swifthaul.company'
  };
  let root = null, list = null, badge = null, panel = null, status = null;
  let userId = '', loading = false, refreshTimer = null;

  const client = () => window.swiftHaulSupabase;
  const appId = () => APP_IDS[document.body?.dataset.app || ''];
  const formatTime = value => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };
  const safeUrl = value => {
    try {
      const url = new URL(String(value || './'), location.href);
      return url.origin === location.origin ? url.href : location.href;
    } catch { return location.href; }
  };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function mount() {
    if (root || document.body.dataset.guestPreview === 'true' || !appId()) return;
    const account = document.querySelector('#workspace .topbar .account');
    if (!account) return;

    root = make('div', 'sh-inbox');
    const toggle = make('button', 'sh-inbox-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', 'Open notifications');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>';
    badge = make('span', 'sh-inbox-badge');
    badge.hidden = true;
    toggle.append(badge);

    panel = make('section', 'sh-inbox-panel');
    panel.hidden = true;
    const header = make('div', 'sh-inbox-header');
    const heading = make('div', 'sh-inbox-heading');
    heading.append(make('strong', '', 'Notifications'), make('span', 'sh-inbox-caption', 'Your latest SwiftHaul updates'));
    const close = make('button', 'sh-inbox-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close notifications');
    header.append(heading, close);
    const tools = make('div', 'sh-inbox-tools');
    const markAll = make('button', 'sh-inbox-mark-all', 'Mark all as read');
    markAll.type = 'button';
    tools.append(markAll);
    list = make('div', 'sh-inbox-list');
    list.setAttribute('aria-live', 'polite');
    status = make('p', 'sh-inbox-status', 'Loading your notifications…');
    panel.append(header, tools, list, status);
    root.append(toggle, panel);
    account.insertBefore(root, account.firstChild);

    toggle.addEventListener('click', async () => {
      const opening = panel.hidden;
      panel.hidden = !opening;
      toggle.setAttribute('aria-expanded', String(opening));
      if (opening) await load();
    });
    close.addEventListener('click', () => { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); });
    markAll.addEventListener('click', markAllRead);
    document.addEventListener('click', event => {
      if (root && !root.contains(event.target)) {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && panel && !panel.hidden) {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    refreshTimer = window.setInterval(() => { if (document.visibilityState === 'visible') refreshCount(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshCount(); });
    load();
  }

  async function currentUser() {
    const api = client();
    if (!api) throw new Error('Your secure account connection is unavailable.');
    const { data, error } = await api.auth.getUser();
    if (error || !data?.user) throw new Error('Sign in again to view your notifications.');
    return data.user;
  }

  async function refreshCount() {
    if (!userId || !client()) return;
    try {
      const { count, error } = await client().from('user_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('app_id', appId()).eq('is_read', false);
      if (error) throw error;
      badge.textContent = count > 99 ? '99+' : String(count || '');
      badge.hidden = !count;
    } catch (error) {
      console.warn('SwiftHaul inbox unread count unavailable:', error.message || error);
    }
  }

  async function load() {
    if (loading || !list) return;
    loading = true;
    status.textContent = 'Loading your notifications…';
    try {
      const user = await currentUser();
      userId = user.id;
      const [rowsResult, countResult] = await Promise.all([
        client().from('user_notifications')
          .select('id,category,title,message,deep_link,is_read,created_at')
          .eq('user_id', userId).eq('app_id', appId())
          .order('created_at', { ascending: false }).limit(20),
        client().from('user_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId).eq('app_id', appId()).eq('is_read', false)
      ]);
      if (rowsResult.error) throw rowsResult.error;
      if (countResult.error) throw countResult.error;
      render(rowsResult.data || []);
      const unread = countResult.count || 0;
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.hidden = !unread;
      status.textContent = rowsResult.data?.length ? 'Showing your 20 most recent notifications.' : 'You’re all caught up. New updates will appear here.';
    } catch (error) {
      list.replaceChildren();
      status.textContent = error.message || 'Notifications could not be loaded. Please try again.';
    } finally { loading = false; }
  }

  function render(rows) {
    list.replaceChildren();
    for (const row of rows) {
      const item = make('button', 'sh-inbox-item' + (row.is_read ? '' : ' is-unread'));
      item.type = 'button';
      const top = make('span', 'sh-inbox-item-top');
      top.append(make('strong', 'sh-inbox-item-title', row.title || 'SwiftHaul update'));
      top.append(make('span', 'sh-inbox-time', formatTime(row.created_at)));
      const message = make('span', 'sh-inbox-message', row.message || '');
      const category = make('span', 'sh-inbox-category', String(row.category || 'update').replaceAll('_', ' '));
      item.append(top, message, category);
      item.addEventListener('click', () => openNotification(row));
      list.append(item);
    }
  }

  async function openNotification(row) {
    try {
      if (!row.is_read) {
        const { error } = await client().from('user_notifications')
          .update({ is_read: true, read_at: new Date().toISOString() })
          .eq('id', row.id).eq('user_id', userId);
        if (error) throw error;
      }
    } catch (error) {
      console.warn('Could not mark SwiftHaul notification as read:', error.message || error);
    }
    location.assign(safeUrl(row.deep_link));
  }

  async function markAllRead() {
    if (!userId || !client()) return;
    const { error } = await client().from('user_notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userId).eq('app_id', appId()).eq('is_read', false);
    if (error) {
      status.textContent = 'Notifications could not be marked as read. Please try again.';
      return;
    }
    await load();
  }

  function clear() {
    if (refreshTimer) window.clearInterval(refreshTimer);
    refreshTimer = null;
    root?.remove();
    root = list = badge = panel = status = null;
    userId = '';
  }

  document.addEventListener('account-ready', mount);
  document.addEventListener('account-cleared', clear);
  if (document.body.dataset.authState === 'authenticated') mount();
})();