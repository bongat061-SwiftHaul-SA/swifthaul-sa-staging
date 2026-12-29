import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
const URL="https://tagkbropgzthsbjlhyvz.supabase.co";
const KEY="sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892";
const supabase=createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id);
let verified=false,verifying=false;
function notice(message,success=false){$("notice").textContent=message;$("notice").classList.toggle("success",success);}
async function verifyInvitation(){
 if(verified||verifying)return;
 verifying=true;
 try{
  const {data,error}=await supabase.functions.invoke("support-agent-admin",{body:{action:"verify_password_setup"}});
  if(error||!data?.success||!data.employee)throw new Error(data?.message||error?.message||"This invitation is not linked to an active SwiftHaul employee record.");
  verified=true;$("activate-button").disabled=false;$("activate-button").textContent="Activate employee account";
  notice("Invitation verified. Create your personal employee password.",true);
 }catch(error){notice(error.message);await supabase.auth.signOut();}
 finally{verifying=false;}
}
const query=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1));
const flowType=fragment.get("type")||query.get("type");
if(fragment.get("error_description")||query.get("error_description"))notice((fragment.get("error_description")||query.get("error_description")).replace(/\+/g," "));
supabase.auth.onAuthStateChange((event,session)=>{
 if(session&&flowType==="invite"&&(event==="SIGNED_IN"||event==="INITIAL_SESSION"))setTimeout(()=>void verifyInvitation(),0);
});
(async()=>{
 const code=query.get("code");
 if(code){const {data,error}=await supabase.auth.exchangeCodeForSession(code);if(error)notice(error.message);else if(data?.session)await verifyInvitation();}
 else if(fragment.get("access_token")&&fragment.get("refresh_token")&&flowType==="invite"){
  const {data,error}=await supabase.auth.setSession({access_token:fragment.get("access_token"),refresh_token:fragment.get("refresh_token")});
  if(error)notice(error.message);else if(data?.session)await verifyInvitation();
 }else{
  const {data}=await supabase.auth.getSession();
  if(data?.session&&flowType==="invite")await verifyInvitation();
  else notice("Open the invitation link from the email sent by your SwiftHaul Company Admin.");
 }
})();
$("setup-form").addEventListener("submit",async event=>{
 event.preventDefault();
 if(!verified){notice("Your invitation must be verified before you can create a password.");return;}
 const password=$("password").value;
 if(password.length<10){notice("Use at least 10 characters.");return;}
 if(password!==$("confirm").value){notice("The passwords do not match.");return;}
 const button=$("activate-button");button.disabled=true;notice("Activating your employee account…");
 try{
  const {data:sessionData,error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;
  if(!sessionData.session?.user?.email)throw new Error("Your invitation has expired. Ask your Company Admin to send a new one.");
  const {error}=await supabase.auth.updateUser({password});if(error)throw error;
  $("setup-view").classList.add("hidden");$("complete-view").classList.remove("hidden");
  notice("Employee account activated successfully.",true);
  await supabase.auth.signOut();
 }catch(error){notice(error.message);button.disabled=false;}
});
