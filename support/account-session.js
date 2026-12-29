import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.105.0';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../public/supabase-config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const panel = document.getElementById('support-account-session');
if (!panel) throw new Error('Support account panel is missing.');
const form = panel.querySelector('[data-support-login]');
const status = panel.querySelector('[data-support-auth-status]');
const signedIn = panel.querySelector('[data-support-signed-in]');
const signedOut = panel.querySelector('[data-support-signed-out]');
const submit = form.querySelector('button[type="submit"]');

let lastAccountSnapshot = '';
let accountPollTimer = null;
let accountPollBusy = false;
let activeAccountId = null;
let knownMessageIds = new Set();
let unreadSupportMessages = [];
let notificationListOpen = false;
const notificationToggle = signedIn.querySelector('[data-support-notification-toggle]');
const notificationCount = signedIn.querySelector('[data-support-unread-count]');
const notificationList = signedIn.querySelector('[data-support-notification-list]');
const notificationStatus = signedIn.querySelector('[data-support-notification-status]');
const backgroundPushButton = signedIn.querySelector('[data-support-background-push]');
let pushRegistration = null;
let pushPublicKey = null;
let backgroundPushEnabled = false;
function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}
async function prepareBackgroundPush(session) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    notificationStatus.textContent = 'Background push is not supported by this browser. The in-page notification bell will continue to work.';
    backgroundPushButton.disabled = true;
    return;
  }
  try {
    pushRegistration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    const { data, error } = await supabase.functions.invoke('push-notifications', {
      body: { action: 'public_key' },
      headers: { Authorization: 'Bearer ' + session.access_token }
    });
    if (error) throw new Error(error.message || 'Push notification setup is unavailable.');
    if (!data?.public_key) throw new Error('Push notification keys are not configured.');
    pushPublicKey = data.public_key;
    const existing = await pushRegistration.pushManager.getSubscription();
    notificationStatus.textContent = existing
      ? 'A browser subscription is available. Enable it below for this signed-in account.'
      : 'Background notifications are ready. Enable them when you are ready.';
  } catch (error) {
    notificationStatus.textContent = error?.message || 'Background notifications could not be prepared on this browser.';
    backgroundPushButton.disabled = true;
  }
}
async function disableBackgroundPush(session) {
  try {
    const subscription = await pushRegistration?.pushManager.getSubscription();
    if (subscription) {
      const { data, error } = await supabase.functions.invoke('push-notifications', {
        body: { action: 'unsubscribe', endpoint: subscription.endpoint },
        headers: { Authorization: 'Bearer ' + session.access_token }
      });
      if (error || !data?.success) throw new Error(error?.message || 'The server could not remove this subscription.');
      await subscription.unsubscribe();
    }
    backgroundPushEnabled = false;
    backgroundPushButton.textContent = 'Enable background notifications';
    notificationStatus.textContent = 'Background notifications are disabled on this browser.';
  } catch (error) {
    notificationStatus.textContent = error?.message || 'Unable to disable background notifications.';
  }
}
backgroundPushButton?.addEventListener('click', async () => {
  const current = await supabase.auth.getSession();
  const session = current.data?.session;
  if (!session) { notificationStatus.textContent = 'Please sign in again before changing notification settings.'; return; }
  if (backgroundPushEnabled) { await disableBackgroundPush(session); return; }
  backgroundPushButton.disabled = true;
  try {
    if (!pushRegistration || !pushPublicKey) await prepareBackgroundPush(session);
    if (!pushRegistration || !pushPublicKey) throw new Error('Background notifications are not available on this browser.');
    if (Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notification permission was not granted. You can change this in your browser settings.');
    }
    let subscription = await pushRegistration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await pushRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(pushPublicKey)
      });
    }
    const { data, error } = await supabase.functions.invoke('push-notifications', {
      body: { action: 'subscribe', subscription: subscription.toJSON() },
      headers: { Authorization: 'Bearer ' + session.access_token }
    });
    if (error || !data?.success) throw new Error(error?.message || 'The push subscription could not be saved securely.');
    backgroundPushEnabled = true;
    backgroundPushButton.textContent = 'Disable background notifications';
    notificationStatus.textContent = 'Background notifications are enabled on this browser. You can disable them here at any time.';
  } catch (error) {
    notificationStatus.textContent = error?.message || 'Unable to enable background notifications.';
  } finally {
    backgroundPushButton.disabled = false;
  }
});
function readMessageIds() {
  try { return new Set(JSON.parse(localStorage.getItem('swifthaul_support_read_' + activeAccountId) || '[]')); }
  catch { return new Set(); }
}
function saveReadMessageIds(ids) {
  try { localStorage.setItem('swifthaul_support_read_' + activeAccountId, JSON.stringify([...ids].slice(-500))); } catch {}
}
function renderSupportNotifications(messages) {
  const read = readMessageIds();
  unreadSupportMessages = (messages || []).filter(message => message.sender_type === 'agent' && !read.has(message.id));
  notificationCount.textContent = String(unreadSupportMessages.length);
  notificationCount.hidden = unreadSupportMessages.length === 0;
  notificationToggle.setAttribute('aria-label', unreadSupportMessages.length + ' unread support replies');
  notificationToggle.setAttribute('aria-expanded', String(notificationListOpen));
  notificationList.hidden = !notificationListOpen;
  notificationList.replaceChildren();
  if (!unreadSupportMessages.length) {
    const empty = document.createElement('p'); empty.className = 'support-notification-status'; empty.textContent = 'You are all caught up. No unread support replies.'; notificationList.append(empty); return;
  }
  for (const message of unreadSupportMessages) {
    const item = document.createElement('button'); item.type = 'button'; item.className = 'support-notification-item';
    const conversationId = message.conversation_id;
    const heading = document.createElement('strong'); heading.textContent = 'Reply on request ' + String(conversationId).slice(0,8).toUpperCase();
    const preview = document.createElement('small'); preview.textContent = String(message.body || 'New reply').slice(0,150);
    item.append(heading, preview);
    item.addEventListener('click', () => {
      const readNow = readMessageIds(); readNow.add(message.id); saveReadMessageIds(readNow);
      renderSupportNotifications(messages);
      const card = signedIn.querySelector('[data-conversation-id="' + conversationId + '"]');
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card?.querySelector('.support-account-thread')?.focus?.();
    });
    notificationList.append(item);
  }
}
notificationToggle?.addEventListener('click', () => { notificationListOpen = !notificationListOpen; notificationList.hidden = !notificationListOpen; notificationToggle.setAttribute('aria-expanded', String(notificationListOpen)); });
browserAlertsButton?.addEventListener('click', async () => {
  if (!('Notification' in window)) { notificationStatus.textContent = 'This browser does not support notification alerts.'; return; }
  const permission = await Notification.requestPermission();
  notificationStatus.textContent = permission === 'granted' ? 'Browser alerts enabled while the Support Centre is open.' : 'Browser alerts were not enabled. You can still see replies in the notification bell.';
  browserAlertsButton.textContent = permission === 'granted' ? 'Browser alerts enabled' : 'Try enabling browser alerts';
  browserAlertsButton.disabled = permission === 'granted';
});
async function loadAccountSupport(session, { silent = false } = {}) {
  const historyStatus = signedIn.querySelector('[data-support-history-status]');
  const list = signedIn.querySelector('[data-support-history-list]');
  if (!historyStatus || !list || accountPollBusy) return;
  accountPollBusy = true;
  try {
    const { data, error } = await supabase.functions.invoke('support-account-inbox', { headers: { Authorization: 'Bearer ' + session.access_token } });
    if (error) throw new Error(error.message || 'Support history is temporarily unavailable.');
    if (!data?.success) throw new Error(data?.message || 'Support history is temporarily unavailable.');
    const conversations = data.conversations || [];
    const messages = data.messages || [];
    const snapshot = JSON.stringify([conversations.map(c => [c.id,c.last_message_at,c.status]), messages.map(m => m.id)]);
    if (silent && snapshot === lastAccountSnapshot) return;
    const drafts = new Map();
    list.querySelectorAll('[data-conversation-id]').forEach(card => {
      const value = card.querySelector('.support-account-reply textarea')?.value;
      if (value) drafts.set(card.dataset.conversationId, value);
    });
    const newlyArrived = messages.filter(message => message.sender_type === 'agent' && !knownMessageIds.has(message.id));
    knownMessageIds = new Set(messages.map(message => message.id));
    lastAccountSnapshot = snapshot;
    historyStatus.textContent = conversations.length ? conversations.length + ' conversation(s) linked to this account. Updates are checked automatically.' : 'No support conversations are linked to this signed-in account yet. Guest support remains available below.';
    list.replaceChildren();
    const grouped = new Map();
    for (const message of messages) { if (!grouped.has(message.conversation_id)) grouped.set(message.conversation_id, []); grouped.get(message.conversation_id).push(message); }
    for (const conversation of conversations) {
      const card = document.createElement('article'); card.className = 'support-account-conversation'; card.dataset.conversationId = conversation.id;
      const heading = document.createElement('h5'); heading.textContent = 'Support request ' + conversation.id.slice(0, 8).toUpperCase();
      const meta = document.createElement('p'); meta.textContent = 'Status: ' + (conversation.status || 'open') + ' · Updated ' + (conversation.last_message_at ? new Date(conversation.last_message_at).toLocaleString('en-ZA') : '—');
      const thread = document.createElement('div'); thread.className = 'support-account-thread'; thread.tabIndex = 0; thread.setAttribute('aria-label','Support conversation messages');
      for (const message of grouped.get(conversation.id) || []) { const item = document.createElement('p'); const who = message.sender_type === 'agent' ? 'SwiftHaul Support' : message.sender_type === 'customer' ? 'You' : 'SwiftHaul'; item.textContent = who + ': ' + message.body + (message.created_at ? ' · ' + new Date(message.created_at).toLocaleString('en-ZA') : ''); thread.append(item); }
      if (!thread.childElementCount) thread.textContent = 'No messages are available in this conversation yet.';
      const replyForm = document.createElement('form'); replyForm.className = 'support-account-reply';
      const replyLabel = document.createElement('label'); replyLabel.textContent = conversation.status === 'closed' ? 'This conversation is closed.' : 'Reply to SwiftHaul Support';
      const replyInput = document.createElement('textarea'); replyInput.name = 'message'; replyInput.rows = 3; replyInput.maxLength = 3900; replyInput.required = true; replyInput.placeholder = 'Add information or respond to your support agent…'; replyInput.disabled = conversation.status === 'closed';
      replyInput.value = drafts.get(conversation.id) || '';
      const replyActions = document.createElement('div'); replyActions.className = 'support-account-reply-actions';
      const replyButton = document.createElement('button'); replyButton.type = 'submit'; replyButton.className = 'account-primary'; replyButton.textContent = 'Send reply'; replyButton.disabled = conversation.status === 'closed';
      const replyStatus = document.createElement('p'); replyStatus.className = 'support-account-reply-status'; replyStatus.setAttribute('role', 'status'); replyStatus.setAttribute('aria-live', 'polite');
      replyLabel.append(replyInput); replyActions.append(replyButton); replyForm.append(replyLabel, replyActions, replyStatus);
      if (conversation.status !== 'closed') replyForm.addEventListener('submit', async event => {
        event.preventDefault(); const message = replyInput.value.trim(); if (!message) return;
        const current = await supabase.auth.getSession(); const activeSession = current.data?.session;
        if (!activeSession) { replyStatus.textContent = 'Please sign in again before replying.'; return; }
        replyButton.disabled = true; replyStatus.textContent = 'Sending your reply…';
        try {
          const { data: replyData, error: replyError } = await supabase.functions.invoke('support-account-inbox', { body: { action: 'reply', conversationId: conversation.id, message }, headers: { Authorization: 'Bearer ' + activeSession.access_token } });
          if (replyError) throw new Error(replyError.message || 'Unable to send your reply.');
          if (!replyData?.success) throw new Error(replyData?.message || 'Unable to send your reply.');
          replyInput.value = ''; replyStatus.textContent = 'Reply sent. Your conversation has been updated.';
          await loadAccountSupport(activeSession);
        } catch (error) { replyStatus.textContent = error?.message || 'Unable to send your reply. Please try again.'; }
        finally { replyButton.disabled = false; }
      });
      card.append(heading, meta, thread, replyForm); list.append(card);
    }
    renderSupportNotifications(messages);
  } catch (error) { historyStatus.textContent = error?.message || 'Support history is temporarily unavailable.'; }
  finally { accountPollBusy = false; }
}
function startAccountPolling(session) {
  if (accountPollTimer) window.clearInterval(accountPollTimer);
  accountPollTimer = window.setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    const current = await supabase.auth.getSession();
    if (current.data?.session) await loadAccountSupport(current.data.session, { silent: true });
  }, 7000);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && signedIn && !signedIn.hidden) {
    supabase.auth.getSession().then(({data}) => data?.session && loadAccountSupport(data.session, {silent:true}));
  }
});

