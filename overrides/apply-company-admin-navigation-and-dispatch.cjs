const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve('source/dist');
function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
function write(file, value) { fs.writeFileSync(path.join(root, file), value); }
function replaceOnce(source, before, after, label) {
  // The source fix may already be present in the checked-out branch. Treat
  // the override as idempotent so it can safely run on both pre-fix and
  // post-fix source revisions.
  if (source.includes(after)) return source;
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(label + ': expected one patch point, found ' + count);
  return source.replace(before, after);
}
let sections = read('company/section-pages.js');
sections = replaceOnce(sections, "join('\\r\n');", "join('\\r\\n');", 'Repair Company CSV export line ending');
if (!sections.includes('window.swiftHaulCompanyNavigate')) {
  sections = replaceOnce(sections,
    "  render(new URLSearchParams(location.search).get('page') || 'overview',false);\n})();",
    "  render(new URLSearchParams(location.search).get('page') || 'overview',false);\n" +
    "  window.swiftHaulCompanyNavigate = key => {\n" +
    "    if (!Object.prototype.hasOwnProperty.call(pages,key)) return false;\n" +
    "    render(key,true);\n    return true;\n  };\n})();",
    'Company section navigation bridge');
}
write('company/section-pages.js', sections);

let nav = read('public/workspace-courier-nav.js');
nav = replaceOnce(nav,
  "    if (original) link.addEventListener('click', event => {\n" +
  "      event.preventDefault();\n      original.click();\n" +
  "      updateActive(item.key);\n      closeMore();\n    });",
  "    if (original) link.addEventListener('click', event => {\n" +
  "      event.preventDefault();\n" +
  "      if (app === 'company') {\n" +
  "        const changed = window.swiftHaulCompanyNavigate?.(item.key);\n" +
  "        if (changed !== true) return;\n      } else {\n" +
  "        original.click();\n      }\n" +
  "      updateActive(item.key);\n      closeMore();\n    });",
  'Company bottom navigation direct routing');
write('public/workspace-courier-nav.js', nav);

let ops = read('company/operations.js');
ops = replaceOnce(ops,
  "  const list = document.createElement('div');\n  list.className = 'operations-list';",
  "  const list = document.createElement('div');\n" +
  "  list.className = app === 'company' ? 'operations-list dispatch-kanban' : 'operations-list';\n" +
  "  const dispatchLanes = new Map();\n" +
  "  const laneKeyForStatus = status => ['pending','awaiting_assignment'].includes(status) ? 'pending' :\n" +
  "    status === 'assigned' ? 'assigned' :\n" +
  "    ['accepted','picked_up','in_transit'].includes(status) ? 'active' : 'completed';",
  'Company dispatch lane container');
ops = replaceOnce(ops,
  "  function filterDispatchCards() {\n" +
  "    const query = search.value.trim().toLowerCase();\n" +
  "    for (const card of list.children) {\n" +
  "      const statusMatch = statusFilter.value === 'all' || card.dataset.deliveryStatus === statusFilter.value;\n" +
  "      const queryMatch = !query || (card.dataset.searchText || '').includes(query);\n" +
  "      card.hidden = !(statusMatch && queryMatch);\n    }\n  }",
  "  function filterDispatchCards() {\n" +
  "    const query = search.value.trim().toLowerCase();\n" +
  "    for (const card of list.querySelectorAll('.order')) {\n" +
  "      const statusMatch = statusFilter.value === 'all' || card.dataset.deliveryStatus === statusFilter.value;\n" +
  "      const queryMatch = !query || (card.dataset.searchText || '').includes(query);\n" +
  "      card.hidden = !(statusMatch && queryMatch);\n    }\n  }",
  'Dispatch filter for lane cards');
