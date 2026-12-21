import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.105.0';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

let lastAuthDiagnostics = null;
let customerAuthStage = 'idle';
let customerFetchFailure = null;
const originalFetch = window.fetch.bind(window);
async function customerDiagnosticFetch(input, init = {}) {
  const requestUrl = typeof input === 'string' ? input : (input?.url || '');
  let loginPayload = null;
  if (/\/auth\/v1\/token(?:\?|$)/.test(requestUrl)) {
    try {
      let body = init?.body;
      if (typeof body !== 'string' && typeof Request !== 'undefined' && input instanceof Request) {
        body = await input.clone().text();
      }
      const parsed = typeof body === 'string' ? JSON.parse(body) : null;
      if (parsed?.grant_type === 'password') {
        const email = typeof parsed.email === 'string' ? parsed.email : '';
        const password = typeof parsed.password === 'string' ? parsed.password : '';
        loginPayload = {
          emailChars: email.length,
          emailHasOuterWhitespace: email !== email.trim(),
          emailIsLowercase: email === email.toLowerCase(),
          passwordChars: password.length,
          passwordHasOuterWhitespace: password !== password.trim()
        };
      }
    } catch {
      // Never log or expose request bodies. Continue with the original request.
    }
  }
  try {
    const response = await originalFetch(input, init);
    if (/\/auth\/v1\/token(?:\?|$)/.test(requestUrl)) {
      lastAuthDiagnostics = {
        ...(loginPayload || { emailChars: 'not-captured', emailHasOuterWhitespace: 'not-captured', emailIsLowercase: 'not-captured', passwordChars: 'not-captured', passwordHasOuterWhitespace: 'not-captured' }),
        httpStatus: response.status,
        requestId: response.headers.get('sb-request-id') || response.headers.get('x-request-id') || 'not-provided'
      };
    }
    return response;
  } catch (error) {
    customerFetchFailure = {
      host: (() => { try { return new URL(requestUrl, location.href).host; } catch { return 'unknown'; } })(),
      errorName: error?.name || 'FetchError',
      stage: customerAuthStage
    };
    throw error;
  }
}
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: customerDiagnosticFetch },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
window.swiftHaulSupabase = supabase;
const authScreen = document.getElementById('auth-screen');
const restoreScreen = document.getElementById('session-restore');
const workspace = document.getElementById('workspace');
const form = document.getElementById('auth-form');
const status = document.getElementById('auth-status');
const submit = form.querySelector('[type=submit]');

const TURNSTILE_SITE_KEY = '0x4AAAAAAGmtxaHDEWKXpf9p';
const turnstileContainer = document.createElement('div');
turnstileContainer.id = 'signup-turnstile-verification';
turnstileContainer.hidden = true;
turnstileContainer.style.margin = '12px 0';
turnstileContainer.setAttribute('aria-label', 'Human verification');
const termsAnchor = document.getElementById('terms-acceptance');
if (termsAnchor?.parentNode === form) form.insertBefore(turnstileContainer, termsAnchor);
else form.insertBefore(turnstileContainer, submit);
let turnstileWidgetId = null;
let turnstileToken = '';
let turnstileLoadPromise = null;
function loadTurnstile() {
  if (window.turnstile?.render) return Promise.resolve();
  if (turnstileLoadPromise) return turnstileLoadPromise;
  turnstileLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Cloudflare verification could not be loaded.'));
    document.head.append(script);
  });
  return turnstileLoadPromise;
}
function showSignupTurnstile() {
  turnstileContainer.hidden = false;
  loadTurnstile().then(() => {
    if (turnstileWidgetId === null) {
      turnstileWidgetId = window.turnstile.render(turnstileContainer, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'auto',
        size: 'normal',
        appearance: 'always',
        callback: token => { turnstileToken = token; },
        'expired-callback': () => { turnstileToken = ''; },
        'error-callback': () => { turnstileToken = ''; }
      });
    } else {
      window.turnstile.reset(turnstileWidgetId);
    }
  }).catch(error => {
    console.warn('Turnstile could not be initialized:', error);
    status.textContent = 'Human verification could not be loaded. Check your connection and try again.';
  });
}
function resetSignupTurnstile() {
  turnstileToken = '';
  if (turnstileWidgetId !== null && window.turnstile?.reset) {
    try { window.turnstile.reset(turnstileWidgetId); } catch (error) { console.warn('Turnstile reset pending:', error); }
  }
}

