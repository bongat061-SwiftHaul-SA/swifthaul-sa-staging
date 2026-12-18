const fs = require('node:fs');
const assert = require('node:assert/strict');

const read = path => fs.readFileSync(path, 'utf8');
const authFiles = [
  ['Customer', 'public/auth.js'],
  ['Driver', 'apps/driver/public/auth.js'],
  ['Company Admin', 'apps/company/public/auth.js']
];
const pageFiles = [
  ['Customer', 'public/customer-pages.js'],
  ['Driver', 'apps/driver/public/section-pages.js'],
  ['Company Admin', 'apps/company/public/section-pages.js']
];

for (const [name, path] of authFiles) {
  const auth = read(path);
  assert.match(auth, /function showSessionRestore\(message = 'Restoring your secure session…', allowRecoveryActions = false\)/, name + ' must reserve recovery buttons for actual session restore failures.');
  if (name === 'Customer') {
    assert.match(auth, /Render the sign-in screen immediately[\s\S]*showSignIn\(\)[\s\S]*withTimeout\([\s\S]*supabase\.auth\.getSession\(\)[\s\S]*12000/, name + ' must show a usable sign-in screen immediately and bound session restoration.');
    assert.doesNotMatch(auth, /setTimeout\(\(\) => \{ if \(workspace\.hidden\) showSessionRestore\(\); \}, 450\)/, name + ' must not delay the usable sign-in screen behind a restore interstitial.');
  } else {
    assert.match(auth, /setTimeout\(\(\) => \{ if \(workspace\.hidden\) showSessionRestore\(\); \}, 450\)/, name + ' must delay the restore screen to avoid a flash on fast page loads.');
  }
  assert.match(auth, /finally\s*\{[\s\S]*?clearTimeout\(restoreTimer\)/, name + ' must cancel the delayed restore screen after session initialization.');
  assert.match(auth, /persistSession:\s*true/, name + ' must persist Supabase sessions across page loads.');
  assert.match(auth, /autoRefreshToken:\s*true/, name + ' must refresh expiring sessions.');
  assert.match(auth, /async function init\s*\([\s\S]*?getSession\(\)/, name + ' must check the saved session before presenting sign-in.');
  assert.match(auth, /if\s*\(session\)\s*\{?[\s\S]*?validateAccount\(session\)/, name + ' must validate and restore an existing session.');
  assert.match(auth, /auth\.signOut\(\)/, name + ' must provide an explicit sign-out action.');
  assert.match(auth, /event === 'SIGNED_OUT'[\s\S]*?authScreen\.hidden = false/, name + ' may return to sign-in after an actual signed-out event.');
  assert.match(auth, /event === 'TOKEN_REFRESHED'[\s\S]*?currentUser[\s\S]*?validateAccount\(session\)\.catch/, name + ' must not hide the workspace when background account revalidation is temporarily unavailable.');
}

for (const [name, path] of pageFiles) {
  const pages = read(path);
  assert.match(pages, /history\.pushState/, name + ' section changes must use in-app history, not full page navigation.');
  assert.match(pages, /addEventListener\(['"]popstate['"]/, name + ' must restore the selected section when browser Back/Forward is used.');
  assert.match(pages, /preventDefault\(\)/, name + ' section links must prevent full page reloads.');
  assert.doesNotMatch(pages, /location\.(?:assign|replace|reload)\s*\(/, name + ' section controller must not force a reload or redirect to sign-in.');
  assert.match(pages, /navCurrent\.textContent/, name + ' navigation summary must match the selected workspace page.');
}

for (const [name, path] of [['Customer', 'public/customer.html'], ['Customer default entry', 'public/index.html'], ['Driver', 'apps/driver/public/index.html'], ['Company Admin', 'apps/company/public/index.html']]) {
  const html = read(path);
  assert.match(html, /<section id="session-restore" hidden/, name + ' restore screen must start hidden to prevent a first-paint flash.');
}

const driverShell = read('apps/driver/public/premium-shell.js');
const customerShell = read('public/premium-shell.js');
assert.doesNotMatch(driverShell, /premium-bottom-nav|Move anything\.|Your day\. Your deliveries\./, 'Driver shell must not inject a competing navigation or overwrite page-controller headings.');
assert.doesNotMatch(customerShell, /premium-bottom-nav|Welcome to SwiftHaul\./, 'Customer shell must not inject a competing navigation or overwrite page-controller headings.');
const driverMap = read('apps/driver/public/map.html');
const companyMap = read('apps/company/public/map.html');
assert.match(driverMap, /href="index\.html\?page=deliveries"/, 'Driver map must return to the Driver workspace and its deliveries section.');
assert.match(companyMap, /href="index\.html\?page=dispatch"/, 'Company map must return to the Company workspace and its dispatch section.');

process.stdout.write('Customer, Driver and Company Admin session restoration, in-app navigation and map-return regression checks passed.\\n');

const companyPages = read('apps/company/public/section-pages.js');
assert.match(companyPages, /querySelectorAll\\('a\\[data-page\\]'\\)/, 'Company navigation must intercept only in-workspace page links; the Map link must navigate normally.');
assert.match(companyPages, /document\\.addEventListener\\('click'[\\s\\S]*?root\\.contains\\(link\\)[\\s\\S]*?stopImmediatePropagation\\(\\)[\\s\\S]*?render\\(link\\.dataset\\.page,true\\)/, 'Company Admin page links must use a document-level capture listener through responsive wrappers.');
assert.doesNotMatch(companyPages, /closest\\('details'\\)\\?\\.removeAttribute\\('open'\\)/, 'Company navigation must remain available after selecting a section.');
assert.match(companyPages, /is-single-panel/, 'Company dispatch view must expand to full width when its sidebar is hidden.');
const companyCss = read('apps/company/public/company-section-pages.css');
assert.match(companyCss, /workspace-grid\\.is-single-panel\\{grid-template-columns:minmax\\(0,1fr\\)!important\\}/, 'Company dispatch workspace must use the full available grid width.');
