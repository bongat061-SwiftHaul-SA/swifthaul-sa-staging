const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = path => fs.readFileSync(path, 'utf8');
const customerHtml = read('public/customer.html');
const customerPages = read('public/customer-pages.js');
const driverHtml = read('apps/driver/public/index.html');
const driverPages = read('apps/driver/public/section-pages.js');
const driverCss = read('apps/driver/public/driver-section-pages.css');
const companyHtml = read('apps/company/public/index.html');
const companyPages = read('apps/company/public/section-pages.js');
const companyMap = read('apps/company/public/map.html');
const driverMap = read('apps/driver/public/map.html');
const sharedNav = read('public/workspace-courier-nav.js');
const sharedCss = read('public/workspace-courier-nav.css');

function checkController(name, source) {
  assert.ok(source.includes('history.pushState'), name + ' must add in-app navigation history.');
  assert.ok(source.includes("addEventListener('popstate'") || source.includes("addEventListener('popstate',"), name + ' must restore pages on browser Back/Forward.');
  assert.ok(source.includes('preventDefault()'), name + ' must prevent full-page reloads for in-workspace links.');
}
checkController('Customer', customerPages);
checkController('Driver', driverPages);
checkController('Company Admin', companyPages);

function hasPageKey(source, key) {
  return source.includes(key + ':') || source.includes("'" + key + "':");
}
for (const key of ['home','book','activity','tracking','wallet','account','inbox']) {
  assert.ok(hasPageKey(customerPages,key), 'Customer page controller must define ' + key + '.');
}
for (const key of ['home','deliveries','history','availability','earnings','payouts','cash','membership','insurance-claims','account','inbox','learning']) {
  assert.ok(hasPageKey(driverPages,key), 'Driver page controller must define ' + key + '.');
}
for (const key of ['overview','dispatch','drivers','customers','refunds','payouts','cash-reconciliation','offers','finance','paystack','reports','insurance','insurance-claims','deletions','notifications','delivery-messages','dash-rewards','legal-register','marketing-consent','marketing-centre','human-support','account']) {
  assert.ok(hasPageKey(companyPages,key), 'Company Admin page controller must define ' + key + '.');
}

assert.ok(customerHtml.includes('aria-label="Customer workspace"'), 'Customer must expose a labelled desktop navigation.');
assert.ok(customerPages.includes("bottomNav.className = 'customer-bottom-nav'"), 'Customer must build its mobile bottom navigation.');
assert.ok(customerPages.includes("moreButton.setAttribute('aria-expanded'"), 'Customer More menu must expose its expanded state.');
assert.ok(customerPages.includes("body.dataset.customerPage = selected"), 'Customer page state must stay in sync with the selected section.');

assert.ok(driverHtml.includes('aria-label="Driver workspace"'), 'Driver must retain its labelled desktop navigation.');
assert.equal((driverHtml.match(/workspace-courier-nav\.js/g) || []).length, 1, 'Driver must load the shared mobile navigation once.');
assert.ok(driverPages.includes("bottomNav.className = 'driver-bottom-nav'"), 'Driver page controller still creates its legacy navigation node.');
assert.ok(driverHtml.includes('data-page="learning"'), 'Driver Learning Centre must remain reachable from the shared mobile More menu.');
const legacyDriverNavRule = driverCss.lastIndexOf('body[data-app="driver"] #workspace .driver-bottom-nav,');
assert.ok(legacyDriverNavRule >= 0 && driverCss.slice(legacyDriverNavRule).includes('display:none!important'), 'Driver legacy bottom bar and More panel must stay hidden so they cannot overlap the shared bar.');
assert.ok(sharedCss.includes('body[data-app="driver"] #workspace .courier-bottom-nav'), 'Driver shared navigation must be visible at mobile widths.');
assert.ok(driverPages.includes("document.dispatchEvent(new CustomEvent('swifthaul:page-change'"), 'Driver controller must publish programmatic page changes.');
assert.ok(sharedNav.includes("addEventListener('swifthaul:page-change'"), 'Shared navigation must update its active item after automatic/programmatic routing.');

assert.ok(companyHtml.includes('aria-label="Company workspace"'), 'Company Admin must retain its labelled desktop navigation.');
assert.equal((companyHtml.match(/workspace-courier-nav\.js/g) || []).length, 1, 'Company Admin must load the shared navigation script only once.');
assert.ok(companyPages.includes('window.swiftHaulCompanyNavigate = key =>'), 'Company Admin must expose its validated section-navigation bridge for the mobile bar.');
assert.ok(sharedNav.includes("if (app === 'company')"), 'Company Admin mobile links must use the section-navigation bridge.');
assert.ok(companyMap.includes('href="index.html?page=dispatch"'), 'Company map must return to the Dispatch section.');
assert.ok(driverMap.includes('href="index.html?page=deliveries"'), 'Driver map must return to the Deliveries section.');

assert.ok(sharedNav.includes("addEventListener('popstate'"), 'Shared mobile navigation must react to Back/Forward navigation.');
assert.ok(sharedNav.includes("event.key === 'Escape'"), 'Shared More menu must close with Escape.');
assert.ok(sharedCss.includes('.courier-more-panel[hidden]{display:none!important}'), 'Shared More menu must respect its hidden state.');
assert.ok(sharedCss.includes('@media(max-width:760px)'), 'Shared mobile navigation must be limited to the mobile breakpoint.');
assert.ok(a.readFileSync('public/ai-assistant.css','utf8').includes('bottom:calc(84px + env(safe-area-inset-bottom));z-index:998'), 'AI launcher must sit above and behind each app mobile navigation, not intercept its buttons.');

console.log('Three-app navigation routes, history, active states, More menus, mobile single-nav ownership and map return links passed.');
