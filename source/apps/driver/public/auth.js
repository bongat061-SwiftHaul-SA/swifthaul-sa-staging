import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.105.0';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

let authResponseDiagnostic = null;
const authOriginalFetch = window.fetch.bind(window);
async function authDiagnosticFetch(input, init) {
  const requestUrl = typeof input === 'string' ? input : (input?.url || '');
  try {
    const response = await authOriginalFetch(input, init);
    if (/\/auth\/v1\/token(?:\?|$)/.test(requestUrl)) {
      authResponseDiagnostic = {
        httpStatus: response.status,
        requestId: response.headers.get('sb-request-id') || response.headers.get('x-request-id') || 'not-provided'
      };
    }
    return response;
  } catch (error) {
    if (/\/auth\/v1\/token(?:\?|$)/.test(requestUrl)) {
      authResponseDiagnostic = { fetchError: error?.name || 'FetchError' };
    }
    throw error;
  }
}

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: authDiagnosticFetch },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
window.swiftHaulSupabase = supabase;

const app = document.body.dataset.app;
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

let mode = 'login';
let currentUser = null;
const supportsPin = app === 'driver';
const PIN_ACCOUNT_KEY = 'swifthaul.driver.pin-account';
function rememberPinAccount(email) {
  if (typeof email !== 'string' || !email.includes('@')) return;
  try { localStorage.setItem(PIN_ACCOUNT_KEY, email.trim().toLowerCase()); } catch (error) { console.warn('Could not remember Driver PIN account on this device:', error); }
}
function rememberedPinAccount() {
  try { return localStorage.getItem(PIN_ACCOUNT_KEY) || ''; } catch { return ''; }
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
pinLoginButton.hidden = !supportsPin;
form.after(pinLoginButton);
pinLoginButton.addEventListener('click', () => setMode(mode === 'pin' ? 'login' : 'pin'));
let pinPanel = null;



const titles = {
  login: 'Welcome back.',
  pin: 'Sign in with your six-digit PIN.',
  signup: 'Join the SwiftHaul driver network.',
  recovery: 'Forgot your password?',
  reset: 'Choose a new password.'
};

function setMode(next) {
  mode = next;
  const signup = mode === 'signup';
  const recovery = mode === 'recovery';
  const reset = mode === 'reset';
  const pinLogin = mode === 'pin';
  document.getElementById('auth-title').textContent = titles[mode];
  form.elements.name.closest('label').hidden = !signup;
  form.elements.name.required = signup;
  for (const field of ['city','province','phone','licenseNumber','licenseExpiry','vehicleType','vehicleRegistration']) {
    const control = form.elements[field];
    if (control) {
      control.closest('label').hidden = !signup;
      control.required = signup;
    }
  }
  form.elements.email.closest('label').hidden = reset || pinLogin;
  form.elements.email.required = !reset && !pinLogin;
  form.elements.password.closest('label').hidden = recovery || pinLogin;
  form.elements.password.required = !recovery && !pinLogin;
  pinLabel.hidden = !pinLogin;
  pinInput.required = pinLogin;
  pinLoginButton.hidden = !supportsPin || !['login','pin'].includes(mode);
  pinLoginButton.textContent = pinLogin ? 'Use password instead' : 'Use 6-digit PIN';
  form.elements.password.minLength = mode === 'login' ? 1 : 10;
  form.elements.password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  document.getElementById('terms-acceptance').hidden = !signup;
  form.elements.acceptTerms.required = signup;
  form.elements.acceptTerms.disabled = signup;
  form.elements.acceptTerms.checked = false;
  delete form.elements.acceptTerms.dataset.eulaAcceptedAt;
  const privacyAcceptance = document.getElementById('privacy-acceptance');
  privacyAcceptance.hidden = !signup;
  form.elements.acceptPrivacy.required = signup;
  form.elements.acceptPrivacy.disabled = signup;
  form.elements.acceptPrivacy.checked = false;
  delete form.elements.acceptPrivacy.dataset.privacyAcceptedAt;
  submit.textContent = ({login:'Sign in',pin:'Sign in with PIN',signup:'Create driver account',recovery:'Send reset link',reset:'Save new password'})[mode];
  status.textContent = '';
  if (signup) showSignupTurnstile();
  else { turnstileContainer.hidden = true; resetSignupTurnstile(); }
}


function showSignIn(message = '') {
  document.body.dataset.authState = 'anonymous';
  document.getElementById('brand-splash')?.setAttribute('hidden', '');
  if (restoreScreen) restoreScreen.hidden = true;
  workspace.hidden = true;
  authScreen.hidden = false;
  setMode('login');
  status.textContent = message;
}

function showSessionRestore(message = 'Restoring your secure session…', allowActions = false) {
  document.body.dataset.authState = 'restoring';
  document.getElementById('brand-splash')?.setAttribute('hidden', '');
  authScreen.hidden = true;
  workspace.hidden = true;
  if (restoreScreen) {
    restoreScreen.hidden = false;
    const messageNode = restoreScreen.querySelector('[data-session-message]');
    const retry = restoreScreen.querySelector('[data-session-retry]');
    const signin = restoreScreen.querySelector('[data-session-signin]');
    if (messageNode) messageNode.textContent = message;
    if (retry) retry.hidden = !allowActions;
    if (signin) signin.hidden = !allowActions;
  }
}

document.querySelector('[data-session-retry]')?.addEventListener('click', () => init());
document.querySelector('[data-session-signin]')?.addEventListener('click', () => showSignIn());

function showWorkspace(user) {
  currentUser = user;
  document.querySelectorAll('[data-user-name]').forEach(el => { el.textContent = user.name || user.email || 'Your account'; });
  document.body.dataset.guestPreview = 'false';
  const banner = document.getElementById('guest-banner');
  if (banner) banner.hidden = true;
  document.getElementById('sign-out').hidden = false;
  document.querySelectorAll('[data-account-label]').forEach(el => { el.textContent = 'Signed in as'; });
  if (app === 'driver') {
    const accountPanel = document.getElementById('account-details');
    let accountId = document.getElementById('driver-account-id');
    if (!accountId) { accountId = document.createElement('p'); accountId.id = 'driver-account-id'; accountPanel.append(accountId); }
    accountId.textContent = 'Driver account ID: ' + user.id;
    let verification = document.getElementById('driver-verification-status');
    if (!verification) { verification = document.createElement('p'); verification.id = 'driver-verification-status'; accountPanel.append(verification); }
    verification.textContent = 'Verification status: ' + (user.driverProfile?.verification_status || 'pending');
  }
  if (app === 'driver') {
    let approval = document.getElementById('driver-approval-banner');
    if (!approval) {
      approval = document.createElement('section');
      approval.id = 'driver-approval-banner';
      approval.className = 'driver-approval-banner';
      approval.setAttribute('role','status');
      const page = workspace.querySelector('main.page');
      if (page) {
        // .section-links is nested inside .workspace-navigation, so it cannot
        // be used as a direct-child insertBefore anchor on main.page.
        const anchor = page.querySelector('.workspace-navigation');
        if (anchor?.parentNode === page) page.insertBefore(approval, anchor);
        else page.prepend(approval);
      }
    }
    const verification = user.driverProfile?.verification_status || 'pending';
    approval.hidden = verification === 'approved';
    approval.textContent = verification === 'approved'
      ? '' : 'APPLICATION PENDING APPROVAL — You can sign in and upload your documents, but delivery offers and going online remain locked until SwiftHaul verifies your application.';
    const online = document.getElementById('driver-online-toggle');
    if (online && verification !== 'approved') { online.checked = false; online.disabled = true; }
  }
  if (restoreScreen) restoreScreen.hidden = true;
  document.body.dataset.authState = 'authenticated';
  document.getElementById('brand-splash')?.setAttribute('hidden', '');
  authScreen.hidden = true;
  workspace.hidden = false;
  window.swiftHaulCurrentUser = user;
  document.dispatchEvent(new CustomEvent('account-ready', { detail: user }));
}


async function refreshPinPanel(session) {
  if (!supportsPin || !session?.access_token) return;
  const { data, error } = await supabase.functions.invoke('account-pin', {
    body: { action: 'status', app_type: 'driver' },
    headers: { Authorization: 'Bearer ' + session.access_token }
  });
  if (error) { console.warn('Driver PIN status unavailable:', error.message); return; }
  if (!pinPanel) {
    pinPanel = document.createElement('section');
    pinPanel.id = 'account-pin-security';
    pinPanel.className = 'panel';
    pinPanel.innerHTML = '<h2>Quick sign-in</h2><p data-pin-state>Check your PIN status.</p><button type="button" data-pin-edit>Set up 6-digit PIN</button><form data-pin-form hidden><label>Create 6-digit PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required></label><label>Confirm 6-digit PIN<input name="confirm_pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required></label><label>Confirm account password<input name="password" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">Save PIN</button><p data-pin-message role="status"></p></form>';
    const accountSettings = workspace.querySelector('#driver-account-settings');
    if (accountSettings) accountSettings.append(pinPanel);
    else { const account = workspace.querySelector('#account-details'); if (account) account.append(pinPanel); else workspace.querySelector('main.page')?.prepend(pinPanel); }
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
        body: { action: 'set', app_type: 'driver', pin, password: setup.elements.password.value },
        headers: { Authorization: 'Bearer ' + sessionData.session.access_token }
      });
      if (saveError) { pinPanel.querySelector('[data-pin-message]').textContent = saved?.error || saveError.message; return; }
      setup.reset();
      setup.hidden = true;
      await refreshPinPanel(sessionData.session);
    });
  }
  pinPanel.querySelector('[data-pin-state]').textContent = data?.has_pin
    ? 'A quick sign-in PIN is enabled for this Driver account. You can change it here.'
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

