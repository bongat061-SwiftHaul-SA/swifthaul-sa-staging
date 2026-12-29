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

async function loadAccountSupport(session) {
  const status = signedIn.querySelector('[data-support-history-status]');
  const list = signedIn.querySelector('[data-support-history-list]');
  if (!status || !list) return;
  status.textContent = 'Loading your account-linked support history…';
  list.replaceChildren();
  try {
    const { data, error } = await supabase.functions.invoke('support-account-inbox', { headers: { Authorization: 'Bearer ' + session.access_token } });
    if (error) throw new Error(error.message || 'Support history is temporarily unavailable.');
    if (!data?.success) throw new Error(data?.message || 'Support history is temporarily unavailable.');
    if (!data.conversations?.length) { status.textContent = 'No support conversations are linked to this signed-in account yet. Guest support remains available below.'; return; }
    status.textContent = data.conversations.length + ' conversation(s) linked to this account.';
    const grouped = new Map();
    for (const message of data.messages || []) { if (!grouped.has(message.conversation_id)) grouped.set(message.conversation_id, []); grouped.get(message.conversation_id).push(message); }
    for (const conversation of data.conversations) {
      const card = document.createElement('article'); card.className = 'support-account-conversation';
      const heading = document.createElement('h5'); heading.textContent = 'Support request ' + conversation.id.slice(0, 8).toUpperCase();
      const meta = document.createElement('p'); meta.textContent = 'Status: ' + (conversation.status || 'open') + ' · Updated ' + (conversation.last_message_at ? new Date(conversation.last_message_at).toLocaleString('en-ZA') : '—');
      const thread = document.createElement('div'); thread.className = 'support-account-thread';
      for (const message of grouped.get(conversation.id) || []) { const item = document.createElement('p'); const who = message.sender_type === 'agent' ? 'SwiftHaul Support' : message.sender_type === 'customer' ? 'You' : 'SwiftHaul'; item.textContent = who + ': ' + message.body + (message.created_at ? ' · ' + new Date(message.created_at).toLocaleString('en-ZA') : ''); thread.append(item); }
      if (!thread.childElementCount) thread.textContent = 'No messages are available in this conversation yet.';
      const replyForm = document.createElement('form'); replyForm.className = 'support-account-reply';
      const replyLabel = document.createElement('label'); replyLabel.textContent = conversation.status === 'closed' ? 'This conversation is closed.' : 'Reply to SwiftHaul Support';
      const replyInput = document.createElement('textarea'); replyInput.name = 'message'; replyInput.rows = 3; replyInput.maxLength = 3900; replyInput.required = true; replyInput.placeholder = 'Add information or respond to your support agent…'; replyInput.disabled = conversation.status === 'closed';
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
  } catch (error) { status.textContent = error?.message || 'Support history is temporarily unavailable.'; }
}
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
  showSignedIn(user);
  await loadAccountSupport(session);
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