function customerReturnUrl() {
  // Always return confirmed Customer accounts to the current dashboard entry point,
  // never to a legacy index page or a page query captured during signup.
  const url = new URL('./', window.location.href);
  url.search = '';
  url.hash = '';
  return url.toString();
}
function showSignIn(message = '') {
  if (restoreScreen) restoreScreen.hidden = true;
  authScreen.hidden = false;
  workspace.hidden = true;
  document.body.dataset.authState = 'anonymous';
  if (message) status.textContent = message;
}
function showSessionRestore(message = 'Restoring your secure session…', allowRecoveryActions = false) {
  authScreen.hidden = true;
  workspace.hidden = true;
  if (restoreScreen) {
    restoreScreen.hidden = false;
    const note = restoreScreen.querySelector('[data-session-message]');
    if (note) note.textContent = message;
    const retry = restoreScreen.querySelector('[data-session-retry]');
    if (retry) retry.hidden = !allowRecoveryActions;
    const signIn = restoreScreen.querySelector('[data-session-signin]');
    if (signIn) signIn.hidden = !allowRecoveryActions;
  }
  document.body.dataset.authState = 'checking';
}
restoreScreen?.querySelector('[data-session-retry]')?.addEventListener('click', () => init());
restoreScreen?.querySelector('[data-session-signin]')?.addEventListener('click', () => showSignIn());

let mode = 'login', currentUser = null;
const CUSTOMER_DEVICE_EMAIL_KEY = 'swifthaul.customer.pin-account';
function rememberCustomerEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return;
  try { localStorage.setItem(CUSTOMER_DEVICE_EMAIL_KEY, email.trim().toLowerCase()); }
  catch (error) { console.warn('This device could not remember the Customer PIN account:', error); }
}
function rememberedCustomerEmail() {
  try { return localStorage.getItem(CUSTOMER_DEVICE_EMAIL_KEY) || ''; }
  catch { return ''; }
}
const pinLabel = document.createElement('label');
pinLabel.textContent = '6-digit PIN';
pinLabel.hidden = true;
const pinInput = document.createElement('input');
pinInput.name = 'loginPin';
pinInput.type = 'password';
pinInput.inputMode = 'numeric';
pinInput.pattern = '[0-9]{6}';
pinInput.maxLength = 6;
pinInput.autocomplete = 'one-time-code';
pinInput.placeholder = 'Enter your 6-digit PIN';
pinLabel.append(pinInput);
form.insertBefore(pinLabel, document.getElementById('terms-acceptance'));
const pinLoginButton = document.createElement('button');
pinLoginButton.type = 'button';
pinLoginButton.textContent = 'Use 6-digit PIN';
form.after(pinLoginButton);
pinLoginButton.addEventListener('click', () => setMode(mode === 'pin' ? 'login' : 'pin'));
let pinPanel = null;
const titles = { login:'Welcome back.', pin:'Sign in with your six-digit PIN.', signup:'Make room for your next delivery.', recovery:'Forgot your password?', reset:'Choose a new password.' };
function setMode(next) {
  mode = next;
  const signup = mode === 'signup', recovery = mode === 'recovery', reset = mode === 'reset', pinLogin = mode === 'pin';
  const field = name => form.elements.namedItem(name);
  const referral = document.getElementById('referral-signup-field');
  const referralCode = field('referralCode');
  if (referral) {
    referral.hidden = !signup;
    if (signup && referralCode && !referralCode.value)
      referralCode.value = new URLSearchParams(location.search).get('ref') || '';
  }
  const terms = document.getElementById('terms-acceptance');
  const acceptTerms = field('acceptTerms');
  const privacy = document.getElementById('privacy-acceptance');
  const acceptPrivacy = field('acceptPrivacy');
  if (terms) terms.hidden = !signup;
  if (acceptTerms) { acceptTerms.required = signup; acceptTerms.disabled = signup; acceptTerms.checked = false; delete acceptTerms.dataset.eulaAcceptedAt; }
  if (privacy) privacy.hidden = !signup;
  if (acceptPrivacy) { acceptPrivacy.required = signup; acceptPrivacy.disabled = signup; acceptPrivacy.checked = false; delete acceptPrivacy.dataset.privacyAcceptedAt; }
  document.getElementById('auth-title').textContent = titles[mode];
  const name = field('name');
  if (name) { name.closest('label').hidden = !signup; name.required = signup; }
  for (const key of ['city','province']) {
    const control = field(key);
    if (control) { control.closest('label').hidden = !signup; control.required = signup; }
  }
  const email = field('email'), password = field('password');
  if (email) { email.closest('label').hidden = reset || pinLogin; email.required = !reset && !pinLogin; }
  if (password) {
    password.closest('label').hidden = recovery || pinLogin;
    password.required = !recovery && !pinLogin;
    password.minLength = mode === 'login' ? 1 : 10;
    password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  }
  pinLabel.hidden = !pinLogin;
  pinInput.required = pinLogin;
  pinLoginButton.hidden = !['login','pin'].includes(mode);
  pinLoginButton.textContent = pinLogin ? 'Use password instead' : 'Use 6-digit PIN';
  submit.textContent = ({login:'Sign in',pin:'Sign in with PIN',signup:'Create account',recovery:'Send reset link',reset:'Save password'})[mode];
  status.textContent = '';
  if (signup) showSignupTurnstile();
  else { turnstileContainer.hidden = true; resetSignupTurnstile(); }
}

