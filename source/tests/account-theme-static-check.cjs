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

function check(condition, message) {
  if (!condition) throw new Error(message);
}
check(customerHtml.includes('id="customer-theme-select"'), 'Customer account must expose its theme selector.');
check(customerScript.includes('swifthaul.customer.theme') && customerScript.includes("['dark','light','system']"), 'Customer theme preference must persist and support all three modes.');
check(customerCss.includes('data-customer-theme="light"') && customerCss.includes('customer-setting-group'), 'Customer account controls must have a light palette.');
check(driverHtml.includes('driver-theme.js?v=account-theme-20261226-v1'), 'Driver theme controller must be loaded.');
check(driverHtml.includes('driver-theme.css?v=account-theme-20261226-v1'), 'Driver theme stylesheet must be loaded after dark hardening.');
check(driverScript.includes('swifthaul.driver.theme') && driverScript.includes("['dark', 'light', 'system']"), 'Driver theme preference must persist and support all three modes.');
check(driverScript.includes('driver-theme-select') && driverScript.includes('driver-account-settings'), 'Driver account must expose the appearance selector.');
check(driverCss.includes('data-driver-theme="light"') && driverCss.includes('#workspace'), 'Driver light theme must cover the signed-in workspace.');
check(driverAccount.includes('driver-setting-group'), 'Driver account disclosure groups must remain intact.');
console.log('Customer and Driver account theme checks passed.');