function withTimeout(promise, milliseconds, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
  ]).finally(() => clearTimeout(timer));
}

async function validateAccount(session) {
  const params = new URLSearchParams(window.location.search);
  const intentId = params.get('driver_signup_intent') || sessionStorage.getItem('swifthaul.driver.signup.intent');
  if (intentId && session?.access_token) {
    const { data: claim, error: claimError } = await withTimeout(
      supabase.functions.invoke('driver-signup-claim', {
        body: { intent_id: intentId }, headers: { Authorization: 'Bearer ' + session.access_token }
      }),
      12000,
      'Driver registration is taking too long. Your saved session has been kept; please retry.'
    );
    if (claimError || claim?.success !== true) throw new Error(claim?.error || claimError?.message || 'Driver account setup could not be completed. Please restart Driver registration.');
    sessionStorage.removeItem('swifthaul.driver.signup.intent');
    params.delete('driver_signup_intent');
    const cleanUrl = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
    window.history.replaceState({}, '', cleanUrl);
  }
  const { data, error } = await withTimeout(
    supabase.functions.invoke('account-me', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + session.access_token }
    }),
    12000,
    'Account verification is taking too long. Your saved session has been kept; please retry.'
  );
  if (error) throw new Error(error.message || 'Unable to validate your account.');
  const user = data?.user;
  if (!user) throw new Error('Your account profile could not be loaded.');
  user.driverProfile = data.driverProfile || null;
  if (app === 'driver' && user.role !== 'driver') {
    throw new Error('This account is not registered as a driver. Create a driver account or contact dispatch.');
  }
  if (app === 'company' && !['admin','dispatcher'].includes(user.role)) {
    throw new Error('Company access is invitation-only. Please contact your administrator.');
  }
  if (user.accountStatus !== 'active') throw new Error('Your account is not active. Please contact SwiftHaul support.');
  if (app === 'driver') rememberPinAccount(session?.user?.email || user.email);
  showWorkspace(user);
  // Onboarding notifications are best-effort and must not delay session restoration.
  if (app === 'driver' && session?.access_token) {
    void supabase.functions.invoke('driver-application-notify', {
      body: {},
      headers: { Authorization: 'Bearer ' + session.access_token }
    }).then(({ data: notificationResult, error: notificationError }) => {
      if (notificationError) console.warn('Driver onboarding notifications pending:', notificationError.message);
      else if (notificationResult?.success !== true) console.warn('Driver onboarding notifications were not completed.');
    }).catch(error => console.warn('Driver onboarding notifications pending:', error?.message || error));
  }
  if (app === 'driver' && !user.driverProfile) {
    const accountRoute = new URL(window.location.href);
    accountRoute.searchParams.set('page', 'account');
    window.history.replaceState({}, '', accountRoute.pathname + accountRoute.search + accountRoute.hash);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  // PIN status is secondary account UI; load it without blocking restoration.
  void refreshPinPanel(session).catch(error => console.warn('Driver PIN status will be retried later:', error));
}