async function refreshPinPanel(session) {
  if (!session?.access_token) return;
  const { data, error } = await supabase.functions.invoke('account-pin', {
    body: { action: 'status', app_type: 'customer' },
    headers: { Authorization: 'Bearer ' + session.access_token }
  });
  if (error) { console.warn('Customer PIN status unavailable:', error.message); return; }
  if (!pinPanel) {
    pinPanel = document.createElement('section');
    pinPanel.id = 'account-pin-security';
    pinPanel.className = 'panel';
    pinPanel.innerHTML = '<h2>Quick sign-in</h2><p data-pin-state>Check your PIN status.</p><button type="button" data-pin-edit>Set up 6-digit PIN</button><form data-pin-form hidden><label>Create 6-digit PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required></label><label>Confirm 6-digit PIN<input name="confirm_pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required></label><label>Confirm account password<input name="password" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">Save PIN</button><p data-pin-message role="status"></p></form>';
    const accountSettings = workspace.querySelector('#settings');
    if (accountSettings) accountSettings.append(pinPanel);
    else { const nav = workspace.querySelector('.section-links'); if (nav) nav.after(pinPanel); else workspace.querySelector('main.page')?.prepend(pinPanel); }
    const edit = pinPanel.querySelector('[data-pin-edit]');
    const setup = pinPanel.querySelector('[data-pin-form]');
    edit.addEventListener('click', () => { setup.hidden = !setup.hidden; });
    setup.addEventListener('submit', async event => {
      event.preventDefault();
      const pin = setup.elements.pin.value;
      if (!/^[0-9]{6}$/.test(pin) || pin !== setup.elements.confirm_pin.value) {
        pinPanel.querySelector('[data-pin-message]').textContent = 'Enter the same six-digit PIN in both fields.';
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) { pinPanel.querySelector('[data-pin-message]').textContent = 'Please sign in again to update your PIN.'; return; }
      const { data: saved, error: saveError } = await supabase.functions.invoke('account-pin', {
        body: { action: 'set', app_type: 'customer', pin, password: setup.elements.password.value },
        headers: { Authorization: 'Bearer ' + sessionData.session.access_token }
      });
      if (saveError) { pinPanel.querySelector('[data-pin-message]').textContent = saved?.error || saveError.message; return; }
      setup.reset();
      setup.hidden = true;
      await refreshPinPanel(sessionData.session);
    });
  }
  pinPanel.querySelector('[data-pin-state]').textContent = data?.has_pin
    ? 'A quick sign-in PIN is enabled for this Customer account. You can change it here.'
    : 'Create your own six-digit PIN to sign in faster next time. Password sign-in remains available.';
  pinPanel.querySelector('[data-pin-edit]').textContent = data?.has_pin ? 'Change PIN' : 'Create 6-digit PIN';
}

