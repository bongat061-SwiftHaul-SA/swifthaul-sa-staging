(() => {
const panel=document.getElementById('drivers');
if(panel){
  const note=document.createElement('p');
  note.textContent='Review driver applications and verification documents.';
  const refresh=document.createElement('button');
  refresh.type='button';refresh.textContent='Refresh driver applications';
  const status=document.createElement('p');status.setAttribute('role','status');
  const list=document.createElement('div');list.className='operations-list';
  const directory=document.createElement('section');directory.className='driver-directory';
  const stats=document.createElement('div');stats.className='driver-directory-stats';
  const search=document.createElement('input');search.type='search';search.placeholder='Search name, phone, registration or driver ID';search.setAttribute('aria-label','Search drivers');
  const filters=document.createElement('div');filters.className='driver-directory-filters';
  const statusFilter=document.createElement('select');statusFilter.setAttribute('aria-label','Filter drivers by status');statusFilter.innerHTML='<option value="all">All drivers</option><option value="pending">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="incomplete">Incomplete profiles</option><option value="documents">Documents need attention</option>';
  const pageSize=document.createElement('select');pageSize.setAttribute('aria-label','Drivers per page');pageSize.innerHTML='<option value="25">25 per page</option><option value="50">50 per page</option><option value="100">100 per page</option>';
  filters.append(statusFilter,pageSize);
  const pager=document.createElement('div');pager.className='driver-directory-pager';
  const previous=document.createElement('button');previous.type='button';previous.textContent='Previous';
  const pageLabel=document.createElement('span');
  const next=document.createElement('button');next.type='button';next.textContent='Next';
  pager.append(previous,pageLabel,next);
  directory.append(stats,search,filters,list,pager);
  const quality=document.createElement('section');quality.className='admin-quality-panel';
  const qualityTitle=document.createElement('h3');qualityTitle.textContent='Driver Quality & Ratings';
  const qualityFilter=document.createElement('select');qualityFilter.setAttribute('aria-label','Filter driver quality');qualityFilter.innerHTML='<option value="all">All drivers</option><option value="watchlist">Watchlist</option><option value="review_required">Review required</option><option value="low_rated">Below 4 stars</option>';
  const qualityList=document.createElement('div');qualityList.className='admin-quality-list';quality.append(qualityTitle,qualityFilter,qualityList);
  panel.append(note,refresh,status,quality,directory);
  let active=false,epoch=0,isAdmin=false,allDrivers=[],pendingUploads=[],currentPage=1;
  async function call(method,body){
    const client=window.swiftHaulSupabase;
    if(!client)throw new Error('Secure account connection is unavailable.');
    const {data,error}=await client.functions.invoke('driver-admin',{method,...(body?{body}:{})});
    if(error){
      let details=data;
      try{if(!details&&error.context&&typeof error.context.json==='function')details=await error.context.json();}catch{}
      const code=details?.error||error.message||'Driver review request failed.';
      const missing=Array.isArray(details?.missing_documents)?details.missing_documents:[];
      const readable={
        criminal_background_clearance_required:'Background clearance must be confirmed before this driver can be approved.',
        valid_driver_licence_required:'A current, valid driver licence is required before approval.',
        required_documents_not_approved:'Approval is blocked until all required documents have been reviewed and accepted.',
        driver_activation_checks_failed:'The final driver eligibility checks did not pass. The driver has not been activated.'
      };
      throw new Error((readable[code]||code)+(missing.length?' Missing or outstanding: '+missing.join(', '):''));
    }
    if(data?.error)throw new Error(data.error);
    return data;
  }
  async function load(){
    if(!active||!isAdmin)return;
    const current=++epoch;status.textContent='Loading driver applications…';
    try{
      const data=await call('GET');
      if(current!==epoch)return;
      try{
        const q=await window.swiftHaulSupabase.functions.invoke('dispatch-operations',{method:'GET'});
        if(!q.error&&!q.data?.error){const scores=q.data.driverScores||[],alerts=q.data.qualityAlerts||[];qualityList.replaceChildren();const filter=qualityFilter.value;const filtered=scores.filter(d=>filter==='all'||(filter==='low_rated'?Number(d.average_rating)<4:d.performance_tier===filter));if(!filtered.length){const empty=document.createElement('p');empty.textContent='No drivers match this quality filter.';qualityList.append(empty);}for(const d of filtered){const row=document.createElement('article');row.className='admin-quality-card';const name=document.createElement('strong');name.textContent=String(d.user_id)+' · '+String(d.performance_tier||'unrated').replace('_',' ').toUpperCase();const metrics=document.createElement('p');metrics.textContent='Score '+d.performance_score+'/100 · ★ '+Number(d.average_rating||5).toFixed(2)+' ('+d.total_ratings+' ratings) · On time '+d.on_time_percentage+'% · Completion '+d.completion_percentage+'%';const related=alerts.filter(a=>a.driver_id===d.user_id&&a.status!=='dismissed');const alertText=document.createElement('p');alertText.textContent=related.length+' open quality alert(s)';row.append(name,metrics,alertText);qualityList.append(row);}}}catch(e){console.warn('Driver quality panel unavailable',e);}
      allDrivers=data.drivers||[];pendingUploads=data.pending_uploads||[];currentPage=1;
      renderDirectory();
      status.textContent=allDrivers.length?'':'No driver applications yet.';
    }catch(error){if(current===epoch)status.textContent=error.message;}
  }
  async function renderPendingUploads(uploads,container){
    if(!uploads.length)return;
    const types=[['id_front','SA ID — front'],['id_back','SA ID — back'],['profile_selfie','Profile selfie'],['passport','Passport'],['work_permit','Work permit'],['licence_front','Driver licence — front'],['licence_back','Driver licence — back'],['vehicle_licence_disc','Vehicle licence disc'],['proof_of_address','Proof of address'],['enatis_certificate','eNaTIS certificate'],['vehicle_insurance','Vehicle insurance'],['fleet_lease_agreement','Fleet lease agreement'],['prdp','PrDP'],['vehicle_document','Vehicle registration document'],['traffic_register_number','Traffic register number'],['bank_confirmation','Bank confirmation'],['drivers_licence','Driver licence'],['id_document','Identity document']];
    for(const upload of uploads){
      const card=document.createElement('article');card.className='order';
      const heading=document.createElement('strong');const groupNames={identity_personal:'Identity and personal documents',licence_prdp:'Driver licence and PrDP',vehicle_insurance:'Vehicle and insurance documents',residential_address:'Proof of residential address'};heading.textContent=(groupNames[upload.document_group]||'Uncategorised upload')+' · '+(upload.original_filename||'Uploaded file')+' · '+Math.round(Number(upload.file_size_bytes||0)/1024)+' KB';
      const driver=document.createElement('p');driver.textContent='Driver account: '+upload.driver_user_id+' · Received '+new Date(upload.created_at).toLocaleString();
      const preview=document.createElement('a');preview.href=upload.signed_url;preview.target='_blank';preview.rel='noopener noreferrer';preview.textContent='View file securely';
      const type=document.createElement('select');type.setAttribute('aria-label','Assign document type');
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose document type';type.append(placeholder);
      for(const [value,label] of types){const option=document.createElement('option');option.value=value;option.textContent=label;type.append(option);}
      const expiry=document.createElement('input');expiry.type='date';expiry.setAttribute('aria-label','Document expiry date (if required)');
      const issued=document.createElement('input');issued.type='date';issued.setAttribute('aria-label','Proof of address issue date (if applicable)');
      const save=document.createElement('button');save.type='button';save.textContent='Classify and add to review';
      save.addEventListener('click',async()=>{
        if(!type.value){status.textContent='Choose a document type before saving.';return;}
        save.disabled=true;
        try{
          await call('POST',{action:'classify_upload',upload_id:upload.id,user_id:upload.driver_user_id,document_type:type.value,expiry_date:expiry.value,issued_at:issued.value});
          status.textContent='File classified. It is now pending normal document verification.';
          await load();
        }catch(error){status.textContent=error.message;}
        finally{save.disabled=false;}
      });
      card.append(heading,driver,preview,type,expiry,issued,save);container.append(card);
    }
  }
  async function review(driver,action,button){
    button.disabled=true;
    try{
      // The server-side activation action owns the full compliance checklist.
      // "approve" is a UI label; the API contract is "activate".
      const apiAction=action==='approve'?(driver.staging_test_driver?'enable_staging_test_dispatch':'activate'):action;
      const result=await call('POST',{user_id:driver.user_id,action:apiAction});
      await load();
      status.textContent=action==='approve'?(driver.staging_test_driver?'Staging test dispatch enabled. Driver remains pending verification and cannot go online.':'Driver approved and activated.'):'Driver status updated.';
    }
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  }
  async function reviewDocument(driver,doc,reviewStatus,button,rejectionReason=''){
    button.disabled=true;
    try{
      await call('POST',{action:'review_document',user_id:driver.user_id,document_id:doc.id,review_status:reviewStatus==='accepted'?'approved':reviewStatus,...(reviewStatus==='rejected'?{rejection_reason:rejectionReason}:{})});
      await load();status.textContent=reviewStatus==='rejected'?'Document rejected. The reason has been saved.':'Document review saved.';
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  }
  function driverApprovalChecklist(driver){
    const docs=driver.documents||[];
    const today=new Date().toISOString().slice(0,10);
    const valid=doc=>doc.verification_status==='approved'&&(!doc.expiry_date||doc.expiry_date>=today);
    const has=types=>docs.some(doc=>types.includes(doc.document_type)&&valid(doc));
    const missing=[];
    if(!has(['drivers_licence','licence_front','licence_back']))missing.push('Driver’s licence');
    if(!has(['vehicle_document','enatis_certificate']))missing.push('Vehicle certificate');
    if(!has(['vehicle_licence_disc']))missing.push('Vehicle licence disc');
    if(!has(['prdp']))missing.push('Valid PrDP (mandatory for every delivery driver)');
    if(!driver.license_expiry||driver.license_expiry<today)missing.push('Current driver licence expiry recorded on driver profile');
    return {missing,backgroundCleared:driver.criminal_background_clearance===true};
  }
  function render(driver,unclassified){
    const card=document.createElement('article');card.className='order';
    const title=document.createElement('h3');title.textContent=driver.user_profiles?.full_name||'Driver applicant';
    const details=document.createElement('p');
    details.textContent=[driver.phone,driver.license_number?'Licence '+driver.license_number:'Licence missing',driver.license_expiry?'Expires '+driver.license_expiry:'Expiry missing',String(driver.vehicle_type||'Vehicle missing').toUpperCase(),driver.vehicle_registration||'Registration missing'].join(' · ');
    const state=document.createElement('p');state.textContent='Verification: '+driver.verification_status+' · Onboarding: '+(driver.onboarding_status||'not started');
    const accountId=document.createElement('p');accountId.className='driver-account-id';
    accountId.textContent='Driver account ID: '+String(driver.user_id||'Unavailable');
    card.append(title,details,state,accountId);
    const copyId=document.createElement('button');copyId.type='button';copyId.textContent='Copy driver account ID';
    copyId.disabled=!driver.user_id;
    copyId.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(driver.user_id));status.textContent='Driver account ID copied.';}catch{status.textContent='Copy unavailable. Select the account ID shown on the driver profile.';}});
    card.append(copyId);
    const reviewPanel=document.createElement('details');reviewPanel.className='driver-review-details';
    const reviewSummary=document.createElement('summary');reviewSummary.textContent='Open individual driver profile · Details, documents & activity';
    reviewPanel.append(reviewSummary);
    card.append(reviewPanel);
    const app=driver.application;
    const profileTitle=document.createElement('strong');profileTitle.textContent='Application profile';reviewPanel.append(profileTitle);
    const profileRows=[];
    if(app){
      const identity=app.identity_details||{},licence=app.licence_details||{},vehicle=app.vehicle_details||{},bank=app.banking_details||{};
      const mask=value=>{const s=String(value||'');return s.length>4?'••••'+s.slice(-4):s?'••••':'Not supplied';};
      profileRows.push('Identity: '+(app.identity_type||identity.citizenship||'Not supplied'));
      profileRows.push('Date of birth: '+(identity.date_of_birth||'Not supplied'));
      profileRows.push('Contact: '+(identity.phone||driver.phone||'Not supplied')+' · '+(identity.email||'Email not supplied'));
      if(identity.id_number)profileRows.push('SA ID: '+mask(identity.id_number));
      if(identity.passport_number)profileRows.push('Passport: '+mask(identity.passport_number));
      profileRows.push('Licence: '+(licence.code||driver.licence_code||'Not supplied')+' · Expires '+(licence.expiry||driver.license_expiry||'Not supplied'));
      profileRows.push('PrDP: '+(licence.prdp_holder?'Yes':'No / not declared')+(licence.prdp_category?' · '+licence.prdp_category:'')+(licence.prdp_expiry?' · Expires '+licence.prdp_expiry:''));
      profileRows.push('Vehicle: '+[vehicle.make,vehicle.model,vehicle.year,vehicle.type].filter(Boolean).join(' ')+' · Registration '+(vehicle.registration_plate||driver.vehicle_registration||'Not supplied'));
      profileRows.push('Bank: '+(bank.bank_name||'Not supplied')+' · Account holder '+(bank.account_holder||'Not supplied')+' · '+(bank.account_type||'Type not supplied')+' · Account '+mask(bank.account_number));
      profileRows.push('Application submitted: '+(app.submitted_at?new Date(app.submitted_at).toLocaleString():'Date unavailable'));
      if(app.review_note)profileRows.push('Review note: '+app.review_note);
    }else profileRows.push('No completed onboarding application has been submitted by this driver yet.');
    for(const value of profileRows){const row=document.createElement('p');row.textContent=value;reviewPanel.append(row);}
    const vehiclePanel=document.createElement('section');vehiclePanel.className='admin-vehicle-verification';
    const vehicleTitle=document.createElement('strong');vehicleTitle.textContent='Verified vehicle & payload capacity';
    const vehicleStatus=document.createElement('p');vehicleStatus.className='vehicle-verification-status';
    const currentVehicleState=driver.vehicle_verification_status||'pending';
    vehicleStatus.textContent='Vehicle review: '+currentVehicleState.replaceAll('_',' ')+' · Customer availability only counts verified vehicles.';
    const vehicleClass=document.createElement('select');vehicleClass.setAttribute('aria-label','Verified vehicle class');
    for(const [value,label] of [['','Choose verified class'],['motorbike','Motorbike'],['sa_van','SA Van'],['bakkie','Bakkie'],['closed_truck_4t','4-ton closed truck'],['freight_truck_8t','8-ton freight truck']]){
      const option=document.createElement('option');option.value=value;option.textContent=label;vehicleClass.append(option);
    }
    vehicleClass.value=driver.verified_vehicle_class||'';
    const capacity=document.createElement('input');capacity.type='number';capacity.min='0.01';capacity.max='80';capacity.step='0.01';capacity.value=driver.verified_vehicle_capacity_tons??'';capacity.placeholder='Verified payload capacity (tonnes)';capacity.setAttribute('aria-label','Verified payload capacity in tonnes');
    const evidence=document.createElement('p');evidence.textContent='Before verifying, inspect the approved vehicle registration certificate and current vehicle licence disc. Enter payload capacity from reliable vehicle documentation; do not use gross vehicle mass (GVM) as payload capacity.';
    const verifyVehicle=document.createElement('button');verifyVehicle.type='button';verifyVehicle.textContent='Verify vehicle and capacity';
    verifyVehicle.addEventListener('click',async()=>{
      if(!vehicleClass.value){status.textContent='Choose the vehicle class supported by the reviewed documents.';return;}
      const tonnes=Number(capacity.value);
      if(!Number.isFinite(tonnes)||tonnes<=0){status.textContent='Enter a valid verified payload capacity in tonnes.';return;}
      if(!window.confirm('Confirm that the vehicle certificate and current licence disc have been reviewed, and that the selected class and payload capacity are supported by the documents. This action will be audited.'))return;
      verifyVehicle.disabled=true;
      try{await call('POST',{action:'set_vehicle_verification',user_id:driver.user_id,status:'verified',verified_vehicle_class:vehicleClass.value,verified_vehicle_capacity_tons:tonnes});status.textContent='Vehicle class and payload capacity verified. Driver eligibility is checked separately.';await load();}
      catch(error){status.textContent=error.message;}
      finally{verifyVehicle.disabled=false;}
    });
    const rejectVehicle=document.createElement('button');rejectVehicle.type='button';rejectVehicle.textContent='Reject vehicle verification';
    rejectVehicle.addEventListener('click',async()=>{
      const reason=window.prompt('Enter why the vehicle or payload evidence is not acceptable (required):');
      if(reason===null)return;
      if(reason.trim().length<3){status.textContent='Enter a rejection reason of at least 3 characters.';return;}
      rejectVehicle.disabled=true;
      try{await call('POST',{action:'set_vehicle_verification',user_id:driver.user_id,status:'rejected',reason:reason.trim()});status.textContent='Vehicle verification rejected and recorded. This vehicle is excluded from Customer availability.';await load();}
      catch(error){status.textContent=error.message;}
      finally{rejectVehicle.disabled=false;}
    });
    vehiclePanel.append(vehicleTitle,vehicleStatus,vehicleClass,capacity,evidence,verifyVehicle,rejectVehicle);
    reviewPanel.append(vehiclePanel);
    const pendingForDriver=unclassified||[];
    const pendingTitle=document.createElement('strong');pendingTitle.textContent='Unclassified uploads · '+pendingForDriver.length;
    reviewPanel.append(pendingTitle);
    if(pendingForDriver.length){
      const pendingHint=document.createElement('p');pendingHint.textContent='These private uploads belong to this driver. Classify each file here before normal document verification.';reviewPanel.append(pendingHint);
      const pendingContainer=document.createElement('div');pendingContainer.className='driver-pending-upload-list';reviewPanel.append(pendingContainer);
      renderPendingUploads(pendingForDriver,pendingContainer,driver);
    }else{const none=document.createElement('p');none.textContent='No unclassified uploads for this driver.';reviewPanel.append(none);}
    const docsTitle=document.createElement('strong');docsTitle.textContent='Verification documents';
    reviewPanel.append(docsTitle);
    const docs=driver.documents||[];
    if(!docs.length){const missing=document.createElement('p');missing.textContent='No documents uploaded yet.';reviewPanel.append(missing);}
    for(const doc of docs){
      const row=document.createElement('p');
      row.textContent=doc.document_type.replaceAll('_',' ')+' · '+doc.review_status+' · '+doc.original_name+(doc.rejection_reason?' · Rejection reason: '+doc.rejection_reason:'')+' ';
      if(doc.signed_url){const link=document.createElement('a');link.href=doc.signed_url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='View securely';row.append(link);}
      reviewPanel.append(row);
      if(doc.review_status!=='accepted'){
        const accept=document.createElement('button');accept.type='button';accept.textContent='Accept document';
        accept.addEventListener('click',()=>reviewDocument(driver,doc,'accepted',accept));reviewPanel.append(accept);
      }
      if(doc.review_status!=='rejected'){
        const reject=document.createElement('button');reject.type='button';reject.textContent='Reject document';
        reject.addEventListener('click',()=>{const reason=window.prompt('Enter the reason this document is being rejected (required):');if(reason===null)return;if(reason.trim().length<3){status.textContent='Enter a rejection reason of at least 3 characters.';return;}reviewDocument(driver,doc,'rejected',reject,reason.trim());});reviewPanel.append(reject);
      }
    }
    const approval=driverApprovalChecklist(driver);
    const complianceTitle=document.createElement('strong');complianceTitle.textContent='Final approval checklist · 4 mandatory document categories';reviewPanel.append(complianceTitle);
    const background=document.createElement('p');
    background.textContent='Criminal background clearance: '+(approval.backgroundCleared?'Confirmed by Admin':'Not confirmed');
    reviewPanel.append(background);
    const backgroundNote=document.createElement('p');
    backgroundNote.textContent='Only confirm clearance after the official background check has been completed and reviewed. This confirmation is recorded in the verification audit.';
    reviewPanel.append(backgroundNote);
    const backgroundButton=document.createElement('button');backgroundButton.type='button';
    backgroundButton.textContent=approval.backgroundCleared?'Revoke background clearance':'Confirm background clearance';
    backgroundButton.addEventListener('click',async()=>{
      const next=!approval.backgroundCleared;
      const prompt=next
        ?'Confirm that you have reviewed the official background-check result and it clears this driver. This action will be recorded.'
        :'Revoke this driver’s background clearance? They will no longer qualify for activation.';
      if(!window.confirm(prompt))return;
      backgroundButton.disabled=true;
      try{
        await call('POST',{user_id:driver.user_id,action:'set_background_clearance',cleared:next});
        status.textContent=next?'Background clearance confirmed.':'Background clearance revoked.';
        await load();
      }catch(error){status.textContent=error.message;}
      finally{backgroundButton.disabled=false;}
    });
    reviewPanel.append(backgroundButton);
    const checklist=document.createElement('ul');checklist.className='driver-approval-checklist';
    const backgroundItem=document.createElement('li');backgroundItem.textContent=(approval.backgroundCleared?'✓ ':'○ ')+'Criminal background clearance';checklist.append(backgroundItem);
    for(const item of approval.missing){const li=document.createElement('li');li.textContent='○ '+item;checklist.append(li);}
    if(driver.staging_test_driver){const testOnly=document.createElement('li');testOnly.textContent='TEST ONLY · This account stays pending and offline. It can receive assignments only from allowlisted staging customers during its temporary test window.';checklist.append(testOnly);}else if(!approval.missing.length&&approval.backgroundCleared){const ready=document.createElement('li');ready.textContent='✓ All visible approval requirements are satisfied. The server will run its final eligibility checks.';checklist.append(ready);}
    reviewPanel.append(checklist);
    const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>review(driver,action,b));reviewPanel.append(b);return b;};
    if(driver.verification_status!=='approved'){
      const testAccessActive=driver.staging_test_driver&&driver.staging_test_access===true&&(!driver.staging_test_access_expires_at||new Date(driver.staging_test_access_expires_at).getTime()>Date.now());
      const approveButton=button(testAccessActive?'Staging test dispatch enabled':driver.staging_test_driver?'Enable staging test dispatch':'Approve driver','approve');
      approveButton.disabled=testAccessActive||(!driver.staging_test_driver&&(!approval.backgroundCleared||approval.missing.length>0));
      if(approveButton.disabled)approveButton.title='Complete the approval checklist before activation.';
    }
    if(driver.verification_status!=='rejected')button('Reject application','reject');
    if(driver.verification_status==='approved')button('Suspend driver','suspend');
    list.append(card);
  }
  function renderDirectory(){
    const total=allDrivers.length, pending=allDrivers.filter(d=>d.verification_status!=='approved'&&d.verification_status!=='rejected').length;
    const approved=allDrivers.filter(d=>d.verification_status==='approved').length;
    const incomplete=allDrivers.filter(d=>!d.application||!d.application.submitted_at).length;
    const needsDocs=pendingUploads.length;
    stats.innerHTML='';
    for(const [value,label] of [[total,'Total drivers'],[pending,'Pending review'],[approved,'Approved'],[incomplete,'Incomplete profiles'],[needsDocs,'Uploads to classify']]){
      const tile=document.createElement('div');tile.className='driver-stat-tile';const number=document.createElement('strong');number.textContent=String(value);const caption=document.createElement('span');caption.textContent=label;tile.append(number,caption);stats.append(tile);
    }
    const term=search.value.trim().toLowerCase(),filter=statusFilter.value;
    const filtered=allDrivers.filter(d=>{
      const text=[d.user_profiles?.full_name,d.phone,d.vehicle_registration,d.license_number,d.user_id].join(' ').toLowerCase();
      const docs=pendingUploads.some(u=>u.driver_user_id===d.user_id);
      const statusMatch=filter==='all'||(filter==='pending'?d.verification_status!=='approved'&&d.verification_status!=='rejected':filter==='approved'?d.verification_status==='approved':filter==='rejected'?d.verification_status==='rejected':filter==='incomplete'?(!d.application||!d.application.submitted_at):filter==='documents'?docs:false);
      return statusMatch&&(!term||text.includes(term));
    });
    const size=Number(pageSize.value)||25,pages=Math.max(1,Math.ceil(filtered.length/size));currentPage=Math.min(currentPage,pages);
    list.replaceChildren();
    const start=(currentPage-1)*size;
    for(const driver of filtered.slice(start,start+size)){
      const mine=pendingUploads.filter(u=>u.driver_user_id===driver.user_id);
      render(driver,mine);
    }
    pageLabel.textContent=filtered.length?('Showing '+(start+1)+'–'+Math.min(start+size,filtered.length)+' of '+filtered.length+' · Page '+currentPage+' / '+pages):'No matching drivers';
    previous.disabled=currentPage<=1;next.disabled=currentPage>=pages;
  }
  search.addEventListener('input',()=>{currentPage=1;renderDirectory();});
  statusFilter.addEventListener('change',()=>{currentPage=1;renderDirectory();});
  pageSize.addEventListener('change',()=>{currentPage=1;renderDirectory();});
  previous.addEventListener('click',()=>{currentPage=Math.max(1,currentPage-1);renderDirectory();});
  next.addEventListener('click',()=>{currentPage++;renderDirectory();});
  qualityFilter.addEventListener('change',()=>{if(active)isAdmin&&load();});
  refresh.addEventListener('click',load);
  document.addEventListener('account-ready',event=>{
    active=true;isAdmin=event.detail.role==='admin';
    if(!isAdmin){status.textContent='Only company administrators can approve driver applications.';return;}
    load();
  });
  document.addEventListener('account-cleared',()=>{active=false;isAdmin=false;epoch++;allDrivers=[];pendingUploads=[];list.replaceChildren();stats.replaceChildren();status.textContent='';});
}

})();