async function openWorkspace() {
  if (document.body.dataset.guestPreview === 'true') return;
  const { data: { session }, error } = await withTimeout(
    supabase.auth.getSession(), 12000,
    'Session check timed out. Your saved session has been kept; please retry.'
  );
  if (error || !session) throw new Error('Please sign in to continue.');
  await validateAccount(session);
}


// Google and biometric/passkey sign-in are temporarily paused. Email/password sign-in remains available.

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (mode === 'signup' && !form.elements.acceptTerms.checked) {
    status.textContent = 'Read the full End User License Agreement and accept it to continue.';
    form.elements.acceptTerms.reportValidity();
    return;
  }
  if (mode === 'signup' && !form.elements.acceptPrivacy.checked) {
    status.textContent = 'Please acknowledge the POPIA Privacy Policy to continue.';
    form.elements.acceptPrivacy.reportValidity();
    return;
  }
  if (mode === 'signup' && !turnstileToken) {
    status.textContent = 'Please complete the human verification before creating your account.';
    return;
  }
  submit.disabled = true;
  status.textContent = 'Please wait…';
  let email = '';
  let password = '';
  let authStage = 'form-submit';
  authResponseDiagnostic = null;
  try {
    email = form.elements.email.value.trim().toLowerCase();
    password = form.elements.password.value;
    if (mode === 'pin') {
      const pinAccountEmail = rememberedPinAccount();
      if (!pinAccountEmail) {
        setMode('login');
        status.textContent = 'For the first sign-in on this device, use your email and password. Your verified account will then be remembered for PIN-only sign-in.';
        return;
      }
      if (!/^[0-9]{6}$/.test(pinInput.value)) throw new Error('Enter your six-digit PIN.');
      const { data: pinData, error: pinError } = await supabase.functions.invoke('account-pin', {
        body: { action: 'login', app_type: 'driver', email: pinAccountEmail, pin: pinInput.value }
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
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.href.split('#')[0]
      });
      if (error) throw error;
      status.textContent = 'If an account exists, a password reset link is on its way. Check your inbox.';
      return;
    }
    if (mode === 'reset') {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      form.elements.password.value = '';
      status.textContent = 'Password updated. You can now sign in.';
      setMode('login');
      return;
    }
    if (mode === 'signup') {
      if (app !== 'driver') throw new Error('Company accounts are created by an administrator.');
      const expiry = new Date(form.elements.licenseExpiry.value + 'T00:00:00');
      if (!Number.isFinite(expiry.getTime()) || expiry <= new Date(new Date().toDateString()))
        throw new Error('Enter a valid licence expiry date in the future.');
      const { data: intentData, error: intentError } = await supabase.functions.invoke('driver-signup-intent', { body: {} });
      if (intentError || !intentData?.intent_id) throw new Error(intentData?.error || intentError?.message || 'Secure Driver registration could not start.');
      const signupRedirect = new URL(window.location.href.split('#')[0]);
      signupRedirect.searchParams.set('driver_signup_intent', intentData.intent_id);
      sessionStorage.setItem('swifthaul.driver.signup.intent', intentData.intent_id);
      const consentAcceptedAt = form.elements.acceptTerms.dataset.eulaAcceptedAt || new Date().toISOString();
      const signupCaptchaToken = turnstileToken;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: signupRedirect.toString(),
          data: {
            app_type: 'driver',
            full_name: form.elements.name.value.trim(),
            city: form.elements.city.value.trim(),
            province: form.elements.province.value,
            phone: form.elements.phone.value.trim(),
            license_number: form.elements.licenseNumber.value.trim(),
            license_expiry: form.elements.licenseExpiry.value,
            vehicle_type: form.elements.vehicleType.value,
            vehicle_registration: form.elements.vehicleRegistration.value.trim().toUpperCase(),
            terms_accepted: true,
            terms_version: '2026-12-13-driver-eula-v1',
            terms_accepted_at: form.elements.acceptTerms.dataset.eulaAcceptedAt || consentAcceptedAt,
            eula_accepted: true,
            eula_version: '2026-12-13-driver-eula-v1',
            eula_accepted_at: form.elements.acceptTerms.dataset.eulaAcceptedAt || consentAcceptedAt,
            privacy_policy_accepted: true,
            privacy_policy_version: '1.0-2026-12-10',
            privacy_policy_accepted_at: form.elements.acceptPrivacy.dataset.privacyAcceptedAt || consentAcceptedAt,
            turnstile_token: signupCaptchaToken,
          }
        }
      });
      resetSignupTurnstile();
      if (error) throw error;
      form.elements.password.value = '';
      if (data.user?.id) {
        // Notify Company Admin as soon as the driver registration is created.
        // The function validates this as a recent driver registration and is idempotent.
        const { error: signupNoticeError } = await supabase.functions.invoke('driver-application-notify', {
          body: { user_id: data.user.id }
        });
        if (signupNoticeError) console.warn('New driver application alert is pending:', signupNoticeError.message);
      }
      if (!data.session) {
        status.textContent = 'Driver account created. Check your email to confirm it, then sign in.';
        setMode('login');
        return;
      }
      await validateAccount(data.session);
      return;
    }
    authStage = 'password-sign-in';
    const { data, error } = await withTimeout(
      supabase.auth.signInWithPassword({ email, password }),
      15000,
      'Password sign-in request timed out after 15 seconds. The app did not receive a response from authentication; please retry.'
    );
    if (error) throw error;
    form.elements.password.value = '';
    authStage = 'account-verification';
    await validateAccount(data.session);
    await sendSignInNotification(data.session);
  } catch (error) {
    const invalidCredentials = error?.code === 'invalid_credentials' || /invalid login credentials/i.test(error?.message || '');
    if (invalidCredentials) {
      const projectHost = new URL(SUPABASE_URL).host;
      const runtimeOrigin = window.location.origin;
      status.textContent = `Invalid login credentials · Driver APK diagnostic: backend=${projectHost}; origin=${runtimeOrigin}; native=${Boolean(window.Capacitor?.isNativePlatform?.())}; auth-http=${error?.status ?? authResponseDiagnostic?.httpStatus ?? 'not-provided'}; auth-code=${error?.code ?? 'not-provided'}; auth-name=${error?.name ?? 'unknown'}; email-length=${email.length}; password-length=${password.length}; password-leading-space=${password.trimStart().length !== password.length}; password-trailing-space=${password.trimEnd().length !== password.length}; stage=${authStage}; request-id=${authResponseDiagnostic?.requestId || 'not-provided'}`;
    } else status.textContent = error?.message || 'Unable to connect. Please try again.';
  } finally {
    submit.disabled = false;
  }
});

