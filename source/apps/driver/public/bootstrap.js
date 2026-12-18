import('./auth.js?v=driver-google-passkey-refresh-20261206-v1').catch(() => {
  document.getElementById('auth-status').textContent = 'Sign-in could not load. Check your connection and reload this page.';
});
