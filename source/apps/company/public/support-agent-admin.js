(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const panel = $("human-support-admin");
  if (!panel) return;
  let loaded = false;
  const status = message => { const node=$("support-agent-status"); if(node) node.textContent=message; };
  async function invoke(action, extra={}) {
    const client=window.swiftHaulSupabase;
    if(!client) throw new Error("Company Admin connection is not ready. Sign in again.");
    const {data,error}=await client.functions.invoke("support-agent-admin",{body:{action,...extra}});
    if(error||!data?.success) throw new Error(data?.message||error?.message||"Support-agent request failed.");
    return data;
  }
  function render(agents) {
    const list=$("support-agent-list"); list.replaceChildren();
    for(const agent of agents||[]) {
      const row=document.createElement("div"); row.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line);flex-wrap:wrap";
      const info=document.createElement("div"); const name=document.createElement("strong"); name.textContent=agent.display_name||agent.email;
      const meta=document.createElement("div"); meta.className="subtle"; meta.textContent=agent.email+" · "+(agent.support_role==="support_admin"?"Support administrator":"Support agent")+" · "+(agent.is_active?"Active":"Inactive"); info.append(name,meta); row.append(info);
      if(agent.support_role==="agent") { const button=document.createElement("button"); button.type="button"; button.className="quiet"; button.textContent=agent.is_active?"Remove access":"Restore access";
        button.addEventListener("click",async()=>{if(agent.is_active&&!confirm("Remove SwiftHaul Human Support access for "+agent.email+"?"))return;button.disabled=true;try{await invoke(agent.is_active?"remove":"add",{email:agent.email,displayName:agent.display_name||""});status(agent.is_active?"Access removed for "+agent.email+".":"Access restored for "+agent.email+".");await load();}catch(e){status(e.message);button.disabled=false;}});
        row.append(button);
      }
      list.append(row);
    }
    if(!agents?.length){const empty=document.createElement("p");empty.className="subtle";empty.textContent="No support agents have been added.";list.append(empty);}
  }
  async function load(){try{const d=await invoke("list");render(d.agents);loaded=true;status("Only active Company Admin accounts can change this list.");}catch(e){status(e.message);}}
  $("support-agent-add-form")?.addEventListener("submit",async event=>{event.preventDefault();const email=$("support-agent-email").value.trim();const displayName=$("support-agent-name").value.trim();const button=$("support-agent-add");button.disabled=true;status("Adding support agent…");try{await invoke("add",{email,displayName});$("support-agent-add-form").reset();status("Support access added for "+email+". The staff member can sign in using their existing SwiftHaul account.");await load();}catch(e){status(e.message);}finally{button.disabled=false;}});
  document.querySelector('[data-page="human-support"]')?.addEventListener("click",()=>{if(!loaded)load();});
  if(new URLSearchParams(location.search).get("page")==="human-support") window.setTimeout(()=>{if(!loaded)load();},900);
})();