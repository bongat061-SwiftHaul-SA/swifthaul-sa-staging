const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pages = read('apps/driver/public/section-pages.js');
const theme = read('apps/driver/public/driver-theme.css');

function check(condition, message) {
  if (!condition) throw new Error(message);
}

check(pages.includes("['home','Home','⌂'],['deliveries','Jobs','↗'],['earnings','Earnings','R'],['account','Account','◎']"),
  'Driver primary navigation must remain Home, Jobs, Earnings and Account.');
check(pages.includes("link.href='?page='+key") && pages.includes("['deliveries','Jobs','↗']"),
  'Jobs must retain the existing deliveries route.');
check(pages.includes("['history','Delivery history'") || pages.includes("history: { title: 'Delivery history."),
  'Delivery history must remain a secondary page, not replace a primary destination.');
check(pages.includes("morePanel") && pages.includes("moreButton"),
  'Secondary Driver tools must remain accessible from More.');
check(theme.includes('.driver-home-hero') && theme.includes('.driver-home-copy h2'),
  'The Driver homepage hero and heading must receive the navy visual treatment.');
check(theme.includes('#dispatches') && theme.includes('#account-details') && theme.includes('#earnings'),
  'The navy treatment must cover the delivery, account and earnings panels.');
check(theme.includes('@media(max-width:700px)') && theme.includes('grid-template-columns:minmax(0,1fr)'),
  'The Driver homepage hero must collapse to one column on narrow screens.');
check(theme.includes('data-driver-theme="light"'),
  'The homepage refresh must preserve the existing Light theme styling boundary.');
check(!pages.includes("['deliveries','Jobs','↗'],['dispatches'"),
  'The Jobs label must not introduce a new dispatch route.');
console.log('Driver homepage navigation and responsive design checks passed.');
