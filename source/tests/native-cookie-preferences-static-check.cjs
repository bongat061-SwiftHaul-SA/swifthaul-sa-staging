'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const mobile = fs.readFileSync(path.join(root, 'public/mobile-privacy-centre.js'), 'utf8');
const websiteCookies = fs.readFileSync(path.join(root, 'public/cookie-preferences.js'), 'utf8');
const customer = fs.readFileSync(path.join(root, 'public/customer.html'), 'utf8');
const driver = fs.readFileSync(path.join(root, 'apps/driver/public/index.html'), 'utf8');
const company = fs.readFileSync(path.join(root, 'apps/company/public/index.html'), 'utf8');

const nativeGuard = mobile.indexOf('if (nativeApp) {');
const webInit = mobile.indexOf('const app = document.body?.dataset?.app');
assert.ok(mobile.includes('capacitor?.isNativePlatform?.() === true'), 'Customer and Driver native builds must be detected.');
assert.ok(mobile.includes('capacitor?.getPlatform?.()'), 'Android/iOS platform fallback must remain available.');
assert.ok(nativeGuard >= 0 && webInit > nativeGuard, 'Native apps must exit before browser cookie UI is initialized.');
assert.ok(mobile.includes('window.SwiftHaulMobilePrivacy = { open() {}, close() {}, read: () => null };'), 'Customer and Driver APKs must not mount the browser cookie modal.');
assert.ok(mobile.includes('function mountTrigger()') && mobile.includes('footer.append(trigger)'), 'Customer and Driver browser apps must retain their Cookie preferences control.');
assert.ok(mobile.includes('swifthaul:first-use-setup-complete') && mobile.includes('if (!read()) openDialog()'), 'Customer and Driver browser first-use cookie preferences must remain available.');
assert.ok(mobile.includes('necessary: true, functional: false, analytics: false, marketing: false'), 'Optional cookie categories must remain off by default.');

assert.ok(websiteCookies.includes('capacitor?.isNativePlatform?.() === true') && websiteCookies.includes('capacitor?.getPlatform?.()'), 'Shared cookie preferences must detect native Company Admin builds.');
assert.ok(websiteCookies.includes('const appScreen = ["customer", "driver"].includes(app) || (nativeApp && app === "company")'), 'Only Customer/Driver web apps use the dedicated mobile privacy centre; native Company Admin must skip browser cookie UI.');
assert.ok(company.includes('cookie-preferences.js'), 'Company Admin must keep the shared cookie preferences script.');
assert.ok(customer.includes('data-app="customer"') && driver.includes('data-app="driver"') && company.includes('data-app="company"'), 'Each app must retain its own app identity for privacy routing.');
assert.ok(websiteCookies.includes('POPIA Privacy Policy') && websiteCookies.includes('Customer Terms') && websiteCookies.includes('Driver Terms'), 'Public cookie UI must retain legal document links.');
assert.ok(websiteCookies.includes('const supportPage = location.pathname.endsWith("/support/")') && websiteCookies.includes('if (!appScreen && supportPage) openDialog()'), 'Public Support Centre must retain its first-open cookie preferences dialog.');
assert.ok(websiteCookies.includes('window.SwiftHaulConsent') && websiteCookies.includes('applyCategories(current, !!read())'), 'Native and browser paths must retain the shared consent state.');
console.log('Native cookie preferences static checks passed (all APKs bypass browser popups; Customer/Driver and Company web privacy centres remain distinct).');
