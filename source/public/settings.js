const themeSelect=document.getElementById('customer-theme-select');
const themeStorageKey='swifthaul.customer.theme';
function applyCustomerTheme(value, persist=false){
 const theme=['dark','light','system'].includes(value)?value:'dark';
 document.body.dataset.customerTheme=theme;
 if(themeSelect)themeSelect.value=theme;
 const meta=document.querySelector('meta[name="theme-color"]');
 const resolved=theme==='system'?(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):theme;
 if(meta)meta.content=resolved==='light'?'#f3f5f8':'#080a0e';
 if(persist){try{localStorage.setItem(themeStorageKey,theme);}catch{}}
}
let savedTheme='dark';
try{savedTheme=localStorage.getItem(themeStorageKey)||'dark';}catch{}
applyCustomerTheme(savedTheme);
themeSelect?.addEventListener('change',()=>applyCustomerTheme(themeSelect.value,true));
const status=document.getElementById('settings-status'),content=document.getElementById('settings-content'),profile=document.getElementById('profile-form'),picture=document.getElementById('profile-photo');
let epoch=0,photoURL=null,loaded=false;
const client=()=>window.swiftHaulSupabase;
function report(s){status.textContent=s;}
function authenticated(){return document.body.dataset.guestPreview!=='true'&&!document.getElementById('workspace').hidden&&!!client();}
function clear(){epoch++;loaded=false;content.hidden=true;document.querySelectorAll('#settings-content form').forEach(f=>f.reset());document.getElementById('bank-fields').disabled=true;picture.hidden=true;picture.removeAttribute('src');if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;report('');}
async function api(method='GET',body){if(!authenticated())throw Error('Sign in to manage customer settings.');const {data,error}=await client().functions.invoke('customer-settings',{method,...(body!==undefined?{body}:{})});if(error)throw Error(data?.error||error.message||'Unable to connect to customer settings.');if(data?.error)throw Error(data.error);return data||{};}
async function load(){if(!authenticated()){report('Sign in to manage customer settings.');return;}const version=++epoch;content.hidden=true;loaded=false;report('Loading your settings…');try{const result=await api('GET');if(version!==epoch)return;const data=result.profile||{};profile.reset();document.getElementById('bank-fields').disabled=true;for(const key of ['full_name','phone','details'])profile.elements[key].value=data[key]||'';document.getElementById('bank-summary').textContent=data.bank_last_four?((data.bank_name||'Saved bank account')+' · Account ending '+data.bank_last_four):'No banking details saved.';loaded=true;content.hidden=false;report('');if(marketingOptIn&&marketingStatus){try{const pref=await client().functions.invoke('email-marketing-preferences',{method:'POST',body:{action:'get'}});if(pref.error)throw pref.error;marketingOptIn.checked=!!pref.data?.preference?.subscribed;marketingStatus.textContent=pref.data?.preference?.subscribed?'You are subscribed to optional promotional emails.':'You are not subscribed to optional promotional emails.';}catch(e){marketingStatus.textContent='Email preference could not be loaded. '+(e.message||'');}}if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;picture.hidden=true;if(result.photo_url){picture.src=result.photo_url;picture.hidden=false;}document.dispatchEvent(new CustomEvent('customer-profile-updated',{detail:{photo_url:result.photo_url||'',name:profile.elements.full_name.value||''}}));}catch(e){if(version===epoch)report(e.message||'Unable to load customer settings.');}}
document.getElementById('load-settings').addEventListener('click',load);
const marketingSaveButton=document.getElementById('marketing-email-save');
const marketingOptIn=document.getElementById('marketing-email-opt-in');
const marketingStatus=document.getElementById('marketing-email-status');
if(marketingSaveButton&&marketingOptIn&&marketingStatus)marketingSaveButton.addEventListener('click',async()=>{marketingSaveButton.disabled=true;try{const {data,error}=await client().functions.invoke('email-marketing-preferences',{method:'POST',body:{action:'save',subscribed:marketingOptIn.checked}});if(error||data?.error)throw Error(data?.error||error?.message||'Unable to save preference.');marketingStatus.textContent=data.preference.subscribed?'Subscription saved. You will receive optional promotional emails.':'You are unsubscribed from optional promotional emails. Essential service messages remain active.';}catch(e){marketingStatus.textContent=e.message;}finally{marketingSaveButton.disabled=false;}});
profile.elements.replace_bank.addEventListener('change',()=>document.getElementById('bank-fields').disabled=!profile.elements.replace_bank.checked);
function action(form,handler){form.addEventListener('submit',async event=>{event.preventDefault();if(!loaded||!authenticated())return;const version=epoch,button=form.querySelector('[type=submit]');button.disabled=true;report('Saving…');try{await handler(version);}catch(e){if(version===epoch)report(e.message||'Unable to save. Please retry.');}finally{button.disabled=false;}});}
action(profile,async version=>{const data=Object.fromEntries(new FormData(profile));for(const key of ['bank_name','account_holder','account_number','branch_code'])data[key]=data[key]||'';data.replace_bank=profile.elements.replace_bank.checked;await api('PUT',data);if(version!==epoch)return;await load();report('Profile details saved securely.');});
action(document.getElementById('email-form'),async version=>{const f=document.getElementById('email-form');const {data}=await client().auth.getUser();const {error:reauth}=await client().auth.signInWithPassword({email:data.user.email,password:f.elements.password.value});if(reauth)throw reauth;const {error}=await client().auth.updateUser({email:f.elements.email.value.trim()});if(error)throw error;f.reset();if(version===epoch)report('Email change started. Check your inbox for confirmation.');});
action(document.getElementById('password-form'),async version=>{const f=document.getElementById('password-form');if(f.elements.password.value!==f.elements.confirmation.value)throw Error('Passwords must match.');const {data}=await client().auth.getUser();if(!data.user?.email)throw Error('Please sign in again before changing your password.');const {error:reauth}=await client().auth.signInWithPassword({email:data.user.email,password:f.elements.current_password.value});if(reauth)throw reauth;const {error}=await client().auth.updateUser({password:f.elements.password.value});if(error)throw error;if(version!==epoch)return;f.reset();report('Password updated.');});
action(document.getElementById('photo-form'),async version=>{const file=document.getElementById('photo-form').elements.photo.files[0];if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPEG, PNG or WebP smaller than 8 MB.');const bitmap=await createImageBitmap(file),scale=Math.min(1,800/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));if(!blob)throw Error('Unable to process this picture.');if(blob.size>2*1024*1024)throw Error('The resized picture is still larger than 2 MB. Choose a smaller image.');if(version!==epoch)return;const body=new FormData();body.append('photo',blob,'profile.jpg');const result=await api('POST',body);if(version!==epoch)return;document.getElementById('photo-form').reset();await load();if(result.photo_url){picture.src=result.photo_url;picture.hidden=false;}report('Profile picture uploaded.');});
action(document.getElementById('delete-profile-form'),async()=>{const value=document.getElementById('delete-profile-form').elements.confirmation.value;if(value!=='DELETE')throw Error('Type DELETE to confirm.');const result=await api('DELETE',{confirmation:value});report(result.message||'Account deletion request submitted for review.');});
document.addEventListener('account-ready',()=>{if(!loaded)load();});
document.addEventListener('account-cleared',clear);
document.addEventListener('guest-preview',()=>{clear();report('Guest preview: sign in to manage customer settings.');});

/* Keep the legacy two-column desktop account layout; use disclosure groups on mobile only. */
const customerSettingGroups=[...document.querySelectorAll('#settings-content .customer-setting-group')];
const customerSettingsBreakpoint=window.matchMedia('(min-width: 761px)');
function syncCustomerSettingGroups(){customerSettingGroups.forEach(group=>{group.open=customerSettingsBreakpoint.matches;});}
syncCustomerSettingGroups();
customerSettingsBreakpoint.addEventListener?.('change',syncCustomerSettingGroups);

const customerSystemTheme=window.matchMedia('(prefers-color-scheme: light)');
customerSystemTheme.addEventListener?.('change',()=>{if(document.body.dataset.customerTheme==='system')applyCustomerTheme('system');});
