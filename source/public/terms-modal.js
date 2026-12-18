(() => {
  if (window.swiftHaulTermsModalInstalled) return;
  window.swiftHaulTermsModalInstalled = true;
  const style = document.createElement('style');
  style.textContent = `
    .swift-terms-dialog{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:#0b111a;color:#eef2f7;overflow:hidden}
    .swift-terms-dialog::backdrop{background:#03070d}
    .swift-terms-dialog[open]{display:flex;flex-direction:column}
    .swift-terms-dialog-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:calc(12px + env(safe-area-inset-top)) 18px 12px;background:#111a26;border-bottom:1px solid #526174}
    .swift-terms-dialog-head strong{font-size:14px;letter-spacing:.04em;color:#e3e8ef}
    .swift-terms-dialog-close{width:42px;height:42px;flex:0 0 42px;border:1px solid #8794a5;border-radius:50%;background:#202b39;color:#fff;font-size:28px;line-height:1;cursor:pointer}
    .swift-terms-dialog-content{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 20px 28px;background:#0c1521!important;color:#eef3f8!important;scrollbar-color:#aeb9c7 #142132}
    .swift-terms-dialog-content .terms-page,.swift-terms-dialog-content main{max-width:920px;margin:0 auto;padding:14px 4px 36px;color:#eef3f8!important;background:#0c1521!important}
    .swift-terms-dialog-content *{color:#e6edf5!important}
    .swift-terms-dialog-content h1,.swift-terms-dialog-content h2,.swift-terms-dialog-content h3,.swift-terms-dialog-content strong{color:#fff!important}
    .swift-terms-dialog-content a{color:#c6d2df!important;text-decoration:underline!important}
    .swift-terms-dialog-content .panel,.swift-terms-dialog-content section{background:#172536!important;border-color:#52647a!important;border-radius:12px}
    .swift-terms-dialog-content table,.swift-terms-dialog-content th,.swift-terms-dialog-content td{background:#142132!important;color:#e6edf5!important;border-color:#526174!important}
    .swift-terms-dialog-content p,.swift-terms-dialog-content li{line-height:1.72}
    .swift-terms-dialog-content table{width:100%;border-collapse:collapse}
    .swift-terms-dialog-content th,.swift-terms-dialog-content td{padding:9px;border-bottom:1px solid #526174;text-align:left}
    .swift-terms-dialog-foot{flex:0 0 auto;padding:12px 18px calc(12px + env(safe-area-inset-bottom));background:#111a26;border-top:1px solid #697789;box-shadow:0 -12px 30px #0005}
    .swift-terms-dialog-foot .swift-eula-progress{margin:0;color:#c5d0dd;font-size:13px}
    .swift-terms-dialog-foot label{display:flex;align-items:flex-start;gap:12px;margin:0;color:#fff;font-size:14px;line-height:1.5;font-weight:600}
    .swift-terms-dialog-foot input{width:22px;height:22px;flex:0 0 22px;margin:1px 0 0;accent-color:#c3cedb}
    .swift-terms-dialog-foot .swift-eula-accepted{margin:7px 0 0 34px;color:#b7d6c4;font-size:12px}
    @media(min-width:760px){.swift-terms-dialog-content{padding-left:40px;padding-right:40px}.swift-terms-dialog-head,.swift-terms-dialog-foot{padding-left:32px;padding-right:32px}}
  `;
  document.head.append(style);
  const dialog=document.createElement('dialog');
  dialog.className='swift-terms-dialog';
  dialog.setAttribute('aria-label','SwiftHaul legal document');
  dialog.innerHTML='<div class="swift-terms-dialog-head"><strong data-legal-heading>SWIFTHAUL//SA · LEGAL</strong><button type="button" class="swift-terms-dialog-close" aria-label="Close legal document">×</button></div><div class="swift-terms-dialog-content"><p>Loading document…</p></div><div class="swift-terms-dialog-foot" hidden><p class="swift-eula-progress" data-legal-progress>Read the entire document to unlock acceptance.</p><label data-legal-label hidden><input type="checkbox" data-legal-checkbox disabled><span data-legal-label-text>I have read and agree to this document.</span></label><p class="swift-eula-accepted" data-legal-accepted hidden>Acceptance recorded for this registration.</p></div>';
  document.body.append(dialog);
  const content=dialog.querySelector('.swift-terms-dialog-content');
  const foot=dialog.querySelector('.swift-terms-dialog-foot');
  const progress=dialog.querySelector('[data-legal-progress]');
  const footerLabel=dialog.querySelector('[data-legal-label]');
  const footerCheckbox=dialog.querySelector('[data-legal-checkbox]');
  const footerLabelText=dialog.querySelector('[data-legal-label-text]');
  const acceptedNote=dialog.querySelector('[data-legal-accepted]');
  let loadedUrl='',activeInput=null,activeType='',readyToAccept=false;
  const close=()=>dialog.close();
  dialog.querySelector('.swift-terms-dialog-close').addEventListener('click',close);
  dialog.addEventListener('click',event=>{if(event.target===dialog)close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dialog.open)close();});
  function updateReadState(){
    const atEnd=content.scrollTop+content.clientHeight>=content.scrollHeight-8;
    if(!atEnd||!activeInput)return;
    readyToAccept=true;
    progress.hidden=true;
    footerLabel.hidden=false;
    footerCheckbox.disabled=false;
    footerCheckbox.checked=Boolean(activeInput.checked);
    acceptedNote.hidden=!footerCheckbox.checked;
  }
  footerCheckbox.addEventListener('change',()=>{
    if(!readyToAccept||!activeInput){footerCheckbox.checked=false;return;}
    activeInput.disabled=false;
    activeInput.checked=footerCheckbox.checked;
    const stampKey=activeType==='privacy'?'privacyAcceptedAt':'eulaAcceptedAt';
    if(footerCheckbox.checked)activeInput.dataset[stampKey]=new Date().toISOString();
    else delete activeInput.dataset[stampKey];
    activeInput.dispatchEvent(new Event('change',{bubbles:true}));
    acceptedNote.hidden=!footerCheckbox.checked;
    progress.textContent=footerCheckbox.checked?'Accepted. Close this document to continue registration.':'Read the document to the end before accepting.';
    progress.hidden=footerCheckbox.checked;
  });
  content.addEventListener('scroll',updateReadState,{passive:true});
  document.addEventListener('click',async event=>{
    const link=event.target.closest('#terms-acceptance a[href], #privacy-acceptance a[href], .booking-review-consent .booking-terms-link, .booking-general-terms-block > a[href]');
    if(!link)return;
    const wrapper=link.closest('#terms-acceptance, #privacy-acceptance, .booking-review-consent, .booking-general-terms-block');
    const type=wrapper?.id==='privacy-acceptance'?'privacy':wrapper?.classList.contains('booking-review-consent')?'protection':'terms';
    const input=wrapper?.querySelector('input[type="checkbox"]');
    if(!input)return;
    let url;
    try{url=new URL(link.href,location.href);}catch{return;}
    if(url.origin!==location.origin)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    activeInput=input;activeType=type;readyToAccept=false;
    const app=document.body.dataset.app==='driver'?'DRIVER':'CUSTOMER';
    const title=type==='privacy'?'POPIA PRIVACY NOTICE':type==='protection'?'CUSTOMER PROTECTION & HANDLING TERMS':'TERMS & CONDITIONS / EULA';
    dialog.querySelector('[data-legal-heading]').textContent='SWIFTHAUL//SA · '+app+' · '+title;
    footerLabelText.textContent=type==='privacy'
      ?'I have read and acknowledge this POPIA Privacy Notice and how my personal information is handled.'
      :type==='protection'
        ?'I have read and agree to the Customer Protection & Handling Terms and Conditions.'
        :'I have read and agree to the SwiftHaul Terms and Conditions, including pricing and booking rules.';
    foot.hidden=false;footerLabel.hidden=true;acceptedNote.hidden=true;progress.hidden=false;
    progress.textContent='Read the entire document to the end to unlock acceptance.';
    footerCheckbox.checked=Boolean(input.checked);footerCheckbox.disabled=true;
    dialog.showModal();
    content.innerHTML='<p>Loading document…</p>';
    try{
      const fetchUrl=new URL(url.href);fetchUrl.hash='';
      if(fetchUrl.href!==loadedUrl){
        const response=await fetch(fetchUrl.href,{credentials:'same-origin',redirect:'follow'});
        if(!response.ok)throw new Error('The document could not be loaded (HTTP '+response.status+').');
        const html=await response.text();
        const parsed=new DOMParser().parseFromString(html,'text/html');
        const main=parsed.querySelector('main.terms-page, main, article, [role="main"]')||parsed.body;
        if(!main||!main.textContent.trim())throw new Error('The document content was not found.');
        content.replaceChildren(document.importNode(main,true));
        loadedUrl=fetchUrl.href;
      }
      requestAnimationFrame(()=>{
        content.scrollTop=0;
        if(content.scrollHeight<=content.clientHeight+8)updateReadState();
      });
    }catch(error){
      content.textContent=error.message||'Unable to load this document. Please try again.';
    }
  },true);
})();