ops = replaceOnce(ops,
  "        if (key === 'active') for (const card of list.children) card.hidden = !(['accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus) && (!search.value.trim() || (card.dataset.searchText||'').includes(search.value.trim().toLowerCase())));",
  "        if (key === 'active') for (const card of list.querySelectorAll('.order')) card.hidden = !(['accepted','picked_up','in_transit'].includes(card.dataset.deliveryStatus) && (!search.value.trim() || (card.dataset.searchText||'').includes(search.value.trim().toLowerCase())));",
  'Dispatch active tile filtering');
ops = replaceOnce(ops,
  "      list.replaceChildren();\n      if(app==='company'){\n        drawDispatchOverview(data.orders || []);",
  "      list.replaceChildren();\n      dispatchLanes.clear();\n      if(app==='company'){\n" +
  "        const groups = [\n" +
  "          {key:'pending',label:'Awaiting dispatch'},\n" +
  "          {key:'assigned',label:'Assigned'},\n" +
  "          {key:'active',label:'In progress'},\n" +
  "          {key:'completed',label:'Completed / issue'}\n        ];\n" +
  "        for (const group of groups) {\n" +
  "          const lane = document.createElement('section'); lane.className = 'dispatch-lane'; lane.dataset.dispatchLane = group.key;\n" +
  "          const head = document.createElement('div'); head.className = 'dispatch-lane-heading';\n" +
  "          const title = document.createElement('strong'); title.textContent = group.label;\n" +
  "          const count = document.createElement('span'); count.className = 'dispatch-lane-count'; count.textContent = '0';\n" +
  "          head.append(title,count);\n" +
  "          const cards = document.createElement('div'); cards.className = 'dispatch-lane-cards';\n" +
  "          lane.append(head,cards); list.append(lane); dispatchLanes.set(group.key,cards);\n        }\n" +
  "        drawDispatchOverview(data.orders || []);",
  'Create Company dispatch status lanes');
ops = replaceOnce(ops,
  "      if (!data.orders?.length) {\n" +
  "        const empty = document.createElement('p');\n" +
  "        empty.textContent = 'No deliveries are currently assigned to this account.';\n" +
  "        list.append(empty);\n      }\n" +
  "      for (const order of data.orders || []) render(order, data.driverOrderCounts || {}, data.orders || [], data.fleetRouteStops || [], data.approvedDrivers || [], data.stagingTestDrivers || []);\n" +
  "      message.textContent = '';",
  "      if (!data.orders?.length) {\n" +
  "        const empty = document.createElement('p');\n" +
  "        empty.textContent = 'No deliveries are currently assigned to this account.';\n" +
  "        (app === 'company' ? dispatchLanes.get('pending') : list).append(empty);\n      }\n" +
  "      for (const order of data.orders || []) render(order, data.driverOrderCounts || {}, data.orders || [], data.fleetRouteStops || [], data.approvedDrivers || [], data.stagingTestDrivers || []);\n" +
  "      for (const [key,cards] of dispatchLanes) {\n" +
  "        const count = [...list.querySelectorAll('.dispatch-lane')].find(lane => lane.dataset.dispatchLane === key)?.querySelector('.dispatch-lane-count');\n" +
  "        if (count) count.textContent = String(cards.querySelectorAll('.order').length);\n      }\n" +
  "      message.textContent = '';",
  'Company dispatch lane counts');
ops = replaceOnce(ops,
  "    list.append(card);\n  }\n\n  refresh.addEventListener('click', load);",
  "    if (app === 'company') (dispatchLanes.get(laneKeyForStatus(order.status)) || list).append(card);\n" +
  "    else list.append(card);\n  }\n\n  refresh.addEventListener('click', load);",
  'Place Company delivery cards in status lanes');