const newRequestForm = signedIn.querySelector('[data-support-new-request]');
newRequestForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const button = newRequestForm.querySelector('[data-support-request-submit]');
  const requestStatus = newRequestForm.querySelector('[data-support-request-status]');
  const sessionResult = await supabase.auth.getSession();
  const session = sessionResult.data?.session;
  if (!session) { requestStatus.textContent = 'Please sign in again before sending your request.'; return; }
  const topic = newRequestForm.elements.topic.value;
  const message = newRequestForm.elements.message.value.trim();
  if (!topic || !message) return;
  button.disabled = true; requestStatus.textContent = 'Sending your secure request…';
  try {
    const { data, error } = await supabase.functions.invoke('support-account-inbox', { body: { action: 'create', topic, message }, headers: { Authorization: 'Bearer ' + session.access_token } });
    if (error) throw new Error(error.message || 'Unable to send your request.');
    if (!data?.success) throw new Error(data?.message || 'Unable to send your request.');
    newRequestForm.reset(); requestStatus.textContent = 'Request received. Reference: ' + data.conversationId.slice(0, 8).toUpperCase() + '. It is now linked to your verified SwiftHaul account.';
    await loadAccountSupport(session);
  } catch (error) { requestStatus.textContent = error?.message || 'Unable to send your request. Please try again.'; }
  finally { button.disabled = false; }
});
function showSignedOut(message = '') {
  if (accountPollTimer) { window.clearInterval(accountPollTimer); accountPollTimer = null; }
  lastAccountSnapshot = ''; knownMessageIds = new Set(); activeAccountId = null;
  backgroundPushEnabled = false;
  if (backgroundPushButton) { backgroundPushButton.textContent = 'Enable background notifications'; backgroundPushButton.disabled = false; }
  if (pushRegistration) pushRegistration.pushManager.getSubscription().then(subscription => subscription?.unsubscribe()).catch(() => {});
  signedIn.hidden = true;
  signedOut.hidden = false;
  status.textContent = message;
}
function showSignedIn(user) {
  signedOut.hidden = true;
  signedIn.hidden = false;
  signedIn.querySelector('[data-support-user]').textContent = user.name || user.email || 'SwiftHaul account';
  signedIn.querySelector('[data-support-role]').textContent = user.role === 'customer' ? 'Customer account verified' : 'Driver account verified';
  signedIn.querySelector('[data-support-auth-status]').textContent = 'Your SwiftHaul identity is verified. You can view and reply to support conversations linked to this account.';
}
async function validateSession(session) {
  if (!session?.access_token) return showSignedOut();
  const { data, error } = await supabase.functions.invoke('account-me', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + session.access_token }
  });
  if (error) throw new Error(error.message || 'Could not verify your SwiftHaul account.');
  const user = data?.user;
  if (!user || !['customer','driver'].includes(user.role)) {
    await supabase.auth.signOut();
    throw new Error('This Support Centre is for Customer and Driver accounts. Please use the appropriate SwiftHaul account.');
  }
  if (user.accountStatus && user.accountStatus !== 'active') {
    throw new Error('Your SwiftHaul account is not active. Please contact Support for assistance.');
  }
  activeAccountId = user.id;
  showSignedIn(user);
  lastAccountSnapshot = '';
  await loadAccountSupport(session);
  startAccountPolling(session);
  prepareBackgroundPush(session);
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = 'Verifying your sign-in…';
  try {
    const email = form.elements.email.value.trim().toLowerCase();
    const password = form.elements.password.value;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    form.elements.password.value = '';
    await validateSession(data.session);
  } catch (error) {
    showSignedOut(error?.message || 'Unable to sign in. Please try again.');
  } finally {
    submit.disabled = false;
  }
});
panel.querySelector('[data-support-signout]').addEventListener('click', async () => {
  const current = await supabase.auth.getSession();
  if (current.data?.session && backgroundPushEnabled) await disableBackgroundPush(current.data.session);
  const { error } = await supabase.auth.signOut();
  if (error) { status.textContent = 'Unable to sign out. Please try again.'; return; }
  showSignedOut('You have signed out of your SwiftHaul account on this browser.');
});
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') showSignedOut('Your SwiftHaul session has ended.');
  if (event === 'TOKEN_REFRESHED' && session) validateSession(session).catch(error => showSignedOut(error.message));
});
(async () => {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session) await validateSession(data.session);
    else showSignedOut();
  } catch (error) { showSignedOut(error?.message || 'Sign-in is currently unavailable.'); }
})();
