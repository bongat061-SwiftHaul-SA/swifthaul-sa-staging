import { Capacitor } from '@capacitor/core';
import { AdMob, AdmobConsentStatus, BannerAdPluginEvents, BannerAdPosition, BannerAdSize } from '@capacitor-community/admob';
const PRODUCTION_REWARDED_UNIT='ca-app-pub-3147406245010207/3903796306';
const GOOGLE_TEST_REWARDED_UNIT='ca-app-pub-3940256099942544/5224354917';
const PRODUCTION_REWARDED_INTERSTITIAL_UNIT='ca-app-pub-3147406245010207/6387479095';
const GOOGLE_TEST_REWARDED_INTERSTITIAL_UNIT='ca-app-pub-3940256099942544/5354046379';
const PRODUCTION_BANNER_UNIT='ca-app-pub-3147406245010207/4727978728';
const CUSTOMER_BANNER_UNIT='ca-app-pub-3147406245010207/8704741976';
const GOOGLE_TEST_BANNER_UNIT='ca-app-pub-3940256099942544/6300978111';
const TEST_BUILD=__SWIFTHAUL_AD_TEST_MODE__;
let adsReady=false, initializing=null, active=false, bannerDismissed=false, bannerHeight=0, bannerClose=null, bannerShown=false, bannerListener=null;
const nativeAndroid=()=>Capacitor.isNativePlatform()&&Capacitor.getPlatform()==='android';
const setStatus=(node,message)=>{if(node)node.textContent=message;};
const AD_AUDIO_MUTED_KEY='swifthaul-driver-dash-ad-sound-muted-v1';
function readAdAudioMuted(){
 try{return localStorage.getItem(AD_AUDIO_MUTED_KEY)==='true'}catch{return false;}
}
async function applyAdAudioPreference(){
 if(!adsReady)return;
 const muted=readAdAudioMuted();
 await AdMob.setApplicationMuted({muted});
 await AdMob.setApplicationVolume({volume:muted?0:1});
}
document.addEventListener('swifthaul:ad-audio-preference-change',event=>{
 const muted=Boolean(event.detail?.muted);
 try{localStorage.setItem(AD_AUDIO_MUTED_KEY,String(muted))}catch{}
 void applyAdAudioPreference().catch(error=>console.warn('Ad audio preference could not be applied:',error));
});
async function initializeAds(){
 if(!nativeAndroid())throw new Error('Rewarded ads are available in the Android app only.');
 if(adsReady)return true;
 if(initializing)return initializing;
 initializing=(async()=>{
  let consent=await AdMob.requestConsentInfo();
  if(consent.isConsentFormAvailable&&consent.status===AdmobConsentStatus.REQUIRED)consent=await AdMob.showConsentForm();
  if(!consent.canRequestAds)throw new Error('Ad consent is required before ads can be loaded.');
  await AdMob.initialize();adsReady=true;
  await applyAdAudioPreference().catch(error=>console.warn('Ad audio preference could not be applied:',error));
  return true;
 })();
 try{return await initializing;}finally{initializing=null;}
}
async function invoke(action,payload={}){
 const client=window.swiftHaulSupabase;
 if(!client||document.body.dataset.authState!=='authenticated'||document.body.dataset.guestPreview==='true')throw new Error('Sign in to your customer account before earning Dash points.');
 const {data,error}=await client.functions.invoke('customer-dash-rewards',{method:'POST',body:{action,...payload}});
 if(error)throw error;if(data?.error)throw new Error(data.error);return data;
}
async function refreshDailyCounter(counterNode){
 try{const result=await invoke('ad_reward_daily_status');setStatus(counterNode,`${result.used_today} of 3 ads used today · ${result.remaining_today} remaining · ${result.points_earned_today} Game Boost Points earned from ads`);return result;}catch(error){setStatus(counterNode,'Daily ad count will appear after you sign in and reconnect.');return null;}
}
async function verifyReward(sessionId,statusNode,button,counterNode){
 const deadline=Date.now()+45000;
 while(Date.now()<deadline){
  const result=await invoke('check_ad_reward',{session_id:sessionId});
  if(result.credited){setStatus(statusNode,'Verified! 300 Game Boost Points have been added to your Game Boost balance.');button.disabled=false;button.textContent='Watch another ad · Earn 300 Game Boost Points';document.dispatchEvent(new CustomEvent('swifthaul:refresh-dash-rewards'));await refreshDailyCounter(counterNode);return true;}
  if(result.status==='expired'||result.status==='rejected')throw new Error('The reward could not be verified. No points were added.');
  await new Promise(resolve=>setTimeout(resolve,2000));
 }
 setStatus(statusNode,'Your ad finished. Google is still confirming the reward; check Dash Rewards again shortly.');
 button.disabled=false;button.textContent='Check reward status';button.dataset.sessionId=sessionId;return false;
}
async function watchReward(button,statusNode,counterNode,options={}){
 const adFormat=options.format==='rewarded-interstitial'?'rewarded-interstitial':'rewarded-video';
 const productionUnit=adFormat==='rewarded-interstitial'?PRODUCTION_REWARDED_INTERSTITIAL_UNIT:PRODUCTION_REWARDED_UNIT;
 const testUnit=adFormat==='rewarded-interstitial'?GOOGLE_TEST_REWARDED_INTERSTITIAL_UNIT:GOOGLE_TEST_REWARDED_UNIT;
 if(active)return;active=true;button.disabled=true;
 try{
  setStatus(statusNode,'Checking ad consent and preparing your optional rewarded ad…');await initializeAds();
  let sessionId=null;
  if(!TEST_BUILD){const session=await invoke('start_ad_reward',{ad_unit_id:productionUnit});sessionId=session.session_id||session.ad_reward_session_id;setStatus(counterNode,`${Number(session.used_today||0)+1} of 3 ads used today · ${Math.max(0,2-Number(session.used_today||0))} remaining after this ad is verified`);if(!sessionId)throw new Error('The reward session could not be created. Please try again.');}
  try{
   const adOptions={adId:TEST_BUILD?testUnit:productionUnit,isTesting:TEST_BUILD,immersiveMode:true,...(sessionId?{ssv:{customData:sessionId}}:{})};
   if(adFormat==='rewarded-interstitial')await AdMob.prepareRewardInterstitialAd(adOptions);else await AdMob.prepareRewardVideoAd(adOptions);
   const reward=adFormat==='rewarded-interstitial'?await AdMob.showRewardInterstitialAd():await AdMob.showRewardVideoAd();if(!reward)throw new Error('The ad did not return a completed reward.');
   if(TEST_BUILD){setStatus(statusNode,'Test ad completed successfully. Preview builds do not credit points; verified production ads award 300 Game Boost Points.');button.textContent='Watch test ad again';button.disabled=false;}
   else{setStatus(statusNode,'Ad completed. Waiting for Google’s secure reward verification…');await verifyReward(sessionId,statusNode,button,counterNode);}
  }catch(error){
   if(sessionId)await invoke('cancel_ad_reward',{session_id:sessionId}).catch(()=>{});
   const message=String(error?.code||error?.message||error);
   setStatus(statusNode,message.includes('REWARDED_AD_CANCELLED')?'Ad closed before completion. No points were awarded, and the daily ad slot has been released.':'Ad unavailable: '+message+'. Your Dash game remains playable.');
   await refreshDailyCounter(counterNode);
   button.disabled=false;
  }
 }catch(error){setStatus(statusNode,error?.message||'Rewarded ads are temporarily unavailable.');button.disabled=false;}
 finally{active=false;}
}
let customerBannerShown=false,customerBannerDismissed=false,customerBannerClose=null,bannerSlotOwner=null,bannerSlotRequestId=0,customerBannerRequestId=0;
function customerBannerEligible(){
 if(!nativeAndroid()||customerBannerDismissed||document.body.dataset.authState!=="authenticated"||document.body.dataset.customerPage!=="home"||document.body.dataset.guestPreview==="true"||document.body.dataset.dashGameActive==="true"||document.body.dataset.dashGameVisible==="true")return false;
 if(document.querySelector('dialog[open],[role="dialog"]:not([hidden])'))return false;
 const active=[...(document.querySelectorAll('#ordersContainer > .order'))].some(card=>card.dataset.deliveryPaid==="true"&&["accepted","picked_up","in_transit"].includes(card.dataset.deliveryStatus));
 return !active;
}
function releaseBannerSlot(owner,requestId){
 if(bannerSlotOwner!==owner||bannerSlotRequestId!==requestId)return false;
 bannerSlotOwner=null;bannerSlotRequestId=0;return true;
}
async function showCustomerBanner(){
 if(!customerBannerEligible()||customerBannerShown||bannerSlotOwner)return;
 bannerSlotOwner='customer';
 const requestId=++customerBannerRequestId;
 bannerSlotRequestId=requestId;
 const requestStillEligible=()=>requestId===customerBannerRequestId&&customerBannerEligible()&&bannerSlotOwner==='customer'&&bannerSlotRequestId===requestId;
 const releaseStaleRequest=()=>{
  if(!releaseBannerSlot('customer',requestId))return;
  if(document.body.dataset.dashGameVisible==='true')void resumeDashBanner();
  else if(customerBannerEligible())syncCustomerBanner();
 };
 try{
  await initializeAds();
  if(!requestStillEligible()){releaseStaleRequest();return;}
  if(!bannerListener)bannerListener=await AdMob.addListener(BannerAdPluginEvents.SizeChanged,size=>{bannerHeight=Number(size?.height||0);if(bannerClose)bannerClose.style.bottom=(bannerHeight+6)+"px";if(customerBannerClose)customerBannerClose.style.bottom=(bannerHeight+6)+"px";});
  if(!requestStillEligible()){releaseStaleRequest();return;}
  await AdMob.showBanner({adId:TEST_BUILD?GOOGLE_TEST_BANNER_UNIT:CUSTOMER_BANNER_UNIT,adSize:BannerAdSize.ADAPTIVE_BANNER,position:BannerAdPosition.BOTTOM_CENTER,margin:0,isTesting:TEST_BUILD});
  if(!requestStillEligible()){
   if(bannerSlotOwner==='customer'&&bannerSlotRequestId===requestId)await AdMob.hideBanner().catch(()=>{});
   releaseStaleRequest();return;
  }
  customerBannerShown=true;bannerShown=true;
  if(!customerBannerClose){
   customerBannerClose=document.createElement("button");customerBannerClose.type="button";customerBannerClose.textContent="×";customerBannerClose.setAttribute("aria-label","Close Customer homepage advertisement");customerBannerClose.title="Close advertisement";customerBannerClose.style.cssText="position:fixed;z-index:10040;right:8px;bottom:70px;width:30px;height:30px;border:1px solid #7b8794;border-radius:50%;background:#202a35;color:#fff;font-size:22px;line-height:1;box-shadow:0 2px 8px #0008";
   customerBannerClose.addEventListener("click",async()=>{
    customerBannerDismissed=true;customerBannerShown=false;bannerShown=false;
    await AdMob.removeBanner().catch(()=>{});
    releaseBannerSlot('customer',requestId);
    customerBannerClose?.remove();customerBannerClose=null;
    if(document.body.dataset.dashGameVisible==='true')void resumeDashBanner();
   });
   document.body.append(customerBannerClose);
  }else customerBannerClose.hidden=false;
 }catch(error){
  console.warn("Customer homepage banner unavailable:",error);
  customerBannerShown=false;bannerShown=false;
  if(releaseBannerSlot('customer',requestId)&&document.body.dataset.dashGameVisible==='true')void resumeDashBanner();
 }
}
async function hideCustomerBanner(){
 customerBannerRequestId++;
 if(!nativeAndroid()||bannerSlotOwner!=='customer')return;
 const requestId=bannerSlotRequestId;
 if(customerBannerShown){
  await AdMob.hideBanner().catch(()=>{});
  customerBannerShown=false;bannerShown=false;
  releaseBannerSlot('customer',requestId);
 }
 // A pending show keeps ownership until its own continuation settles. This prevents
 // a second surface from racing the single native AdMob banner slot.
 if(customerBannerClose)customerBannerClose.hidden=true;
 if(bannerSlotOwner===null){
  if(document.body.dataset.dashGameVisible==='true')void resumeDashBanner();
  else if(customerBannerEligible())syncCustomerBanner();
 }
}
function syncCustomerBanner(){
 if(customerBannerEligible())void showCustomerBanner();else void hideCustomerBanner();
}
function observeCustomerBanner(){
 document.addEventListener("swifthaul:page-change",event=>{if(event.detail?.app==="customer")syncCustomerBanner();});
 document.addEventListener("account-ready",syncCustomerBanner);document.addEventListener("account-cleared",hideCustomerBanner);
 document.addEventListener("swifthaul:dash-game-state",event=>{if(event.detail?.active===true)void hideCustomerBanner();else syncCustomerBanner();});
 const orders=document.getElementById("ordersContainer");if(orders)new MutationObserver(syncCustomerBanner).observe(orders,{childList:true,subtree:true,attributes:true,attributeFilter:["data-delivery-status","data-delivery-paid"]});
 new MutationObserver(syncCustomerBanner).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["open","hidden"]});
 document.addEventListener("swifthaul:payment-dialog-open",hideCustomerBanner);
 document.addEventListener("swifthaul:payment-dialog-close",syncCustomerBanner);
 syncCustomerBanner();
}
let dashBannerRequestId=0;
async function showDashBanner(){
 if(!nativeAndroid()||bannerDismissed||bannerShown||customerBannerShown||bannerSlotOwner||document.body.dataset.dashGameActive==='true'||document.body.dataset.dashGameVisible!=='true')return;
 bannerSlotOwner='dash';
 const requestId=++dashBannerRequestId;
 bannerSlotRequestId=requestId;
 const requestStillEligible=()=>requestId===dashBannerRequestId&&document.body.dataset.dashGameVisible==='true'&&document.body.dataset.dashGameActive!=='true'&&bannerSlotOwner==='dash'&&bannerSlotRequestId===requestId&&!bannerDismissed;
 const releaseStaleRequest=()=>{
  if(!releaseBannerSlot('dash',requestId))return;
  if(customerBannerEligible())syncCustomerBanner();
 };
 try{
  await initializeAds();
  if(!requestStillEligible()){releaseStaleRequest();return;}
  if(!bannerListener)bannerListener=await AdMob.addListener(BannerAdPluginEvents.SizeChanged,size=>{bannerHeight=Number(size?.height||0);if(bannerClose)bannerClose.style.bottom=(bannerHeight+6)+'px';});
  if(!requestStillEligible()){releaseStaleRequest();return;}
  await AdMob.showBanner({adId:TEST_BUILD?GOOGLE_TEST_BANNER_UNIT:PRODUCTION_BANNER_UNIT,adSize:BannerAdSize.ADAPTIVE_BANNER,position:BannerAdPosition.BOTTOM_CENTER,margin:0,isTesting:TEST_BUILD});
  if(!requestStillEligible()){
   if(bannerSlotOwner==='dash'&&bannerSlotRequestId===requestId)await AdMob.hideBanner().catch(()=>{});
   releaseStaleRequest();return;
  }
  bannerShown=true;
  if(!bannerClose){
   bannerClose=document.createElement('button');bannerClose.type='button';bannerClose.textContent='×';bannerClose.setAttribute('aria-label','Close banner ad');bannerClose.title='Close banner ad';
   bannerClose.style.cssText='position:fixed;z-index:10040;right:8px;bottom:70px;width:30px;height:30px;border:1px solid #7b8794;border-radius:50%;background:#202a35;color:#fff;font-size:22px;line-height:1;box-shadow:0 2px 8px #0008';
   bannerClose.addEventListener('click',async()=>{
    bannerDismissed=true;bannerShown=false;
    await AdMob.removeBanner().catch(()=>{});
    releaseBannerSlot('dash',requestId);
    bannerClose?.remove();bannerClose=null;
    if(customerBannerEligible())syncCustomerBanner();
   });
   document.body.append(bannerClose);
  }
 }catch(error){
  if(releaseBannerSlot('dash',requestId)&&customerBannerEligible())syncCustomerBanner();
  setStatus(document.querySelector('[data-ad-reward-counter]'),'Banner ad unavailable. Driver Dash remains playable.');
 }
}
async function hideDashBanner(){
 dashBannerRequestId++;
 if(!nativeAndroid()||bannerSlotOwner!=='dash')return;
 const requestId=bannerSlotRequestId;
 if(bannerShown){
  await AdMob.hideBanner().catch(()=>{});
  bannerShown=false;
  releaseBannerSlot('dash',requestId);
 }
 if(bannerClose)bannerClose.hidden=true;
 if(bannerSlotOwner===null&&customerBannerEligible())syncCustomerBanner();
}
async function resumeDashBanner(){
 if(!nativeAndroid()||bannerDismissed||document.body.dataset.dashGameActive==='true')return;
 if(bannerShown){await AdMob.resumeBanner().catch(()=>{});if(bannerClose)bannerClose.hidden=false;return;}
 await showDashBanner();
}
function observeDashBanner(){
 document.addEventListener('swifthaul:dash-game-state',event=>{
  const playing=event.detail?.active===true,visible=event.detail?.visible===true;document.body.dataset.dashGameActive=String(playing);document.body.dataset.dashGameVisible=String(visible);
  if(playing||!visible){void hideDashBanner();syncCustomerBanner();}else{void hideCustomerBanner();void resumeDashBanner();}
 });
}
let placementOpen=false, placementQueue=[];
function placementPrompt(options){
 const {format,title,copy,countdown=0}=options;
 if(!nativeAndroid())return;
 if(placementOpen){placementQueue.push(options);return;}
 placementOpen=true;
 const panel=document.querySelector('[data-dash-rewards]');
 const counter=panel?.querySelector('[data-ad-reward-counter]')||document.createElement('p');
 const modal=document.createElement('section');modal.dataset.dashAdPlacementPrompt='true';
 modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label',title);
 modal.style.cssText='position:fixed;inset:0;z-index:11000;display:grid;place-items:center;padding:18px;background:rgba(5,10,16,.82);';
 const card=document.createElement('div');card.style.cssText='width:min(100%,420px);padding:22px;border:1px solid #aeb6c0;border-radius:20px;background:#1c2732;color:#fff;display:grid;gap:12px;box-shadow:0 18px 60px #0009';
 const heading=document.createElement('h3');heading.textContent=title;heading.style.margin='0';
 const description=document.createElement('p');description.textContent=TEST_BUILD?'Preview test only: this Google test ad checks that the placement works. Test ads do not add Dash Rewards points.':copy;description.style.cssText='margin:0;opacity:.88';
 const timer=document.createElement('p');timer.setAttribute('aria-live','polite');timer.style.cssText='margin:0;font-weight:800;text-align:center;font-size:1.05rem';
 const actions=document.createElement('div');actions.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:8px';
 const watch=document.createElement('button');watch.type='button';watch.textContent=TEST_BUILD?'Watch test ad':'Watch full ad · Earn 300 Game Boost Points';watch.style.cssText='grid-column:1/-1;border:0;border-radius:12px;padding:13px;font-weight:800;background:linear-gradient(135deg,#d9dde2,#9ba3ad);color:#111';
 const skip=document.createElement('button');skip.type='button';skip.textContent='Skip';skip.style.cssText='grid-column:1/-1;border:1px solid #87919d;border-radius:12px;padding:11px;background:transparent;color:#fff';
 const status=document.createElement('p');status.setAttribute('role','status');status.style.cssText='margin:0;font-size:.84rem;opacity:.85';
 let promptTimer=null;
 const closePrompt=()=>{if(promptTimer)clearInterval(promptTimer);modal.remove();placementOpen=false;const next=placementQueue.shift();if(next)setTimeout(()=>placementPrompt(next),0);};
 watch.addEventListener('click',async()=>{if(promptTimer)clearInterval(promptTimer);watch.disabled=true;skip.disabled=true;await watchReward(watch,status,counter,{format});if(status.textContent.startsWith('Verified!')||status.textContent.startsWith('Test ad completed successfully'))closePrompt();else skip.disabled=false;});
 skip.addEventListener('click',closePrompt);
 actions.append(watch,skip);card.append(heading,description,timer,actions,status);modal.append(card);document.body.append(modal);
 if(countdown>0){let remaining=countdown;timer.textContent='You can skip · '+remaining+' seconds';promptTimer=setInterval(()=>{remaining-=1;if(!modal.isConnected){clearInterval(promptTimer);return;}timer.textContent=remaining>0?'You can skip · '+remaining+' seconds':'This optional offer has ended';if(remaining<=0){clearInterval(promptTimer);closePrompt();}},1000);}
 else timer.textContent='Optional · You can skip and continue playing';
 skip.focus();
}
function observeDashRewardPlacements(){
 document.addEventListener('swifthaul:dash-round-end',()=>placementPrompt({
  eventName:'round-end',format:'rewarded-video',title:'Round complete!',
  copy:'Watch a complete rewarded video to earn 300 Game Boost Points. Skipping is always fine.'
 }));
 document.addEventListener('swifthaul:dash-milestone-reward',()=>placementPrompt({
  eventName:'milestone-streak',format:'rewarded-interstitial',title:'Bonus Dash Rewards',
  copy:'You reached a milestone or daily streak. Choose to watch the optional rewarded ad for 300 Game Boost Points, or skip.',
  countdown:10
 }));
}

function observeRewards(){observeCustomerBanner();observeDashBanner();observeDashRewardPlacements();const refreshCounter=()=>{const panel=document.querySelector('[data-dash-rewards]');const counter=panel?.querySelector('[data-ad-reward-counter]');if(counter&&!counter.dataset.loaded){counter.dataset.loaded='true';refreshDailyCounter(counter);}};const observer=new MutationObserver(refreshCounter);observer.observe(document.body,{childList:true,subtree:true});refreshCounter();}
if(nativeAndroid()){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observeRewards,{once:true});else observeRewards();}