write('company/operations.js', ops);
ops = replaceOnce(ops,
  "        image.src = order.proof.review_url;\n" +
  "        image.alt = 'Proof-of-delivery photograph for ' + order.waybill;\n" +
  "        image.loading = 'lazy';\n" +
  "        image.className = 'admin-proof-image';\n" +
  "        const open = document.createElement('a');",
  "        image.src = order.proof.review_url;\n" +
  "        image.alt = 'Proof-of-delivery photograph for ' + order.waybill;\n" +
  "        image.loading = 'lazy';\n" +
  "        image.className = 'admin-proof-image';\n" +
  "        image.onerror = () => {\n" +
  "          image.hidden = true;\n" +
  "          const unavailable = document.createElement('p'); unavailable.textContent = 'The secure photo link expired or could not load.';\n" +
  "          const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Refresh proof photo';\n" +
  "          retry.addEventListener('click', async () => { retry.disabled = true; retry.textContent = 'Refreshing…'; await load(); });\n" +
  "          proofPanel.append(unavailable,retry);\n" +
  "        };\n" +
  "        const open = document.createElement('a');",
  'Proof-of-delivery secure image retry');
write('company/operations.js', ops);

const css = [
'/* Company Admin Dispatch: simplified mobile-first list, with advanced details inside each booking. */',
'body[data-app="company"] #dispatches .dispatch-overview{display:none!important}',
'body[data-app="company"] #dispatches .dispatch-toolbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(150px,220px);gap:9px;margin:12px 0}',
'body[data-app="company"] #dispatches .dispatch-toolbar input,body[data-app="company"] #dispatches .dispatch-toolbar select{width:100%;min-width:0;min-height:44px;border-radius:11px}',
'body[data-app="company"] #dispatches .dispatch-kanban{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:10px!important;align-items:start}',
'body[data-app="company"] #dispatches .dispatch-lane{display:contents!important}',
'body[data-app="company"] #dispatches .dispatch-lane-heading{display:none!important}',
'body[data-app="company"] #dispatches .dispatch-lane-cards{display:contents!important}',
'body[data-app="company"] #dispatches .dispatch-lane-cards>.order{min-width:0;margin:0;padding:14px;border-radius:14px}',
'body[data-app="company"] #dispatches .admin-delivery-progress{margin-top:10px}',
'body[data-app="company"] #dispatches .admin-proof-review{margin-top:12px;padding:12px;border:1px solid #526174;border-radius:12px;background:#151e29}',
'body[data-app="company"] #dispatches .admin-proof-image{display:block;width:100%;height:auto;max-height:360px;object-fit:contain;object-position:center;border-radius:10px;background:#0b1118}',
'body[data-app="company"] #dispatches .admin-proof-review a{display:inline-block;margin-top:8px}',
'body[data-app="company"] #dispatches .dispatch-toolbar{position:sticky;top:8px;z-index:3;padding:8px;background:#101821;border:1px solid #344151;border-radius:13px}',
'@media(max-width:600px){body[data-app="company"] #dispatches .dispatch-toolbar{grid-template-columns:minmax(0,1fr)}body[data-app="company"] #dispatches .dispatch-lane-cards>.order{padding:12px}}',
''
].join('\n');
fs.appendFileSync(path.join(root, 'company/company-section-pages.css'), css);
let companyHtml = read('company/index.html');
for (const [before,after] of [
  ['operations.js?v=company-new-booking-alerts-20261218-v1','operations.js?v=company-dispatch-mobile-simple-20261213-v2'],
  ['company-section-pages.css?v=company-active-nav-overview-guide-20261229-v1','company-section-pages.css?v=company-active-nav-support-workspaces-20261229-v2'],
  ['section-pages.js?v=company-navigation-capture-20261213-v3','section-pages.js?v=company-admin-support-page-dom-20261229-v2'],
  ['workspace-courier-nav.js?v=company-bottom-navigation-20261213-v1','workspace-courier-nav.js?v=company-bottom-navigation-20261213-v2']
]) {
  if (companyHtml.includes(after)) continue;
  companyHtml = replaceOnce(companyHtml,before,after,'Company Admin cache-bust ' + before);
}
write('company/index.html',companyHtml);

console.log('Applied Company Admin direct section navigation, simplified mobile Dispatch list and resilient proof-photo preview.');
