(() => {
  'use strict';
  if (document.body.dataset.app !== 'company') return;
  const root = document.querySelector('#workspace .page');
  const nav = root?.querySelector('.section-links');
  if (!root || !nav) return;

  const panel = document.createElement('section');
  panel.id = 'driver-training-admin';
  panel.className = 'panel driver-training-admin';
  panel.hidden = true;
  panel.innerHTML = '<h2>Driver Learning Centre approval</h2><p class="subtle">Review the eight mandatory Driver Learning Centre modules and the course version before allowing the controlled pilot to begin.</p><div class="training-admin-toolbar"><button type="button" data-training-refresh>Refresh course</button><span data-training-status role="status" aria-live="polite">Sign in as an active Company Admin, then refresh the course.</span></div><div data-training-course></div><div data-training-modules></div><div data-training-approval hidden><label class="training-admin-confirm"><input type="checkbox" data-training-policy-confirm><span>I confirm that the current course content and company policies have received the required internal and South African legal review, and I approve this exact version for controlled pilot use.</span></label><button type="button" data-training-publish disabled>Approve and publish controlled pilot</button><p class="subtle">This action changes the course from Draft to Pilot and enables Driver acknowledgements. It does not change PrDP, driver approval, online eligibility or dispatch requirements.</p></div>';
  root.append(panel);
  const accountLink = nav.querySelector('a[data-page="account"]');
  const link = document.createElement('a');
  link.href = '?page=training';
  link.dataset.page = 'training';
  link.textContent = 'Driver Training';
  if (accountLink) nav.insertBefore(link, accountLink); else nav.append(link);

  const status = panel.querySelector('[data-training-status]');
  const courseNode = panel.querySelector('[data-training-course]');
  const modulesNode = panel.querySelector('[data-training-modules]');
  const approval = panel.querySelector('[data-training-approval]');
  const confirm = panel.querySelector('[data-training-policy-confirm]');
  const publish = panel.querySelector('[data-training-publish]');
  const refresh = panel.querySelector('[data-training-refresh]');
  let currentCourse = null;
  let busy = false;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  async function call(body) {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error('Secure Company Admin connection is unavailable. Sign in again.');
    const { data, error } = await client.functions.invoke('driver-learning-centre', { body });
    if (error || data?.error) {
      let message = data?.error || error?.message || 'Training administration request failed.';
      if (error?.context && typeof error.context.clone === 'function') {
        try { const payload = await error.context.clone().json(); message = payload?.error || message; } catch {}
      }
      const messages = {
        company_admin_required: 'This action is restricted to an active Company Admin account.',
        account_not_active: 'Your Company Admin account is not active.',
        explicit_pilot_publication_and_policy_review_confirmation_required: 'Confirm the legal/policy review and pilot publication checkbox before publishing.',
        course_not_in_draft: 'Only a Draft course can be published to Pilot.'
      };
      throw new Error(messages[message] || message);
    }
    return data;
  }
  async function load() {
    if (busy) return;
    busy = true;
    refresh.disabled = true;
    status.textContent = 'Loading the current course and module versions…';
    courseNode.replaceChildren();
    modulesNode.replaceChildren();
    approval.hidden = true;
    try {
      const data = await call({ action: 'admin_catalog' });
      currentCourse = data.course;
      const card = el('article', 'training-admin-course');
      card.append(el('strong', '', data.course.title));
      card.append(el('p', '', 'Version ' + data.course.version + ' · Status: ' + String(data.course.status || 'unknown').toUpperCase()));
      if (data.course.published_at) card.append(el('small', '', 'Pilot publication date: ' + new Date(data.course.published_at).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })));
      courseNode.append(card);
      (data.modules || []).forEach((module, index) => {
        const item = el('details', 'training-admin-module');
        const summary = el('summary', '', String(index + 1).padStart(2, '0') + ' · ' + module.title);
        item.append(summary, el('p', '', module.summary), el('p', '', module.lesson_text));
        modulesNode.append(item);
      });
      if (data.course.status === 'draft') {
        approval.hidden = false;
        confirm.checked = false;
        publish.disabled = true;
        status.textContent = 'Draft ready for review. No driver acknowledgements are accepted until an Admin explicitly approves and publishes the pilot.';
      } else {
        status.textContent = 'Course status is ' + data.course.status + '. The Draft-to-Pilot approval action is no longer available.';
      }
    } catch (error) {
      currentCourse = null;
      status.textContent = error.message || 'Unable to load the Driver Learning Centre course.';
    } finally {
      busy = false;
      refresh.disabled = false;
    }
  }
  confirm.addEventListener('change', () => { publish.disabled = busy || !confirm.checked || currentCourse?.status !== 'draft'; });
  publish.addEventListener('click', async () => {
    if (busy || !confirm.checked || currentCourse?.status !== 'draft') return;
    busy = true;
    publish.disabled = true;
    refresh.disabled = true;
    status.textContent = 'Submitting the explicit Company Admin pilot approval…';
    try {
      const result = await call({
        action: 'publish_course',
        target_status: 'pilot',
        confirm_publish: true,
        policy_review_confirmed: true
      });
      status.textContent = 'Controlled pilot published for course version ' + result.course.version + '. The Driver app can accept acknowledgements after this function version is deployed; if it is already deployed, refresh the Driver Learning Centre.';
      busy = false;
      await load();
    } catch (error) {
      status.textContent = error.message || 'Pilot publication failed. The course remains unchanged.';
    } finally {
      busy = false;
      refresh.disabled = false;
      publish.disabled = !confirm.checked || currentCourse?.status !== 'draft';
    }
  });
  refresh.addEventListener('click', load);
  document.addEventListener('account-ready', () => { if (new URLSearchParams(location.search).get('page') === 'training') load(); });
  document.addEventListener('account-cleared', () => {
    currentCourse = null;
    courseNode.replaceChildren();
    modulesNode.replaceChildren();
    approval.hidden = true;
    status.textContent = 'Sign in as an active Company Admin to review course publication.';
  });
  window.swiftHaulTrainingAdminLoad = load;
})();
