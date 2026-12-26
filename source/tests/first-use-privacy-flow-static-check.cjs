'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = path => fs.readFileSync(path, 'utf8');
const firstUse = read('public/first-use-setup.js');
const privacy = read('public/mobile-privacy-centre.js');
const apps = [
  ['Customer', read('public/customer.html')],
  ['Driver', read('apps/driver/public/index.html')],
  ['Company Admin', read('apps/company/public/index.html')]
];
assert.ok(firstUse.includes('makeButton("Enable notifications"'), 'First-use setup must offer notification permission.');
assert.ok(firstUse.includes('makeButton("Enable location"'), 'First-use setup must offer location permission.');
assert.ok(firstUse.includes('makeButton("Continue to cookie settings")'), 'The permissions step must clearly hand off to cookie preferences.');
assert.ok(firstUse.includes('swifthaul:first-use-setup-complete'), 'Completing or skipping the optional permissions step must start the privacy step.');
assert.ok(firstUse.includes('Location is not being continuously shared.'), 'Location prompt must distinguish one-time permission from continuous tracking.');
assert.ok(privacy.includes('swifthaul:first-use-setup-complete') && privacy.includes('if (!read()) openDialog()'), 'Cookie preferences must open after first-use setup when no saved choice exists.');
assert.ok(privacy.includes('necessary: true') && privacy.includes('functional: false') && privacy.includes('analytics: false') && privacy.includes('marketing: false'), 'Only necessary cookies may be enabled by default.');
assert.ok(privacy.includes('They do not replace the separate Terms and POPIA acknowledgements'), 'Cookie choice must remain separate from legal account acceptance.');
for (const [name, html] of apps) {
  assert.ok(html.includes('first-use-setup.js'), name + ' app must load the first-use permissions step.');
  assert.ok(html.includes('mobile-privacy-centre.js'), name + ' app must load the mobile cookie preferences step.');
  assert.ok(html.includes('push-notifications.js'), name + ' app must load its push notification controls.');
}
console.log('First-use permissions and mobile privacy flow checks passed for Customer, Driver and Company Admin.');