document.querySelectorAll('[data-auth-mode]').forEach(el => {
  el.addEventListener('click', () => {
    const requested = el.dataset.authMode;
    if (requested === 'signup' && app !== 'driver') return;
    setMode(requested);
  });
});
document.getElementById('sign-out').addEventListener('click', async () => {
  try { await window.swiftHaulPrepareAccountSignOut?.(); }
  catch {
    status.textContent = 'Unable to safely sign out while device notifications are being unregistered. Please retry when connected.';
    return;
  }
  const { error } = await supabase.auth.signOut();
  if (error) {
    status.textContent = 'Unable to finish signing out. Please retry.';
    return;
  }
  currentUser = null;
  window.location.replace(window.location.pathname);
});

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') {
    setMode('reset');
    if (restoreScreen) restoreScreen.hidden = true;
    document.body.dataset.authState = 'anonymous';
    authScreen.hidden = false;
    workspace.hidden = true;
    return;
  }
  if (event === 'SIGNED_OUT') {
    currentUser = null;
    if (document.body.dataset.guestPreview !== 'true') {
      workspace.hidden = true;
      if (restoreScreen) restoreScreen.hidden = true;
      document.body.dataset.authState = 'anonymous';
      authScreen.hidden = false;
      document.dispatchEvent(new Event('account-cleared'));
    }
  }
  if (event === 'TOKEN_REFRESHED' && session && currentUser) {
    validateAccount(session).catch(error => console.warn('Account revalidation deferred; current workspace remains open:', error));
  }
});

