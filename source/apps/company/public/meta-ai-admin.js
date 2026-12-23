(() => {
  const panel = document.getElementById('meta-ai-admin-test');
  if (!panel) return;
  const button = panel.querySelector('#meta-ai-test-run');
  const status = panel.querySelector('#meta-ai-test-status');
  const output = panel.querySelector('#meta-ai-test-output');
  const endpoint = 'https://swifthaul-contact-api.swifthaul-sa.workers.dev';

  button.addEventListener('click', async () => {
    button.disabled = true;
    output.textContent = '';
    status.textContent = 'Checking your secure administrator session…';
    try {
      const client = window.swiftHaulSupabase;
      if (!client) throw new Error('Secure Company Admin connection is unavailable. Sign in again.');
      const { data: { session }, error: sessionError } = await client.auth.getSession();
      if (sessionError || !session?.access_token) {
        throw new Error('Your secure session has expired. Sign in again.');
      }

      status.textContent = 'Sending a test request to Meta AI…';
      const response = await fetch(endpoint + '/meta-ai/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + session.access_token
        },
        body: JSON.stringify({
          input: 'Classify this support message into exactly one category: Billing, Booking, Driver, Account, Technical, or Other. Message: I was charged twice for my October invoice. Return only the category.'
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error('Administrator access was not accepted. Sign in with an active Company Admin account.');
        }
        throw new Error(data.error || 'Meta AI test failed (' + response.status + ').');
      }
      const result = typeof data.output === 'string' ? data.output
        : typeof data.output_text === 'string' ? data.output_text
        : typeof data.text === 'string' ? data.text
        : typeof data.result === 'string' ? data.result
        : '';
      if (!result) throw new Error('Meta AI responded, but no readable test output was returned.');
      output.textContent = result;
      status.textContent = 'Meta AI API connection succeeded. Review the test classification below.';
    } catch (error) {
      status.textContent = error.message || 'Unable to complete the Meta AI connection test.';
    } finally {
      button.disabled = false;
    }
  });
})();