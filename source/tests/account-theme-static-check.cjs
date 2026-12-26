const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const customerHtml = read('public/customer.html');
const customerScript = read('public/settings.js');
const customerCss = read('public/customer-graphite-silver.css');
const driverHtml = read('apps/driver/public/index.html');
const driverScript = read('apps/driver/public/driver-theme.js');
const driverCss = read('apps/driver/public/driver-theme.css');
const driverAccount = read('apps/driver/public/account-settings.js');
const customerAccountCss = read('public/settings.css');
const driverAccountCss = read('apps/driver/public/account-settings.css');
const sharedMobileCss = read('public/mobile-workspace-fit.css');

function check(condition, message) {
  if (!condition) throw new Error(message);
}
check(customerHtml.includes('id="customer-theme-select"'), 'Customer account must expose its theme selector.');
check(customerScript.includes('swifthaul.customer.theme') && customerScript.includes("['dark','light','system']"), 'Customer theme preference must persist and support all three modes.');
check(customerCss.includes('data-customer-theme="light"') && customerCss.includes('customer-setting-group'), 'Customer account controls must have a light palette.');
check(driverHtml.includes('driver-theme.js?v=account-theme-20261226-v1'), 'Driver theme controller must be loaded.');
check(driverHtml.includes('driver-theme.css?v=account-theme-20261226-v1'), 'Driver theme stylesheet must be loaded after dark hardening.');
check(driverScript.includes('swifthaul.driver.theme') && driverScript.includes("['dark', 'light', 'system']"), 'Driver theme preference must persist and support all three modes.');
check(driverScript.includes('driver-theme-select') && driverScript.includes('driver-account-settings') && driverScript.includes("document.addEventListener('account-ready', installAppearance)"), 'Driver account must expose the appearance selector after its settings panel loads.');
check(driverCss.includes('data-driver-theme="light"') && driverCss.includes('#workspace'), 'Driver light theme must cover the signed-in workspace.');
check(driverAccount.includes('driver-setting-group'), 'Driver account disclosure groups must remain intact.');
check(customerAccountCss.includes('@media(max-width:760px)') && customerAccountCss.includes('grid-template-columns:minmax(0,1fr)'), 'Customer account forms and disclosure groups must collapse to a single column on phones.');
check(customerAccountCss.includes('@media(min-width:761px)') && customerAccountCss.includes('display:contents'), 'Customer account must retain its desktop two-column layout.');
check(driverAccountCss.includes('@media(max-width:640px)') && driverAccountCss.includes('grid-template-columns:minmax(0,1fr)'), 'Driver account must use a single-column phone layout.');
check(driverAccountCss.includes('min-height:43px') && driverAccountCss.includes('width:100%'), 'Driver account form controls must remain full-width and touch-friendly.');
check(sharedMobileCss.includes('min-width: 320px') && sharedMobileCss.includes('overflow-x: clip'), 'Customer and Driver workspaces must guard against horizontal overflow on phones.');
console.log('Customer and Driver account theme checks passed.');
