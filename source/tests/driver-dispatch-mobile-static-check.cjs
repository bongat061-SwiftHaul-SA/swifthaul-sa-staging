const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'apps/driver/public/driver-dispatch-mobile.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'apps/driver/public/index.html'), 'utf8');
const required = [
  '#workspace #dispatches',
  '.operations-list>.order',
  '.driver-parcel-stop',
  '.driver-next-step',
  '.driver-delivery-picker',
  '.driver-secondary-details'
];
for (const selector of required) {
  if (!css.includes(selector)) throw new Error('Missing dispatch presentation selector: ' + selector);
}
if (!html.includes('driver-dispatch-mobile.css?v=20270101-compact-graphite-dispatch')) {
  throw new Error('Driver dispatch stylesheet is not loaded by the app.');
}
if (/background:\s*(#fff|white)(?:[;!])/i.test(css)) {
  throw new Error('Bright white dispatch surface detected.');
}
console.log('Driver dispatch mobile presentation checks passed.');
