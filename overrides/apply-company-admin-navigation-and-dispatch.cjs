const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve('source/dist');
function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
function write(file, value) { fs.writeFileSync(path.join(root, file), value); }
function replaceOnce(source, before, after, label) {
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(label + ': expected one patch point, found ' + count);
  return source.replace(before, after);
}
let sections = read('company/section-pages.js');
sections = replaceOnce(sections, "join('\\r\n');", "join('\\\\r\\\\n');", 'Repair Company CSV export line ending');
sections = replaceOnce(sections,
  "  render(new URLSearchParams(location.search).get('page') || 'overview',false);\n})();",
  "  render(new URLSearchParams(location.search).get('page') || 'overview',false);\n" +
  "  window.swiftHaulCompanyNavigate = key => {\n" +
  "    if (!Object.prototype.hasOwnProperty.call(pages,key)) return false;\n" +
  "    render(key,true);\n    return true;\n  };\n})();",
  'Company section navigation bridge');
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

const css = [
'/* Company Admin Dispatch Control Centre: status lanes, independent of Driver UI. */',
'body[data-app="company"] #dispatches .dispatch-kanban{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}',
'body[data-app="company"] #dispatches .dispatch-lane{min-width:0;padding:12px;border:1px solid #354151;border-radius:14px;background:linear-gradient(155deg,#18212c,#111821)}',
'body[data-app="company"] #dispatches .dispatch-lane-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 11px;padding:0 0 10px;border-bottom:1px solid #344151;color:#edf2f7;font-size:12px}',
'body[data-app="company"] #dispatches .dispatch-lane-count{display:grid;place-items:center;min-width:25px;height:25px;padding:0 7px;border:1px solid #657487;border-radius:999px;background:#273443;color:#f2f5f8;font-size:10px}',
'body[data-app="company"] #dispatches .dispatch-lane-cards{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0}',
'body[data-app="company"] #dispatches .dispatch-lane-cards>.order{min-width:0;margin:0}',
'@media(max-width:760px){body[data-app="company"] #dispatches .dispatch-kanban{grid-template-columns:minmax(0,1fr)}}',
''
].join('\n');
fs.appendFileSync(path.join(root, 'company/company-section-pages.css'), css);
let companyHtml = read('company/index.html');
for (const [before,after] of [
  ['operations.js?v=company-dispatch-shell-20261213-v3','operations.js?v=company-dispatch-control-centre-20261213-v1'],
  ['company-section-pages.css?v=company-dispatch-workspace-redesign-20261213-v2','company-section-pages.css?v=company-dispatch-control-centre-20261213-v1'],
  ['section-pages.js?v=company-navigation-capture-20261213-v3','section-pages.js?v=company-section-navigation-fix-20261213-v1'],
  ['workspace-courier-nav.js?v=company-bottom-navigation-20261213-v1','workspace-courier-nav.js?v=company-bottom-navigation-20261213-v2']
]) {
  companyHtml = replaceOnce(companyHtml,before,after,'Company Admin cache-bust ' + before);
}
write('company/index.html',companyHtml);

console.log('Applied Company Admin direct section navigation and four-lane Dispatch Control Centre.');
