(()=>{"use strict";
const $=id=>document.getElementById(id),esc=v=>String(v??"");
let allRecords=[],selected=new Set();
const partyLabel=v=>v==="customer"?"Customer":"Driver";
const documentLabel=(v,r)=>r?.reference_type==="booking_quote"?"Booking Terms":r?.reference_type==="dash_reward"?"Driver Dash Terms":v==="privacy"?"POPIA Privacy Policy":"EULA & Platform Terms";
const visibleRecords=()=>allRecords.filter(r=>($("legal-register-party").value==="all"||r.party_type===$("legal-register-party").value)&&($("legal-register-document").value==="all"||r.document_type===$("legal-register-document").value));
const keyOf=r=>String(r.source_table||"legal_acceptance_register")+":"+String(r.id);
const selectedVisible=()=>visibleRecords().filter(r=>selected.has(keyOf(r)));
function render(){
 const body=$("legal-register-body"),rows=visibleRecords();body.replaceChildren();
 for(const item of rows){
  const tr=document.createElement("tr"),checkCell=document.createElement("td"),check=document.createElement("input");
  check.type="checkbox";check.className="legal-register-row-select";check.checked=selected.has(keyOf(item));check.setAttribute("aria-label","Select "+partyLabel(item.party_type)+" "+documentLabel(item.document_type,item)+" record");
  check.addEventListener("change",()=>{if(check.checked)selected.add(keyOf(item));else selected.delete(keyOf(item));syncSelectAll();});
  checkCell.append(check);tr.append(checkCell);
  const values=[partyLabel(item.party_type),item.user_id,item.reference_type,item.reference_id||"—",documentLabel(item.document_type),item.terms_version,new Date(item.accepted_at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"}),item.acceptance_method];
  for(const value of values){const td=document.createElement("td");td.textContent=esc(value);tr.append(td);}const copyCell=document.createElement("td");if(item.reference_type==="account_registration"&&item.document_type==="terms"){const link=document.createElement("a");link.href=item.party_type==="driver"?"../driver/terms.html":"../customer/terms.html";link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open document";link.setAttribute("aria-label","Open current "+partyLabel(item.party_type)+" EULA and platform terms");copyCell.append(link);}else if(item.reference_type==="account_registration"&&item.document_type==="privacy"){const link=document.createElement("a");link.href="../privacy/index.html";link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open document";link.setAttribute("aria-label","Open POPIA Privacy Policy");copyCell.append(link);}else{copyCell.textContent="—";}tr.append(copyCell);body.append(tr);
 }
 $("legal-register-count").textContent=rows.length+" of "+allRecords.length+" records";
 $("legal-register-status").textContent=rows.length?"Filtered acceptance history loaded. Records are read-only.":"No records match these filters.";
 syncSelectAll();
}
function syncSelectAll(){
 const rows=visibleRecords(),count=rows.filter(r=>selected.has(keyOf(r))).length,control=$("legal-register-select-all");
 if(control){control.checked=rows.length>0&&count===rows.length;control.indeterminate=count>0&&count<rows.length;control.disabled=!rows.length;}
 $("legal-register-selected-count").textContent=selectedVisible().length+" selected";
}
async function load(){
 const status=$("legal-register-status"),body=$("legal-register-body");if(!status||!body)return;
 const client=window.swiftHaulSupabase;if(!client){status.textContent="Secure Admin connection is not ready. Refresh after signing in.";return;}
 status.textContent="Loading protected acceptance records…";body.replaceChildren();
 try{const {data,error}=await client.functions.invoke("admin-legal-register",{method:"GET"});if(error)throw error;if(!data||!Array.isArray(data.records))throw new Error(data?.error||"Register response unavailable");allRecords=data.records;const valid=new Set(allRecords.map(keyOf));selected=new Set([...selected].filter(k=>valid.has(k)));render();}
 catch(e){status.textContent=e?.message||"Could not load acceptance records.";}
}
function exportCsv(){
 const rows=[[ "Party","User ID","Reference type","Reference ID","Document","Document version","Accepted at (SAST)","Method"],...visibleRecords().map(r=>[partyLabel(r.party_type),r.user_id,r.reference_type,r.reference_id||"",documentLabel(r.document_type,r),r.terms_version,new Date(r.accepted_at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"}),r.acceptance_method])];
 const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
 const a=document.createElement("a"),url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.href=url;a.download="swifthaul-legal-acceptance-register.csv";a.click();URL.revokeObjectURL(url);
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function partyTitle(){const v=$("legal-register-party").value;return v==="all"?"All parties":partyLabel(v);}
function documentTitle(){const v=$("legal-register-document").value;return v==="all"?"All documents":documentLabel(v);}
function downloadPdf(mode){
 const rows=mode==="selected"?selectedVisible():visibleRecords(),status=$("legal-register-status");
 if(!rows.length){status.textContent=mode==="selected"?"Select at least one visible record first.":"There are no records in this selection to export.";return;}
 const heading="SwiftHaul SA — Legal & Consent Register",title=partyTitle()+" · "+documentTitle();
 const table=rows.map(r=>"<tr>"+[partyLabel(r.party_type),r.user_id,r.reference_type,r.reference_id||"—",documentLabel(r.document_type),r.terms_version,new Date(r.accepted_at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"}),r.acceptance_method].map(v=>"<td>"+escapeHtml(v)+"</td>").join("")+"</tr>").join("");
 const w=window.open("","_blank");if(!w){status.textContent="Allow pop-ups to create the PDF, then try again.";return;}
 w.document.write("<!doctype html><html><head><meta charset='utf-8'><title>"+heading+"</title><style>body{font:12px Arial,sans-serif;color:#111;padding:24px}h1{font-size:20px}p{color:#444}table{width:100%;border-collapse:collapse;font-size:9px}th,td{border:1px solid #bbb;padding:6px;text-align:left;overflow-wrap:anywhere}th{background:#eee}footer{margin-top:24px;font-size:10px;color:#555}@media print{@page{size:landscape;margin:12mm}}</style></head><body><h1>"+heading+"</h1><p>"+title+"<br>"+rows.length+" "+(mode==="selected"?"selected ":"")+"records · Generated "+new Date().toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"})+"</p><table><thead><tr>"+["Party","User ID","Reference","Reference ID","Document","Version","Accepted at (SAST)","Method"].map(v=>"<th>"+v+"</th>").join("")+"</tr></thead><tbody>"+table+"</tbody></table><footer>Confidential administrative record. Acceptance history is read-only.</footer><script>window.onload=()=>window.print()<\/script></body></html>");
 w.document.close();
}
async function emailPdf(mode){
 const rows=mode==="selected"?selectedVisible():visibleRecords(),to=$("legal-register-email-to")?.value.trim(),status=$("legal-register-status");
 if(!rows.length){status.textContent=mode==="selected"?"Select at least one visible record first.":"There are no records in this selection to email.";return;}
 if(!to||!/^\S+@\S+\.\S+$/.test(to)){status.textContent="Enter a valid recipient email address.";return;}
 const client=window.swiftHaulSupabase;if(!client){status.textContent="Secure Admin connection is not ready. Sign in again.";return;}
 const button=$(mode==="selected"?"legal-register-email-selected":"legal-register-email-send");button.disabled=true;status.textContent="Preparing the "+(mode==="selected"?"selected":"filtered")+" PDF and sending securely…";
 try{
  const {data,error}=await client.functions.invoke("admin-legal-register-email",{body:{to,party:$("legal-register-party").value,document:$("legal-register-document").value,selection_mode:mode,selected_records:mode==="selected"?rows.map(r=>({source_table:r.source_table||"legal_acceptance_register",id:r.id})):[]}});
  if(error)throw error;if(!data?.success)throw new Error(data?.error||"Email delivery could not be confirmed.");
  status.textContent="PDF emailed successfully to "+data.recipient+" ("+data.record_count+" records).";
 }catch(error){
  let detail="",httpStatus=error?.context?.status||0;
  try{if(error?.context&&typeof error.context.clone==="function"){const payload=await error.context.clone().json();detail=payload?.error||payload?.message||"";}}catch{}
  console.error("Legal Register email request failed",{status:httpStatus,message:error?.message,detail});
  const reason=detail||error?.message||"The email provider did not confirm delivery.";
  status.textContent="Could not send the PDF"+(httpStatus?" (HTTP "+httpStatus+")":"")+". "+reason+". No delivery has been confirmed.";
 }
 finally{button.disabled=false;}
}
document.addEventListener("DOMContentLoaded",()=>{
 $("legal-register-refresh")?.addEventListener("click",load);$("legal-register-export")?.addEventListener("click",exportCsv);
 $("legal-register-pdf")?.addEventListener("click",()=>downloadPdf("filtered"));
 $("legal-register-pdf-selected")?.addEventListener("click",()=>downloadPdf("selected"));
 $("legal-register-email-send")?.addEventListener("click",()=>emailPdf("filtered"));
 $("legal-register-email-selected")?.addEventListener("click",()=>emailPdf("selected"));
 $("legal-register-select-all")?.addEventListener("change",e=>{for(const r of visibleRecords()){if(e.target.checked)selected.add(keyOf(r));else selected.delete(keyOf(r));}render();});
 $("legal-register-party")?.addEventListener("change",render);$("legal-register-document")?.addEventListener("change",render);
 if(location.search.includes("page=legal-register"))load();
});
document.addEventListener("account-ready",()=>{if(location.search.includes("page=legal-register")||!$("legal-acceptance-register")?.hidden)load();});
window.swiftHaulLegalRegisterLoad=load;
})();