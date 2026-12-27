const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');

const html = read('apps/driver/public/index.html');
const css = read('apps/driver/public/driver-section-pages.css');
const nav = read('public/workspace-courier-nav.js');

for (const token of ['driver-home-hero','driver-home-copy','driver-home-kicker','driver-home-actions','driver-home-mark']) {
  assert.ok(html.includes(token), 'Driver homepage must retain the approved premium hero structure: ' + token);
}
for (const token of ['linear-gradient(125deg,#081a31','driver-home-hero','driver-home-mark','@media(max-width:700px)']) {
  assert.ok(css.includes(token), 'Driver navy visual refresh must include ' + token);
}
assert.ok(css.includes(':not([data-driver-theme="light"])'), 'Navy treatment must not override the explicit Light theme.');
assert.ok(css.includes('grid-template-columns:minmax(0,1fr)'), 'Driver hero must collapse to a single column on mobile.');
assert.ok(nav.includes("{key:'deliveries',label:'Jobs',icon:'▣'}"), 'Driver mobile navigation must call the deliveries destination Jobs.');
assert.ok(nav.includes("{key:'deliveries',label:'Jobs',icon:'▣'}"), 'Jobs must keep the existing deliveries page key.');
console.log('Driver premium navy mobile visual refresh and Jobs navigation checks passed.');