let restoreTimer = null;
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
  if (query.has('code') && !query.has('driver_signup_intent')) return 'Google returned to Driver, but the secure signup step was missing. Please restart sign-in.';
  return '';
}

async function init() {
  // Capture before getSession(): Supabase may consume the recovery URL fragment.
  const passwordRecoveryCallback = hasPasswordRecoveryCallback();
  const oauthCallbackError = readOAuthCallbackError();
  setMode('login');
  if (restoreTimer) clearTimeout(restoreTimer);
  if (restoreScreen) restoreScreen.hidden = true;
  restoreTimer = setTimeout(() => { if (workspace.hidden) showSessionRestore(); }, 450);
  try {
    if (oauthCallbackError) { showSignIn(oauthCallbackError); return; }
    const sessionCheck = supabase.auth.getSession();
    let sessionTimeout;
    const { data: { session }, error } = await Promise.race([
      sessionCheck,
      new Promise((_, reject) => {
        sessionTimeout = setTimeout(() => reject(new Error('Session restoration is taking too long. You can retry or return to sign in.')), 12000);
      })
    ]).finally(() => clearTimeout(sessionTimeout));
    if (error) throw error;
    if (passwordRecoveryCallback) { showPasswordRecovery(); return; }
    if (session) await validateAccount(session);
    else showSignIn();
  } catch (error) {
    showSessionRestore(error?.message || 'We could not verify your saved session. Try again, or return to sign in.', true);
  } finally {
    if (restoreTimer) clearTimeout(restoreTimer);
    restoreTimer = null;
  }
}
init();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
