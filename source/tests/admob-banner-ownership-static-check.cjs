const fs=require("node:fs");
const assert=require("node:assert/strict");
const source=fs.readFileSync("public/admob-native-entry.js","utf8");
assert.match(source,/bannerSlotRequestId=0/,"The shared banner slot must identify the request that owns it.");
assert.match(source,/function releaseBannerSlot\(owner,requestId\)/,"A stale async request must not release another request's banner slot.");
assert.match(source,/bannerSlotOwner!==owner\|\|bannerSlotRequestId!==requestId/,"Slot release must verify both owner and request identity.");
assert.match(source,/A pending show keeps ownership until its own continuation settles/,"Pending AdMob calls must retain the single shared banner slot.");
assert.match(source,/const releaseStaleRequest=\(\)=>\{/,"Both banner surfaces must clean up their own stale request.");
assert.match(source,/if\(bannerSlotOwner==='customer'&&bannerSlotRequestId===requestId\)await AdMob\.hideBanner\(\)/,"A stale Customer show may only hide the banner while it still owns the slot.");
assert.match(source,/if\(bannerSlotOwner==='dash'&&bannerSlotRequestId===requestId\)await AdMob\.hideBanner\(\)/,"A stale Dash show may only hide the banner while it still owns the slot.");
assert.match(source,/if\(bannerSlotOwner===null&&customerBannerEligible\(\)\)syncCustomerBanner\(\)/,"Releasing a pending Dash request must resync an eligible Customer banner.");
assert.match(source,/if\(bannerSlotOwner===null&&document\.body\.dataset\.dashGameVisible==='true'\)void resumeDashBanner\(\)/,"Releasing a pending Customer request must resync a visible Dash banner.");
console.log("AdMob shared banner ownership static checks passed.");

assert.ok(source.includes("else if(customerBannerEligible())syncCustomerBanner()"),"Closing a payment dialog during banner suppression must restore an eligible Customer banner.");