async function sendSignInNotification(session) {
  if (!session?.access_token) return;
  try {
    const { data, error } = await supabase.functions.invoke('account-signin-notify', {
      body: {}, headers: { Authorization: 'Bearer ' + session.access_token }
    });
    if (error) console.warn('Sign-in security email could not be sent:', error.message);
    else if (data?.email_sent !== true) console.warn('Sign-in security email pending:', data?.reason || 'email provider unavailable');
  } catch (error) { console.warn('Sign-in security email pending:', error?.message || error); }
}

async function validateAccount(session) {
  customerAuthStage = 'account-validation';
  // account-me is a GET-only Edge Function; functions.invoke() sends POST by default.
  const response = await fetch(`${SUPABASE_URL}/functions/v1/account-me`, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: 'Bearer ' + session.access_token
    },
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Account validation failed (${response.status}).`);
  const user = data?.user;
  if (!user || user.role !== 'customer') throw new Error('This account is not registered as a customer.');
  if (user.accountStatus !== 'active') throw new Error('Your customer account is not active. Contact SwiftHaul support.');
  currentUser = user;
  // Remember the verified account on this device so PIN sign-in needs no email field.
  rememberCustomerEmail(session?.user?.email || user.email);
  document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = user.name || user.email || 'Your account'; });
  document.body.dataset.guestPreview = 'false';
  document.getElementById('guest-banner').hidden = true;
  document.getElementById('sign-out').hidden = false;
  document.querySelectorAll('[data-account-label]').forEach(el => { el.textContent = 'Signed in as'; });
  if (restoreScreen) restoreScreen.hidden = true;
  document.body.dataset.authState = 'authenticated';
  authScreen.hidden = true; workspace.hidden = false;
  document.dispatchEvent(new CustomEvent('account-ready', { detail: user }));
  // Welcome/admin email delivery is best-effort background work. It must never
  // hold the authenticated Customer workspace behind an external mail provider.
  if (session?.access_token) {
    void supabase.functions.invoke('customer-welcome-notify', {
      body: {}, headers: { Authorization: 'Bearer ' + session.access_token }
    }).then(({ data: welcomeResult, error: welcomeError }) => {
      if (welcomeError) console.warn('Customer welcome email pending:', welcomeError.message);
      else if (welcomeResult?.success !== true) console.warn('Customer welcome email was not delivered yet.');
    }).catch(error => console.warn('Customer welcome email pending:', error?.message || error));
  }
  await refreshPinPanel(session);
}
async function openWorkspace() {
  if (document.body.dataset.guestPreview === 'true') return;
  const { data: { session }, error } = await withTimeout(supabase.auth.getSession(), 12000, 'Session check timed out. Check your connection and retry.');
  if (error || !session) throw new Error('Please sign in to continue.');
  await validateAccount(session);
}

// Google and biometric/passkey sign-in are temporarily paused. Email/password sign-in remains available.

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (mode === 'signup' && !form.elements.acceptPrivacy.checked) {
    setStatus('Please acknowledge the POPIA Privacy Policy before creating your account.', true);
    return;
  }
  if (mode === 'signup' && !form.elements.acceptTerms.checked) {
    status.textContent = 'Read the full End User License Agreement and accept it to continue.';
    form.elements.acceptTerms.reportValidity(); return;
  }
  if (mode === 'signup' && !turnstileToken) {
    status.textContent = 'Please complete the human verification before creating your account.';
    return;
  }
  submit.disabled = true; status.textContent = 'Please wait…';
  try {
    const email = form.elements.email.value.trim().toLowerCase(), password = form.elements.password.value;
    if (mode === 'pin') {
      const pinAccountEmail = rememberedCustomerEmail();
      if (!pinAccountEmail) {
        setMode('login');
        status.textContent = 'For your first sign-in on this device, use your email and password. Then create your six-digit PIN.';
        return;
      }
      if (!/^[0-9]{6}$/.test(pinInput.value)) {
        status.textContent = 'Enter your six-digit PIN.';
        return;
      }
      const { data: pinData, error: pinError } = await supabase.functions.invoke('account-pin', {
        body: { action: 'login', app_type: 'customer', email: pinAccountEmail, pin: pinInput.value }
      });
      if (pinError) throw new Error(pinData?.error || pinError.message || 'PIN sign-in failed.');
      const { data: sessionData, error: sessionError } = await supabase.auth.setSession(pinData.session);
      if (sessionError) throw sessionError;
      pinInput.value = '';
      await validateAccount(sessionData.session);
      await sendSignInNotification(sessionData.session);
      return;
    }
    if (mode === 'recovery') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: customerReturnUrl() });
      if (error) throw error;
      status.textContent = 'If an account exists, a reset link is on its way. Check your inbox.'; return;
    }
    if (mode === 'reset') {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      form.elements.password.value = ''; setMode('login'); status.textContent = 'Password updated. You can now sign in.'; return;
    }
    if (mode === 'signup') {
      const consentAcceptedAt = form.elements.acceptTerms.dataset.eulaAcceptedAt || new Date().toISOString();
      const signupCaptchaToken = turnstileToken;
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { emailRedirectTo: customerReturnUrl(), data: {
          app_type: 'customer', full_name: form.elements.name.value.trim(),
          city: form.elements.city.value.trim(), province: form.elements.province.value,
          referral_code: form.elements.referralCode?.value.trim().toUpperCase() || '',
          terms_accepted: true, terms_version: '2026-12-13-customer-eula-v1', terms_accepted_at: form.elements.acceptTerms.dataset.eulaAcceptedAt || consentAcceptedAt,
          eula_accepted: true, eula_version: '2026-12-13-customer-eula-v1', eula_accepted_at: form.elements.acceptTerms.dataset.eulaAcceptedAt || consentAcceptedAt,
          privacy_policy_accepted: true, privacy_policy_version: '1.0-2026-12-10', privacy_policy_accepted_at: form.elements.acceptPrivacy.dataset.privacyAcceptedAt || consentAcceptedAt,
          turnstile_token: signupCaptchaToken
        }}
      });
      resetSignupTurnstile();
      if (error) throw error;
      form.elements.password.value = '';
      if (!data.session) {
        if (data.user?.id) {
          const { error: signupNoticeError } = await supabase.functions.invoke('customer-welcome-notify', {
            body: { user_id: data.user.id }
          });
          if (signupNoticeError) console.warn('Customer signup notifications are pending:', signupNoticeError.message);
        }
        setMode('login');
        status.textContent = 'Customer account created. Check your email to confirm it, then sign in.';
        return;
      }
      await validateAccount(data.session); return;
    }
    customerAuthStage = 'password-sign-in'; customerFetchFailure = null; lastAuthDiagnostics = null;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    customerAuthStage = 'account-validation';
    form.elements.password.value = ''; await validateAccount(data.session); await sendSignInNotification(data.session);
  } catch (error) {
    const invalidCredentials = error?.code === 'invalid_credentials' || /invalid login credentials/i.test(error?.message || '');
    if (invalidCredentials) {
      const projectHost = new URL(SUPABASE_URL).host;
      const runtimeOrigin = window.location.origin;
      // Prefer AuthApiError status/code when fetch-level request inspection is unavailable.
      const requestDiagnostic = lastAuthDiagnostics ? `auth-http=${lastAuthDiagnostics.httpStatus}; email-chars=${lastAuthDiagnostics.emailChars}; email-outer-space=${lastAuthDiagnostics.emailHasOuterWhitespace}; email-lowercase=${lastAuthDiagnostics.emailIsLowercase}; password-chars=${lastAuthDiagnostics.passwordChars}; password-outer-space=${lastAuthDiagnostics.passwordHasOuterWhitespace}; request-id=${lastAuthDiagnostics.requestId}` : `auth-request=not-captured; auth-http=${error?.status ?? 'not-provided'}; auth-code=${error?.code ?? 'not-provided'}; auth-name=${error?.name ?? 'unknown'}; stage=${customerAuthStage}`;
      status.textContent = `Invalid login credentials · Customer APK diagnostic: backend=${projectHost}; origin=${runtimeOrigin}; native=${Boolean(window.Capacitor?.isNativePlatform?.())}; ${requestDiagnostic}`;
    } else if (error?.message === 'Failed to fetch' || error?.name === 'TypeError' || customerFetchFailure) {
      const failure = customerFetchFailure;
      status.textContent = `Network request failed · Customer APK diagnostic: stage=${failure?.stage || customerAuthStage}; host=${failure?.host || new URL(SUPABASE_URL).host}; origin=${location.origin}; native=${Boolean(window.Capacitor?.isNativePlatform?.())}; online=${navigator.onLine}; fetch-error=${failure?.errorName || error?.name || 'NetworkError'}; auth-http=${lastAuthDiagnostics?.httpStatus ?? 'no-response'}`;
    } else status.textContent = error?.message || 'Unable to connect. Please try again.';
  } finally {
    submit.disabled = false;
  }
});
document.querySelectorAll('[data-auth-mode]').forEach(el => el.addEventListener('click', () => setMode(el.dataset.authMode)));
document.getElementById('sign-out').addEventListener('click', async () => {
  try { await window.swiftHaulPrepareAccountSignOut?.(); }
  catch { status.textContent = 'Unable to safely sign out while device notifications are being unregistered. Please retry when connected.'; return; }
  const { error } = await supabase.auth.signOut();
  if (error) { status.textContent = 'Unable to finish signing out. Please retry.'; return; }
  currentUser = null; location.replace(location.pathname);
});
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') { setMode('reset'); if (restoreScreen) restoreScreen.hidden = true; document.body.dataset.authState = 'anonymous'; authScreen.hidden = false; workspace.hidden = true; return; }
  if (event === 'SIGNED_OUT') {
    currentUser = null;
    if (document.body.dataset.guestPreview !== 'true') {
      workspace.hidden = true; if (restoreScreen) restoreScreen.hidden = true; document.body.dataset.authState = 'anonymous'; authScreen.hidden = false; document.dispatchEvent(new Event('account-cleared'));
    }
  }
  if (event === 'TOKEN_REFRESHED' && session && currentUser)
    validateAccount(session).catch(error => console.warn('Customer session refresh validation will retry on the next page load:', error));
});
let restoreTimer = null;
function withTimeout(promise, milliseconds, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
  ]).finally(() => clearTimeout(timer));
}
function hasPasswordRecoveryCallback() {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(location.search);
  return hash.get('type') === 'recovery' || query.get('type') === 'recovery';
}

function showPasswordRecovery() {
  setMode('reset');
  if (restoreScreen) restoreScreen.hidden = true;
  authScreen.hidden = false;
  workspace.hidden = true;
  document.body.dataset.authState = 'anonymous';
}

function readOAuthCallbackError() {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const code = query.get('error_code') || hash.get('error_code') || query.get('error') || hash.get('error');
  const description = query.get('error_description') || hash.get('error_description');
  if (code || description) return 'Google sign-in was not completed: ' + (description || code);
  if (query.has('code')) return 'Google returned to SwiftHaul, but the sign-in session was not established. Please retry; if it repeats, contact support.';
  return '';
}

async function init() {
  // Capture before getSession(): Supabase may consume the recovery URL fragment.
  const passwordRecoveryCallback = hasPasswordRecoveryCallback();
  const oauthCallbackError = readOAuthCallbackError();
  if (restoreTimer) clearTimeout(restoreTimer);
  // Keep the sign-in form hidden while checking the saved session.
  // Showing it first caused a brief sign-in flash before authenticated pages appeared.
  showSessionRestore('Restoring your secure session…');
  try {
    setMode('login');
    submit.disabled = true;
    if (oauthCallbackError) { showSignIn(oauthCallbackError); return; }
    const result = await withTimeout(
      supabase.auth.getSession(),
      12000,
      'Session check timed out. Check your connection and retry.'
    );
    if (result?.error) throw result.error;
    if (passwordRecoveryCallback) { showPasswordRecovery(); return; }
    const session = result?.data?.session || null;
    if (session) await validateAccount(session);
    else showSignIn();
  } catch (error) {
    console.error('Customer session initialization failed:', error);
    // Keep the saved session and offer retry when account validation is temporarily
    // unavailable (for example, Android resumes while the network is reconnecting).
    // Only an explicit sign-in action should leave this recovery screen.
    showSessionRestore(error?.message || 'We could not verify your saved session. Check your connection and retry.', true);
  } finally {
    if (restoreTimer) clearTimeout(restoreTimer);
    restoreTimer = null;
    submit.disabled = false;
  }
}
init();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
