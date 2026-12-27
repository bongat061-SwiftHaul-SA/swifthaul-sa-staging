'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = path => fs.readFileSync(path, 'utf8');

const firstUse = read('public/first-use-setup.js');
const cookies = read('public/cookie-preferences.js');
const apps = [
  ['Customer', read('public/customer.html')],
  ['Driver', read('apps/driver/public/index.html')],
  ['Company Admin', read('apps/company/public/index.html')]
];

assert.ok(firstUse.includes('makeButton("Enable notifications"'), 'First-use setup must offer notification permission.');
assert.ok(firstUse.includes('makeButton("Enable location"'), 'First-use setup must offer location permission.');
assert.ok(firstUse.includes('makeButton("Continue to app"'), 'First-use setup must let the user continue without optional permissions.');
assert.ok(!firstUse.includes('Continue to cookie settings'), 'The removed native cookie popup must not be reintroduced as a first-use step.');
assert.ok(firstUse.includes('swifthaul:first-use-setup-complete'), 'Completing or skipping optional permissions must close the setup step.');
assert.ok(firstUse.includes('Location is not being continuously shared.'), 'Location prompt must distinguish one-time permission from continuous tracking.');
assert.ok(cookies.includes('const appScreen = ["customer", "driver", "company"].includes(document.body?.dataset?.app)'), 'The shared cookie module must identify the three native app screens.');
assert.ok(cookies.includes('if (!appScreen) {'), 'Cookie banner and dialog controls must remain website-only.');
assert.ok(cookies.includes('if (!appScreen && supportPage) openDialog()'), 'The Support Centre must still open cookie settings on entry.');
assert.ok(cookies.includes('necessary: true') && cookies.includes('functional: false') && cookies.includes('analytics: false') && cookies.includes('marketing: false'), 'Only necessary cookies may be enabled by default.');
assert.ok(!cookies.includes('swifthaul:first-use-setup-complete'), 'Native app permissions must not trigger the removed cookie popup.');
for (const [name, html] of apps) {
  assert.ok(html.includes('first-use-setup.js'), name + ' app must load the first-use permissions step.');
  assert.ok(html.includes('push-notifications.js'), name + ' app must load its push notification controls.');
  assert.ok(html.includes('terms-modal.js'), name + ' app must retain separate legal acceptance.');
  assert.ok(!html.includes('mobile-privacy-centre.js'), name + ' app must not load the removed native cookie popup.');
}
console.log('First-use permissions and website-only cookie privacy flow checks passed for Customer, Driver and Company Admin.');
