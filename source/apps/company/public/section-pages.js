(() => {
  const root = document.querySelector('body[data-app="company"] #workspace .page');
  if (!root) return;
  const nav = root.querySelector('.section-links');
  const navigationDisclosure = root.querySelector('.workspace-navigation');
  if (navigationDisclosure) navigationDisclosure.open = window.matchMedia('(min-width: 761px)').matches;
  const heading = root.querySelector('.page-heading h1');
  const description = root.querySelector('.page-heading .subtle');
  const stats = root.querySelector('.stats');
  const grid = root.querySelector('.workspace-grid');
  const dispatches = root.querySelector('#dispatches');
  const drivers = root.querySelector('#drivers');
  const account = root.querySelector('#account-details');
  const refunds = root.querySelector('#refunds');
  const payouts = root.querySelector('#payouts');
  const offers = root.querySelector('#offer-dispatch');
  const finance = root.querySelector('#financial-dashboard');
  const insurance = root.querySelector('#insurance-management');
  const reports = document.createElement('section');
  reports.id = 'monthly-reports';
  reports.className = 'panel';
  reports.innerHTML = '<h2>Delivery performance reports</h2><p class="subtle">Choose a South African date range (up to 366 days). Completed figures include only paid deliveries with verified recipient PIN and no recorded refund.</p><div class="report-date-range"><label for="report-from">From<input id="report-from" type="date" required></label><label for="report-to">To<input id="report-to" type="date" required></label><button type="button" id="run-delivery-report">Run report</button><button type="button" id="download-delivery-report" disabled>Download CSV</button></div><p id="report-status" role="status" aria-live="polite">Sign in as an administrator and run a date-filtered report.</p><div id="delivery-report-results" class="delivery-report-results"></div>';
  finance?.insertAdjacentElement('afterend', reports);
  const reportStatus = reports.querySelector('#report-status');
  const reportFrom = reports.querySelector('#report-from');
  const reportTo = reports.querySelector('#report-to');
  const reportResults = reports.querySelector('#delivery-report-results');
  const downloadReport = reports.querySelector('#download-delivery-report');
  const localDate = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const today = new Date();
  reportFrom.value = localDate(new Date(today.getFullYear(), today.getMonth(), 1));
  reportTo.value = localDate(today);
  let latestReport = null;
  const zar = cents => 'R' + (Number(cents || 0) / 100).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2});
  const renderReportMetric = (label,value) => {
    const card=document.createElement('article');card.className='stat';
    const name=document.createElement('span');name.textContent=label;
    const number=document.createElement('strong');number.textContent=value;
    card.append(name,number);reportResults.append(card);
  };
  reports.querySelector('#run-delivery-report').addEventListener('click', async event => {
    const button=event.currentTarget;
    const from=reportFrom.value,to=reportTo.value;
    if(!from||!to||from>to){reportStatus.textContent='Choose a valid start and end date.';return;}
    button.disabled=true;downloadReport.disabled=true;latestReport=null;reportResults.replaceChildren();
    reportStatus.textContent='Loading date-filtered delivery report…';
    try{
      const client=window.swiftHaulSupabase;
      if(!client)throw new Error('Secure administrator connection is unavailable. Sign in again.');
      const {data,error}=await client.functions.invoke('admin-financials?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to),{method:'GET'});
      if(error||data?.error)throw new Error(data?.error||error?.message||'Delivery report unavailable.');
      latestReport=data;downloadReport.disabled=false;
      renderReportMetric('Bookings created',String(data.bookings_created||0));
      renderReportMetric('Verified completed deliveries',String(data.completed_deliveries||0));
      renderReportMetric('Failed deliveries',String(data.failed_deliveries||0));
      renderReportMetric('Delivered but not yet eligible',String(data.completed_without_verified_paid_settlement||0));
      renderReportMetric('Eligible delivery gross',zar(data.delivery_gross_cents));
      renderReportMetric('Driver share target · 75%',zar(data.driver_share_target_75_cents));
      renderReportMetric('Actual driver earnings ledger',zar(data.driver_earnings_ledger_cents));
      renderReportMetric('Platform share target · 25%',zar(data.platform_share_target_25_cents));
      renderReportMetric('Voucher discounts',zar(data.voucher_discounts_cents));
      const statusCounts=document.createElement('p');statusCounts.className='subtle';
      statusCounts.textContent='Current booking statuses for bookings created in this period: '+Object.entries(data.bookings_by_current_status||{}).map(([k,v])=>k+': '+v).join(' · ');
      reportResults.append(statusCounts);
      const failures=document.createElement('p');failures.className='subtle';
      failures.textContent='Failed delivery reasons: '+(Object.entries(data.failure_reasons||{}).map(([k,v])=>k+': '+v).join(' · ')||'None recorded');
      reportResults.append(failures);
      const note=document.createElement('p');note.className='subtle';note.textContent=data.note||'';
      reportResults.append(note);
      reportStatus.textContent='Report ready for '+from+' to '+to+' (Africa/Johannesburg).';
    }catch(error){reportStatus.textContent=error.message||'Unable to load delivery report.';}
    finally{button.disabled=false;}
  });
  downloadReport.addEventListener('click',()=>{
    if(!latestReport)return;
    const data=latestReport;
    const rows=[
      ['SwiftHaul SA delivery performance report'],['From',data.report.from],['To',data.report.to],['Timezone',data.report.timezone],['Generated at',data.report.generated_at],
      ['Metric','Value'],['Bookings created',data.bookings_created],['Verified completed deliveries',data.completed_deliveries],
      ['Failed deliveries',data.failed_deliveries],['Delivered without verified paid settlement',data.completed_without_verified_paid_settlement],
      ['Eligible delivery gross (ZAR)',Number(data.delivery_gross_cents||0)/100],['Driver share target 75% (ZAR)',Number(data.driver_share_target_75_cents||0)/100],
      ['Actual driver earnings ledger (ZAR)',Number(data.driver_earnings_ledger_cents||0)/100],['Platform share target 25% (ZAR)',Number(data.platform_share_target_25_cents||0)/100],
      ['Voucher discounts (ZAR)',Number(data.voucher_discounts_cents||0)/100],['Current booking statuses',JSON.stringify(data.bookings_by_current_status||{})],
      ['Failure reasons',JSON.stringify(data.failure_reasons||{})],['Accounting note',data.note||'']
    ];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='swifthaul-delivery-performance-'+data.report.from+'-to-'+data.report.to+'.csv';a.click();URL.revokeObjectURL(url);
  });
  const pages = {
    overview: { title:'Operations overview.', description:'A company-wide snapshot of delivery activity and fleet availability.', show:['stats'] },
    dispatch: { title:'Dispatch desk.', description:'Monitor assigned deliveries and inspect planned pickup-to-drop-off routes.', show:['dispatches'] },
    drivers: { title:'Driver management.', description:'Review driver availability, applications and verification information.', show:['drivers'] },
    customers: { title:'Customer Directory.', description:'Search individual customer accounts, inspect delivery history and export authorised records.', show:['customers'] },
    refunds: { title:'Cancellations & refunds.', description:'Review customer cancellation requests and refund records.', show:['refunds'] },
    payouts: { title:'Driver payouts.', description:'Review payout requests and record completed manual EFT payments.', show:['payouts'] },
    'cash-reconciliation': { title:'Cash reconciliation.', description:'Verify driver cash deposits against company bank records and clear cash-held liabilities.', show:['cash-reconciliation'] },
    offers: { title:'Delivery offer dispatch.', description:'Manage premium-first offers for eligible unassigned deliveries.', show:['offers'] },
    finance: { title:'Financial dashboard.', description:'Review reconciled platform, driver, payment and payout figures.', show:['finance'] },
    paystack: { title:'Paystack balance & funding.', description:'Fund SwiftHaul’s Paystack balance and reconcile available funds for payouts and refunds.', show:['paystack'] },
    reports: { title:'Delivery performance reports.', description:'Review date-filtered completed deliveries, failed deliveries and the driver/platform split.', show:['reports'] },
    insurance: { title:'Driver insurance management.', description:'Verify Premium eligibility and manage insurer-issued driver policies.', show:['insurance'] },
    'insurance-claims': { title:'Insurance claims review.', description:'Review dispatch-bound GPS evidence, route compliance and insurer decisions.', show:['insurance-claims'] },
    deletions: { title:'Account deletion requests.', description:'Review customer and driver account closure requests while protecting active deliveries and financial records.', show:['deletions'] },
    notifications: { title:'Notifications & sign-up activity.', description:'Review customer registrations, driver applications, WhatsApp and SMS delivery receipts, automatic fallback and failed-message retries.', show:['notifications','signup-notifications','notification-broadcast','whatsapp-inbound-activity'] },
    'delivery-messages': { title:'Delivery messages.', description:'Review private Customer–Driver delivery conversations and send secure in-app replies.', show:['delivery-messages'] },
    'dash-rewards': { title:'Dash Rewards verification.', description:'Verify customer game milestones and approve or reject discount rewards.', show:['dash-rewards'] },
    'legal-register': { title:'Legal & consent register.', description:'Review recorded customer booking and driver onboarding terms acceptance. Records are read-only.', show:['legal-register'] },
    'marketing-consent': { title:'Email marketing consent register.', description:'Review and export proof of optional promotional email consent and unsubscribe events.', show:['marketing-consent'] },
    'marketing-centre': { title:'Marketing Centre.', description:'Prepare and preview promotional campaigns against verified marketing consent.', show:['marketing-centre'] },
    'human-support': { title:'Human Support.', description:'Review and respond to customer and Driver escalations in SwiftHaul Human Support.', show:['human-support'] },
    'cargo-review': { title:'Vehicle & cargo verification.', description:'Review Driver vehicle payload records, parcel measurements and combined-load evidence.', show:['cargo-review'] },
    training: { title:'Driver Learning Centre approval.', description:'Review the mandatory driver training modules and approve a controlled pilot version.', show:['training'] },
    account: { title:'Company account.', description:'Company administrator profile and support information.', show:['account'] }
  };
  const nodes = { stats, dispatches, drivers, customers: root.querySelector('#customer-directory'), account, refunds, payouts, offers, finance, paystack: root.querySelector('#paystack-balance'), reports, insurance, "insurance-claims": root.querySelector("#insurance-claims-admin"), deletions: root.querySelector("#account-deletions"), notifications: root.querySelector("#notification-audit"), "signup-notifications": root.querySelector("#signup-notifications"), "whatsapp-inbound-activity": root.querySelector("#whatsapp-inbound-activity"), "notification-broadcast": root.querySelector("#notification-broadcast"), "delivery-messages": root.querySelector("#admin-delivery-messages"), "cash-reconciliation": root.querySelector("#cash-reconciliation"), "dash-rewards": root.querySelector("#dash-rewards-admin"), "legal-register": root.querySelector("#legal-acceptance-register"), "marketing-consent": root.querySelector("#marketing-consent-admin"), "marketing-centre": root.querySelector("#marketing-centre"), "human-support": root.querySelector("#human-support-admin"), "cargo-review": root.querySelector("#cargo-review"), training: root.querySelector("#driver-training-admin") };
  function render(key, updateUrl) {
    const page = pages[key] || pages.overview;
    root.classList.toggle('company-alerts-page', key === 'notifications');
    Object.entries(nodes).forEach(([name,node]) => { if(node) node.hidden = !page.show.includes(name); });
    // The live driver map is an overview tool, not part of the Alerts workspace.
    root.querySelectorAll('h2,h3').forEach(label => {
      if ((label.textContent || '').trim().toLowerCase() === 'nearby online drivers') {
        const card = label.closest('.panel, section, article');
        if (card) card.hidden = key !== 'overview' && key !== 'drivers';
      }
    });
    if (grid) grid.hidden = ![dispatches,drivers,account].some(node => node && !node.hidden);
    const aside = grid?.querySelector('aside');
    if (aside) aside.hidden = ![drivers,account].some(node => node && !node.hidden);
    grid?.classList.toggle('is-single-panel',Boolean(aside?.hidden));
    if (heading) heading.textContent = page.title;
    if (description) description.textContent = page.description;
    const navCurrent = nav?.closest('.workspace-navigation')?.querySelector('[data-nav-current]');
    if (navCurrent) navCurrent.textContent = page.title.replace(/\.$/,'');
    nav?.querySelectorAll('a').forEach(link => {
      const selected = link.dataset.page === key;
      link.classList.toggle('is-active',selected);
      if(selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    });
    document.title = 'SwiftHaul SA · Company · ' + page.title.replace(/\.$/,'');
    if(updateUrl) history.pushState({page:key},'', '?page='+encodeURIComponent(key));
    // Keep the navigation available and preserve the operator's scroll position.
    if(key==='legal-register') window.swiftHaulLegalRegisterLoad?.();
    if(key==='marketing-consent') window.swiftHaulMarketingConsentLoad?.();
    if(key==='human-support') window.swiftHaulSupportLoad?.();
    if(key==='delivery-messages') window.swiftHaulAdminMessagesLoad?.();
    if(key==='training') window.swiftHaulTrainingAdminLoad?.();
  }
  // The bottom navigation is the mobile primary navigation; keep the full directory closed there.
  const navigationDetails = nav?.closest('details.workspace-navigation');
  const syncNavigation = () => {
    if (navigationDetails) navigationDetails.open = window.matchMedia('(min-width: 761px)').matches;
  };
  syncNavigation();
  window.addEventListener('resize', syncNavigation, {passive:true});
  // Delegate from the document rather than the navigation element. This
  // remains reliable when responsive workspace wrappers or other capture
  // handlers are introduced around the navigation.
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const link = target?.closest('a[data-page]');
    if (!link || !root.contains(link) || !pages[link.dataset.page]) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    render(link.dataset.page,true);
  }, true);
  window.addEventListener('popstate',() => render(new URLSearchParams(location.search).get('page') || 'overview',false));
  render(new URLSearchParams(location.search).get('page') || 'overview',false);
  window.swiftHaulCompanyNavigate = key => {
    if (!Object.prototype.hasOwnProperty.call(pages,key)) return false;
    render(key,true);
    return true;
  };
})();