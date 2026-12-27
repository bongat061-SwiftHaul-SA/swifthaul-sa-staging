import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
const URL="https://tagkbropgzthsbjlhyvz.supabase.co";
const KEY="sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892";
const REDIRECT="https://bongat061-swiftthaul-sa.github.io/swifthaul-sa-staging/support-reset-password.html";
const supabase=createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id);
let verifiedPasswordFlow=false,verifyingPasswordFlow=false;
function notice(message,success=false){$("notice").textContent=message;$("notice").classList.toggle("success",success);}
async function verifyAndShow(message){
 if(verifiedPasswordFlow||verifyingPasswordFlow)return;
 verifyingPasswordFlow=true;
 try{
  const {data,error}=await supabase.functions.invoke("support-agent-admin",{body:{action:"verify_password_setup"}});
  if(error||!data?.success)throw new Error(data?.message||error?.message||"This account is not authorised for SwiftHaul Human Support.");
  verifiedPasswordFlow=true;$("request-view").hidden=true;$("update-view").hidden=false;notice(message,true);
 }catch(err){notice(err.message);await supabase.auth.signOut();}
 finally{verifyingPasswordFlow=false;}
}
const params=new URLSearchParams(location.hash.slice(1));
const query=new URLSearchParams(location.search);
const flowType=params.get("type")||query.get("type");
if(params.get("error_description")||params.get("error"))notice((params.get("error_description")||params.get("error")).replace(/\+/g," "));
supabase.auth.onAuthStateChange((event,session)=>{
 if(session&&(event==="PASSWORD_RECOVERY"||((event==="SIGNED_IN")&&(flowType==="invite"||flowType==="recovery")))){
  window.setTimeout(()=>{void verifyAndShow(flowType==="invite"?"Invitation verified. Create your personal SwiftHaul Support password.":"Recovery link verified. Choose your new password.");},0);
 }
});
(async()=>{
 const code=query.get("code");
 if(code){
  const {data,error}=await supabase.auth.exchangeCodeForSession(code);
  if(error)notice(error.message);
  else if(data?.session){await verifyAndShow("Secure invitation or recovery link verified. Create your password.");}
 }else if(params.get("access_token")&&params.get("refresh_token")&&["recovery","invite"].includes(flowType)){
  const {data,error}=await supabase.auth.setSession({access_token:params.get("access_token"),refresh_token:params.get("refresh_token")});
  if(error)notice(error.message);
  else if(data?.session){await verifyAndShow(flowType==="invite"?"Invitation verified. Create your personal SwiftHaul Support password.":"Recovery link verified. Choose your new password.");}
 }
})();
$("request-form").addEventListener("submit",async e=>{
 e.preventDefault();const button=$("request-button");button.disabled=true;notice("Sending secure recovery email…");
 try{const {error}=await supabase.auth.resetPasswordForEmail($("email").value.trim(),{redirectTo:REDIRECT});if(error)throw error;notice("If the account exists, a recovery email has been sent. Open the newest email and follow its link.",true);}
 catch(err){notice(err.message);}finally{button.disabled=false;}
});
$("update-form").addEventListener("submit",async e=>{
 e.preventDefault();const password=$("password").value;
 if(!verifiedPasswordFlow){notice("Open the latest secure invitation or password-recovery link from your email first.");return;}
 if(password!==$("confirm").value){notice("The passwords do not match.");return;}
 if(password.length<10){notice("Use at least 10 characters.");return;}
 const button=$("update-button");button.disabled=true;notice("Saving your password…");
 try{
  const {data:sessionData,error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;
  if(!sessionData.session?.user?.email)throw new Error("Your secure link has expired. Ask the Company Admin to send a new invitation.");
  const {error}=await supabase.auth.updateUser({password});if(error)throw error;
  notice("Password created successfully. You can now sign in to your SwiftHaul Employee Workspace. If you have support-agent access, the Support Workspace is available from your employee dashboard.",true);
  $("update-form").hidden=true;await supabase.auth.signOut();
 }catch(err){notice(err.message);}finally{button.disabled=false;}
});
