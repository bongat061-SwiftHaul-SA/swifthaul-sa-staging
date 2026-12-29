import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.105.0';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../source/public/supabase-config.js';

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
  signedIn.querySelector('[data-support-auth-status]').textContent = 'Your SwiftHaul identity is verified. Personal activity and support records will appear here once their secure account-linked service is enabled.';
}
async function validateSession(session) {
  if (!session?.access_token) return showSignedOut();
  const { data, error } = await supabase.functions.invoke('account-me', {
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
