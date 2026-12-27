import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")??"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
const PUBLIC=Deno.env.get("SUPABASE_ANON_KEY")??"";
const ORIGINS=new Set(["https://swifthaul-sa.co.za","https://www.swifthaul-sa.co.za","https://bongat061-swiftthaul-sa.github.io","https://localhost"]);
function json(status:number,body:Record<string,unknown>,origin:string|null){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":origin&&ORIGINS.has(origin)?origin:"https://swifthaul-sa.co.za","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});}
async function db(path:string,method="GET",body?:unknown){
 const r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{method,headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();let data:any=null;try{data=raw?JSON.parse(raw):null;}catch{}
 if(!r.ok)throw new Error(data?.message||"Employee workspace database request failed ("+r.status+").");return data;
}
async function signedUser(req:Request){
 const auth=req.headers.get("Authorization")||"";if(!auth.startsWith("Bearer ")||!PUBLIC)throw new Error("Sign in to your SwiftHaul employee account.");
 const r=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:PUBLIC,Authorization:auth}});if(!r.ok)throw new Error("Your session has expired. Sign in again.");
 const u=await r.json();if(!u.email||!u.id)throw new Error("A verified employee account is required.");return {...u,email:String(u.email).toLowerCase()};
}
async function companyAdmin(user:any){
 const rows=await db("user_profiles?id=eq."+user.id+"&select=id,role,account_status&limit=1");
 if(rows?.[0]?.role!=="admin"||rows[0].account_status!=="active")throw new Error("Only an active Company Admin can manage HR access.");
 return true;
}
async function employee(user:any){
 const rows=await db("employee_profiles?email=eq."+encodeURIComponent(user.email)+"&select=id,employee_number,email,user_id,full_name,department,job_title,employment_type,work_arrangement,work_location,manager_name,start_date,employee_status,onboarding_completed,invited_at,activated_at&limit=1");
 const p=rows?.[0];if(!p||["suspended","terminated"].includes(p.employee_status))throw new Error("No active SwiftHaul employee profile is linked to this email. Contact Company Admin or HR.");
 if(p.user_id&&p.user_id!==user.id)throw new Error("This employee profile is already linked to another account. Contact HR.");
 if(!p.user_id){await db("employee_profiles?id=eq."+p.id,"PATCH",{user_id:user.id,employee_status:"active",activated_at:new Date().toISOString(),updated_at:new Date().toISOString()});p.user_id=user.id;p.employee_status="active";p.activated_at=new Date().toISOString();}
 return p;
}
async function hrAccess(user:any){
 const rows=await db("hr_staff?email=eq."+encodeURIComponent(user.email)+"&is_active=eq.true&select=id,email,user_id,hr_role&limit=1");
 const h=rows?.[0];if(h?.user_id&&h.user_id!==user.id)throw new Error("HR access is linked to a different account.");
 if(h&&!h.user_id)await db("hr_staff?id=eq."+h.id,"PATCH",{user_id:user.id,updated_at:new Date().toISOString()});
 return h||null;
}
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
const categories=new Set(["salary_review","personal_details","banking_details","employment_contract","working_hours","overtime","payslip","leave","grievance","other"]);
async function requestForUser(id:string,user:any,p:any,hr:any){
 const rows=await db("hr_requests?id=eq."+id+"&select=id,request_number,employee_id,category,subject,description,status,assigned_to,created_at,updated_at,closed_at&limit=1");
 const r=rows?.[0];if(!r)throw new Error("HR request not found.");
 if(!hr&&r.employee_id!==p.id)throw new Error("You can only access your own HR requests.");
 return r;
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin&&ORIGINS.has(origin)?origin:"https://swifthaul-sa.co.za","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
 if(req.method!=="POST")return json(405,{success:false,message:"Method not allowed."},origin);
 if(origin&&!ORIGINS.has(origin))return json(403,{success:false,message:"Origin not allowed."},origin);
 try{
  const user=await signedUser(req);const input=await req.json();const action=String(input?.action||"");
  if(action==="hr_staff_list"||action==="hr_staff_set"||action==="admin_summary"||action==="employee_invite"){
   await companyAdmin(user);
   if(action==="hr_staff_list"){const rows=await db("hr_staff?select=id,email,hr_role,is_active,created_at&order=email.asc");return json(200,{success:true,staff:rows||[]},origin);}
   if(action==="employee_invite"){
    const email=String(input?.email||"").trim().toLowerCase();
    const fullName=String(input?.fullName||"").trim().slice(0,120);
    const employment=input?.employment&&typeof input.employment==="object"?input.employment:{};
    const employmentType=String(employment.employmentType||"").trim();
    const workArrangement=String(employment.workArrangement||"").trim();
    const startDate=String(employment.startDate||"").trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error("Enter a valid employee email address.");
    if(!fullName)throw new Error("Enter the employee's full name.");
    if(employmentType&&!["permanent","fixed_term","part_time","temporary","intern"].includes(employmentType))throw new Error("Choose a valid employment type.");
    if(workArrangement&&!["office","hybrid","remote","field"].includes(workArrangement))throw new Error("Choose a valid work arrangement.");
    if(startDate&&!/^\d{4}-\d{2}-\d{2}$/.test(startDate))throw new Error("Enter a valid employment start date.");
    const previousRows=await db("employee_profiles?email=eq."+encodeURIComponent(email)+"&select=id,employee_number,email,user_id,full_name,department,job_title,employment_type,work_arrangement,work_location,manager_name,start_date,employee_status,created_by&limit=1");
    const previous=previousRows?.[0]||null;
    const payload={
     email,full_name:fullName,
     department:String(employment.department||"General").trim().slice(0,100)||"General",
     job_title:String(employment.jobTitle||"Employee").trim().slice(0,100)||"Employee",
     employment_type:employmentType||null,work_arrangement:workArrangement||null,
     work_location:String(employment.workLocation||"").trim().slice(0,160)||null,
     manager_name:String(employment.managerName||"").trim().slice(0,120)||null,
     start_date:startDate||null,
     employee_status:previous?.employee_status==="active"?"active":"invited",
     created_by:previous?.created_by||user.id,updated_at:new Date().toISOString()
    };
    await db(previous?"employee_profiles?id=eq."+previous.id:"employee_profiles",previous?"PATCH":"POST",previous?payload:[payload]);
    const saved=await db("employee_profiles?email=eq."+encodeURIComponent(email)+"&select=id,employee_number,email,full_name,department,job_title,employment_type,work_arrangement,work_location,manager_name,start_date,employee_status&limit=1");
    const profile=saved?.[0];if(!profile)throw new Error("Employee profile could not be created.");
    try{
     let invited=false;
     if(!previous||previous.employee_status==="invited"){
      const inviteUrl=new URL(SUPABASE_URL+"/auth/v1/invite");inviteUrl.searchParams.set("redirect_to","https://bongat061-swiftthaul-sa.github.io/swifthaul-sa-staging/support-reset-password.html");
      const inviteResponse=await fetch(inviteUrl,{method:"POST",headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE,"Content-Type":"application/json"},body:JSON.stringify({email,data:{full_name:fullName,employee_number:profile.employee_number,department:profile.department,job_title:profile.job_title,employment_type:profile.employment_type,work_arrangement:profile.work_arrangement,start_date:profile.start_date}})});
      const raw=await inviteResponse.text();let detail:any={};try{detail=raw?JSON.parse(raw):{};}catch{}
      if(inviteResponse.ok)invited=true;
      else{const message=String(detail?.msg||detail?.message||detail?.error_description||detail?.error||detail?.code||"");const duplicate=detail?.code==="email_exists"||/already registered|already exists|email_exists|user already/i.test(message);if(!duplicate)throw new Error(message||"Could not send the employee invitation. Check Supabase Auth email configuration and allowed redirect URLs.");}
     }
     return json(200,{success:true,invited,existingAccount:!invited,employee:profile,message:invited?"Employee invitation sent. They create their own password.":"Employee profile created or updated. The employee uses their existing SwiftHaul password."},origin);
    }catch(error){
     if(previous)await db("employee_profiles?id=eq."+previous.id,"PATCH",previous);
     else await db("employee_profiles?email=eq."+encodeURIComponent(email),"DELETE");
     throw error;
    }
   }
   if(action==="hr_staff_set"){
    const email=String(input?.email||"").trim().toLowerCase();const role=String(input?.role||"");const active=input?.active!==false;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error("Enter a valid HR staff email.");
    if(active&&!["hr_admin","hr_officer"].includes(role))throw new Error("Choose HR Administrator or HR Officer.");
    if(active){const employeeRows=await db("employee_profiles?email=eq."+encodeURIComponent(email)+"&employee_status=eq.active&select=id&limit=1");if(!employeeRows?.length)throw new Error("HR access can only be assigned to an active employee profile. Invite or activate the employee first.");}
    const existing=await db("hr_staff?email=eq."+encodeURIComponent(email)+"&select=id&limit=1");
    if(existing?.length)await db("hr_staff?email=eq."+encodeURIComponent(email),"PATCH",{hr_role:active?role:"hr_officer",is_active:active,assigned_by:user.id,updated_at:new Date().toISOString()});
    else if(active)await db("hr_staff","POST",[{email,hr_role:role,is_active:true,assigned_by:user.id}]);
    return json(200,{success:true,message:active?"HR access saved. The staff member can sign in with their own account.":"HR access disabled."},origin);
   }
   const [employees,requests]=await Promise.all([db("employee_profiles?select=id,employee_status&limit=1000"),db("hr_requests?select=id,status&limit=2000")]);
   return json(200,{success:true,employee_count:employees?.length||0,active_employee_count:(employees||[]).filter((x:any)=>x.employee_status==="active").length,open_hr_requests:(requests||[]).filter((x:any)=>!["resolved","closed"].includes(x.status)).length},origin);
  }
  const p=await employee(user);const hr=await hrAccess(user);
  if(action==="profile"){const support=await db("support_agents?email=eq."+encodeURIComponent(user.email)+"&is_active=eq.true&select=email&limit=1");return json(200,{success:true,profile:p,hr_role:hr?.hr_role||null,support_enabled:!!support?.length},origin);}
  if(action==="request_create"){
   const category=String(input?.category||"");const subject=String(input?.subject||"").trim();const description=String(input?.description||"").trim();
   if(!categories.has(category)||subject.length<3||subject.length>160||description.length<8||description.length>4000)throw new Error("Complete the request category, subject and description.");
   const rows=await db("hr_requests","POST",[{employee_id:p.id,category,subject,description}]);
   const r=rows?.[0];if(!r?.id)throw new Error("Could not create your HR request.");
   await db("hr_request_messages","POST",[{request_id:r.id,sender_user_id:user.id,sender_role:"employee",body:description}]);
   return json(200,{success:true,request:r},origin);
  }
  if(action==="requests_list"){
   const rows=hr?await db("hr_requests?select=id,request_number,employee_id,category,subject,description,status,assigned_to,created_at,updated_at,closed_at&order=created_at.desc&limit=200")
    :await db("hr_requests?employee_id=eq."+p.id+"&select=id,request_number,employee_id,category,subject,description,status,assigned_to,created_at,updated_at,closed_at&order=created_at.desc&limit=100");
   if(hr){
    const ids=[...new Set((rows||[]).map((r:any)=>r.employee_id))];const profiles=ids.length?await db("employee_profiles?id=in.("+ids.join(",")+")&select=id,employee_number,full_name,email,department,job_title"):[];const map=new Map((profiles||[]).map((x:any)=>[x.id,x]));
    for(const r of rows||[])r.employee=map.get(r.employee_id)||null;
   }
   return json(200,{success:true,requests:rows||[]},origin);
  }
  if(action==="request_messages"){
   const r=await requestForUser(String(input?.requestId||""),user,p,hr);
   const messages=await db("hr_request_messages?request_id=eq."+r.id+"&select=id,request_id,sender_user_id,sender_role,body,created_at&order=created_at.asc&limit=300");
   return json(200,{success:true,request:r,messages:messages||[]},origin);
  }
  if(action==="request_message_send"){
   const r=await requestForUser(String(input?.requestId||""),user,p,hr);const body=String(input?.body||"").trim();
   if(!body||body.length>4000)throw new Error("Enter a message of up to 4,000 characters.");
   if(["resolved","closed"].includes(r.status)&&!hr)throw new Error("This request is closed. Submit a new HR request if you need further assistance.");
   await db("hr_request_messages","POST",[{request_id:r.id,sender_user_id:user.id,sender_role:hr?"hr":"employee",body}]);
   await db("hr_requests?id=eq."+r.id,"PATCH",{status:hr?"awaiting_employee":"in_review",updated_at:new Date().toISOString(),...(hr?{assigned_to:user.id}:{})});
   return json(200,{success:true},origin);
  }
  if(action==="hr_request_update"){
   if(!hr)throw new Error("Only authorised HR staff can update HR requests.");
   const id=String(input?.requestId||"");const status=String(input?.status||"");
   if(!uuid(id)||!["open","in_review","awaiting_employee","resolved","closed"].includes(status))throw new Error("Choose a valid HR request status.");
   const r=await requestForUser(id,user,p,hr);
   await db("hr_requests?id=eq."+r.id,"PATCH",{status,assigned_to:user.id,updated_at:new Date().toISOString(),closed_at:["resolved","closed"].includes(status)?new Date().toISOString():null});
   return json(200,{success:true},origin);
  }
  return json(400,{success:false,message:"Unknown employee workspace action."},origin);
 }catch(e){const m=e instanceof Error?e.message:"Employee workspace request failed.";return json(m.startsWith("Only an active")?403:400,{success:false,message:m},origin);}
});
