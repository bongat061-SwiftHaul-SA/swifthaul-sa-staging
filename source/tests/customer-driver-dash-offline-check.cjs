const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');
const customer = read('public/customer.html');
const serviceWorker = read('public/sw.js');
const offline = read('public/offline.html');
const offlineGame = read('public/driver-dash-offline.js');
const onlineGame = read('public/driver-dash.js');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const registration = customer.indexOf('navigator.serviceWorker.register("./sw.js",{scope:"./"})');
const firstRemoteScript = customer.indexOf('<script defer src="https://');
assert(registration >= 0 && registration < firstRemoteScript, 'Customer must register its offline shell before remote scripts and auth modules load.');
assert(customer.includes('if(navigator.onLine===false){window.location.replace("./offline.html");}'), 'Customer native/browser entry must open the cached offline Driver Dash screen immediately when the device reports no network.');
assert(customer.includes('window.Capacitor.isNativePlatform()') && customer.includes('https://swifthaul-sa.co.za/customer/icon.svg?connectivity-probe='), 'Customer native startup must verify internet access instead of relying only on navigator.onLine.');
assert(customer.includes('probeController.abort()'), 'Customer native connectivity probe must have a bounded timeout.');
assert(customer.includes('driver-dash.js?v='), 'Customer page must continue loading the full online Driver Dash game.');
assert(serviceWorker.includes('swifthaul-shell-brand-v1-3'), 'Customer service-worker cache version must change when offline assets are updated.');
for (const asset of ["'offline.html'", "'driver-dash.css'", "'driver-dash-offline.js'"]) {
  assert(serviceWorker.includes(asset), 'Customer offline cache must include ' + asset + '.');
}
assert(serviceWorker.includes("event.request.mode === 'navigate'") && serviceWorker.includes('caches.match(OFFLINE)'), 'Failed Customer navigation must fall back to the cached offline game page.');
assert(offline.includes('data-offline-game') && offline.includes('data-start'), 'Offline fallback must expose a playable Driver Dash canvas and Start control.');
assert(offline.includes('data-time>60</strong>') && offline.includes('60-second round'), 'Offline Driver Dash must match the online 60-second round length.');
assert(offline.includes('data-offline-status') && offline.includes('./customer.html'), 'Offline page must show connection state and link back to the Customer app.');
assert(offline.includes('Offline rounds and ads do not award account points'), 'Offline rounds must not award account rewards or ad points.');
assert(offlineGame.includes("window.addEventListener('online'") && offlineGame.includes("https://swifthaul-sa.co.za/customer/icon.svg?connectivity-probe="), 'Offline fallback must verify real internet access before reopening Customer.');
assert(offlineGame.includes('setInterval(()=>{if(navigator.onLine)') && offlineGame.includes('window.location.replace(\'./customer.html\')'), 'Customer reconnection must retry after a delayed or missed online event.');
assert(offlineGame.includes('if(frame>=60000)') && offlineGame.includes("timeEl.textContent='60'"), 'Offline Driver Dash must run for 60 seconds.');
assert(offlineGame.includes('localStorage.setItem') && offlineGame.includes('swifthaul-driver-dash-best'), 'Offline personal best must remain device-local.');
assert(!/supabase|AdMob|Paystack/i.test(offlineGame), 'Offline mini-game must not depend on reward, payment, ad or account APIs.');
assert(onlineGame.includes('offline rounds and offline ads do not award account points'), 'Online Driver Dash must continue to explain that offline rounds do not award account points.');
console.log('Customer offline Driver Dash, cache fallback, 60-second round and reconnect checks passed.');
