(() => {
  let button=null, testButton=null, status=null, busy=false;
  const nativeApp=()=>!!(window.Capacitor?.isNativePlatform?.()&&window.swiftHaulNativePush);
  const supported=()=>nativeApp()||(('serviceWorker' in navigator)&&('PushManager' in window)&&('Notification' in window));
  let nativeToken=null,nativeListenersReady=false,nativeRegistrationStarted=false;
  const nativeAppId=()=>({customer:'za.co.swifthaul.customer',driver:'za.co.swifthaul.driver',company:'za.co.swifthaul.company'}[document.body?.dataset.app||'customer']);
  const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
  const encodeKey=value=>{
    const padding='='.repeat((4-value.length%4)%4);
    const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
  };
  const client=()=>window.swiftHaulSupabase;
  async function invoke(body){
    const api=client();
    if(!api)throw new Error('Your secure session is not ready. Please reload.');
    const {data,error}=await api.functions.invoke('push-notifications',{body});
    if(error||data?.error)throw new Error(data?.error||error?.message||'Push notification setup failed.');
    return data;
  }
  async function enableNativePush(){
    if(nativeRegistrationStarted)return;
    nativeRegistrationStarted=true;
    const plugin=window.swiftHaulNativePush;
    if(!plugin)throw new Error('Native notification service is not available in this build. Install the latest SwiftHaul APK.');
    let permission=await plugin.checkPermissions();
    if(permission.receive==='prompt'||permission.receive==='prompt-with-rationale')permission=await plugin.requestPermissions();
    if(permission.receive!=='granted'){nativeRegistrationStarted=false;throw new Error('Notifications are not permitted. Enable them in Android Settings for SwiftHaul.');}
    if(!nativeListenersReady){
      await plugin.addListener('registration',async result=>{
        nativeToken=String(result?.value||'');if(!nativeToken)return;try{localStorage.setItem('swifthaul-fcm-token',nativeToken);}catch{}
        try{await invoke({action:'register',token:nativeToken,app_id:nativeAppId(),platform:'android'});if(button)button.textContent='Delivery alerts enabled';if(testButton)testButton.hidden=false;if(status)status.textContent='This SwiftHaul app is registered for Android delivery notifications.';}
        catch(error){if(status)status.textContent=error.message||'Could not save this device registration.';}
      });
      await plugin.addListener('registrationError',error=>{nativeRegistrationStarted=false;if(status)status.textContent=error?.error||'Android notification registration failed.';});
      await plugin.addListener('pushNotificationReceived',n=>showForegroundAlert({title:n?.title,body:n?.body,url:n?.data?.url||'./'}));
      await plugin.addListener('pushNotificationActionPerformed',event=>{const target=new URL(String(event?.notification?.data?.url||'./'),location.href);if(target.origin===location.origin)location.assign(target.toString());});
      nativeListenersReady=true;
    }
    try{await plugin.register();if(button)button.textContent='Registering delivery alerts…';if(status)status.textContent='Android is registering this device for delivery notifications.';}
    catch(error){nativeRegistrationStarted=false;throw error;}
  }
  window.swiftHaulPrepareAccountSignOut=async()=>{
    if(!nativeApp())return;
    let token=nativeToken;try{token=token||localStorage.getItem('swifthaul-fcm-token');}catch{}
    if(!token)return;
    await invoke({action:'unregister',token,app_id:nativeAppId()});
    try{localStorage.removeItem('swifthaul-fcm-token');}catch{}
    nativeToken=null;nativeRegistrationStarted=false;
    if(button)button.textContent='Enable alerts';if(testButton)testButton.hidden=true;
  }
  function mount(){
    if(document.body.dataset.guestPreview==='true'||!supported())return;
    const account=document.body;
    if(!button){
      const panel=document.createElement('section');
      panel.className='push-alert-settings';
      panel.setAttribute('aria-labelledby','push-alert-settings-title');
      panel.style.cssText='display:none!important';
      const heading=document.createElement('h3');
      heading.id='push-alert-settings-title';
      heading.textContent='Delivery notifications';
      heading.style.cssText='margin:0;font-size:15px;font-weight:800';
      const description=document.createElement('p');
      description.textContent='Manage delivery alerts on this device. Alerts can arrive while SwiftHaul is in the background, subject to browser and device settings.';
      description.style.cssText='margin:0;font-size:12px;line-height:1.6;color:var(--muted,#87919c)';
      const actions=document.createElement('div');
      actions.style.cssText='display:flex;gap:9px;flex-wrap:wrap';
      button=document.createElement('button');
      button.type='button';button.className='quiet push-alert-toggle';
      button.textContent='Enable alerts';
      button.addEventListener('click',enable);
      testButton=document.createElement('button');
      testButton.type='button';testButton.className='quiet push-alert-test';
      testButton.textContent='Send test alert';
      testButton.addEventListener('click',sendTest);
      status=document.createElement('p');status.className='push-alert-status';
      status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      status.style.cssText='margin:0;font-size:12px;line-height:1.6';
      actions.append(button,testButton);
      panel.append(heading,description,actions,status);
      account.append(panel);
    }
    button.hidden=false;
    if(nativeApp()){
      testButton.hidden=!nativeToken;
      button.textContent=nativeToken?'Delivery alerts enabled':'Enable alerts';
      if(status&&!nativeToken)status.textContent='Enable Android notifications to receive booking and delivery updates.';
      if(!nativeRegistrationStarted&&!nativeToken)window.swiftHaulNativePush.checkPermissions().then(permission=>{if(permission.receive==='granted')enableNativePush().catch(error=>{if(status)status.textContent=error.message||'Could not register Android notifications.';});}).catch(()=>{});
      return;
    }
    testButton.hidden=Notification.permission!=='granted';
    if(Notification.permission==='granted'){
      button.textContent='Delivery alerts permitted';
      status.textContent='Notification permission is allowed. Tap Enable alerts to register this account on this device, then send a test alert.';
    }else{
      button.textContent='Enable alerts';
      if(Notification.permission==='denied')status.textContent='Notifications are blocked in browser settings. Allow them there, then return here.';
    }
    if(/iPhone|iPad|iPod/i.test(navigator.userAgent)&&!standalone()){
      button.title='On iPhone or iPad, add SwiftHaul to your Home Screen before enabling web push.';
    }
  }
  async function enable(){
    if(busy||!button)return;busy=true;button.disabled=true;
    try{
      if(nativeApp())await enableNativePush();
      else{
        if(/iPhone|iPad|iPod/i.test(navigator.userAgent)&&!standalone())throw new Error('On iPhone/iPad, first use Share → Add to Home Screen, then open SwiftHaul from that icon.');
        const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Notifications are blocked. Allow notifications in your browser settings to continue.');
        const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});await navigator.serviceWorker.ready;
        const config=await invoke({action:'public_key'});const existing=await registration.pushManager.getSubscription();
        const subscription=existing||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:encodeKey(config.public_key)});
        await invoke({action:'subscribe',subscription:subscription.toJSON()});button.textContent='Delivery alerts enabled';if(testButton)testButton.hidden=false;
        if(status)status.textContent='You can receive delivery updates while SwiftHaul is closed, subject to browser and device settings.';
      }
    }catch(error){if(status)status.textContent=error.message||'Could not enable notifications.';else button.title=error.message||'Could not enable notifications.';}
    finally{busy=false;button.disabled=false;}
  }
  async function sendTest(){
    if(busy||!testButton)return;busy=true;testButton.disabled=true;
    try{const result=await invoke(nativeApp()?{action:'test',app_id:nativeAppId()}:{action:'test'});if(!result.sent)throw new Error('No active notification registration was found for this account.');if(status)status.textContent='Test alert sent. Check your Android notification shade.';}
    catch(error){if(status)status.textContent=error.message||'Could not send the test alert.';}
    finally{busy=false;testButton.disabled=false;}
  }
  function showForegroundAlert(payload){
    if(!payload||!payload.title)return;
    let banner=document.getElementById('swifthaul-push-alert');
    if(!banner){
      banner=document.createElement('section');banner.id='swifthaul-push-alert';banner.setAttribute('role','status');
      banner.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);left:12px;right:12px;z-index:1205;max-width:620px;margin:0 auto;padding:14px 16px;border:1px solid #c4cbd3;border-radius:14px;background:#151b23;color:#fff;box-shadow:0 12px 32px rgba(0,0,0,.32);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center';
      const open=document.createElement('button');open.type='button';open.dataset.pushOpen='true';open.style.cssText='text-align:left;color:inherit;background:transparent;border:0;padding:0;min-width:0';
      const title=document.createElement('strong');title.dataset.pushTitle='true';title.style.cssText='display:block;font-weight:700';
      const body=document.createElement('span');body.dataset.pushBody='true';body.style.cssText='display:block;margin-top:4px;font-size:13px;line-height:1.4;color:#d9dde3';
      open.append(title,body);
      const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Dismiss notification');close.style.cssText='border:0;background:transparent;color:#fff;font-size:24px;padding:4px 8px';
      close.addEventListener('click',()=>banner.remove());banner.append(open,close);document.body.append(banner);
    }
    banner.querySelector('[data-push-title]').textContent=String(payload.title).slice(0,100);
    banner.querySelector('[data-push-body]').textContent=String(payload.body||'').slice(0,240);
    banner.querySelector('[data-push-open]').onclick=()=>{const target=new URL(String(payload.url||'./'),location.href);location.assign(target.toString());};
  }
  window.swiftHaulShowForegroundAlert=showForegroundAlert;
  if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{if(event.data?.type==='swifthaul:push-notification')showForegroundAlert(event.data.payload||{});});
  document.addEventListener('account-ready',mount);
  document.addEventListener('account-cleared',async()=>{
    if(button)button.hidden=true;if(testButton)testButton.hidden=true;
    if(nativeApp()){nativeToken=null;nativeRegistrationStarted=false;return;}
    try{const registration=await navigator.serviceWorker.getRegistration('./');const subscription=await registration?.pushManager?.getSubscription();if(subscription)await subscription.unsubscribe();}catch{}
  });
})();
