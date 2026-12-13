(() => {
  const root = document.querySelector('#industry-briefing-admin');
  if (!root) return;
  const report = {
    title: 'Weekly Logistics & Transport Industry Briefing',
    date: '13 December 2026',
    summary: 'The main signals this week are Transnet’s recovery after a cyber incident, severe but improving Lebombo freight congestion, and record seasonal parcel volumes in major overseas markets.',
    items: [
      {group:'South Africa',title:'Transnet container terminals recover after cyber incident',facts:'Transnet Port Terminals said its container terminals had fully resumed operations by 8 December. The investigation into the cyber threat continued. Reuters had reported operations at about 70% capacity on 8 December, before the subsequent full-recovery statement.',why:'A technology outage at a major logistics node can ripple through importers, retailers and downstream transport. Platform availability, account security, backups and incident communications should be treated as core operations.',source:'Transnet Port Terminals statement (9 Dec)',url:'https://www.transnet.net/getFile.ashx?id=36337'},
      {group:'South Africa',title:'Lebombo border congestion disrupted regional freight',facts:'On 11 December, SABC reported truck queues exceeding 40 km and drivers describing delays and safety concerns. The Border Management Authority reported processing roughly 1,500–2,000 trucks daily during the surge. By 12–13 December, authorities and SABC reported improved cargo movement and major cargo backlogs cleared, although queues remained a watch item.',why:'Border delays can create missed delivery windows, extra driver hours and security exposure. Avoid fixed cross-border delivery promises without live confirmation; make waiting time and route risk transparent.',source:'SABC News (11 Dec) and Border Management Authority (9 Dec)',url:'https://www.sabcnews.com/sabcnews/1188205-2/'},
      {group:'South Africa',title:'Courier competition is measurable and uneven',facts:'A public third-party courier-intelligence snapshot on 13 December tracked 17 providers and compared price competitiveness, API availability and route coverage. Its ranking is not a regulator’s assessment and should be treated as one market signal.',why:'Benchmark comparable routes and vehicle types rather than copying a headline fare. Track contribution margin after driver share, payment fees, support and vehicle operating costs.',source:'DeliverAI South African Courier Intelligence (13 Dec)',url:'https://www.deliverai.co.za/insights/weekly'},
      {group:'Global',title:'Peak-season parcel volumes are testing delivery capacity',facts:'An Post’s Dublin parcel hub was reported to process about 100,000 parcels daily during the Christmas peak. Royal Mail reported a record 8.7 million parcels delivered in one day on 9 December, supported by seasonal staff, extra vans and sorting capacity.',why:'Seasonal surges reward operators that plan driver availability, dispatch capacity and customer communications ahead of time. A modest peak plan can include driver availability forecasts, order cut-off times, overflow rules and proactive delay notifications.',source:'The Times – An Post hub; Post & Parcel – Royal Mail',url:'https://postandparcel.info/163542/news/e-commerce/royal-mail-weve-seen-our-busiest-day-ever/'}
    ],
    watch: [
      'Transnet: whether normal service levels hold and the cyber investigation identifies wider customer or data impacts.',
      'Lebombo: whether truck queues and N4 safety risks remain controlled after the reported improvement.',
      'Festive demand: driver availability, failed deliveries, peak surcharges and customer expectations.',
      'Fuel and operating costs: monitor official monthly fuel adjustments and update vehicle-level cost assumptions.',
      'Regulation: changes to driver documentation, vehicle compliance, insurance and cross-border requirements.',
      'Delivery technology: affordable route optimisation, dispatch automation and AI-assisted customer support.'
    ],
    actions: [
      'Protect the launch: test customer and driver sign-in, booking, payment confirmation, tracking and delivery completion end to end.',
      'Build driver confidence: communicate commission, earnings, subscription benefits and job-allocation rules clearly.',
      'Protect unit economics: measure completed-job margin by vehicle class and distance band before scaling promotions.',
      'Prepare for business accounts: create a local-business offer with clear service areas, collection windows and proof of delivery.',
      'Keep AI practical: use it to help answer routine questions and surface delayed or failed jobs, with human escalation.'
    ]
  };
  const status = root.querySelector('#industry-briefing-status');
  const email = root.querySelector('#industry-briefing-email');
  const text = [
    report.title + ' — ' + report.date, report.summary, '',
    'WHAT HAPPENED / WHY IT MATTERS',
    ...report.items.flatMap(x => [x.group + ': ' + x.title, 'Reported: ' + x.facts, 'SwiftHaul implication: ' + x.why, 'Source: ' + x.url, '']),
    'WHAT TO WATCH NEXT', ...report.watch.map(x => '• ' + x), '',
    'FOUNDER ACTIONS', ...report.actions.map((x,i) => (i+1)+'. '+x),
    '', 'Analysis for SwiftHaul SA management. Facts are attributed to linked sources; implications and recommendations are editorial analysis.'
  ].join('\n');
  root.querySelector('#industry-briefing-email-send').addEventListener('click', () => {
    const address = email.value.trim();
    if (!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      status.textContent = 'Enter a valid recipient email address.';
      email.focus();
      return;
    }
    const subject = encodeURIComponent('SwiftHaul SA | Weekly Logistics Briefing | ' + report.date);
    const body = encodeURIComponent(text + '\n\nTo include the branded PDF, download it from this page and attach it to your email.');
    window.location.href = 'mailto:' + encodeURIComponent(address) + '?subject=' + subject + '&body=' + body;
    status.textContent = 'Your email app should open with the briefing drafted. Download and attach the PDF before sending.';
  });
  root.querySelector('#industry-briefing-pdf').addEventListener('click', () => {
    const JsPDF = window.jspdf?.jsPDF;
    if (!JsPDF) { status.textContent = 'PDF generator is still loading. Please try again in a moment.'; return; }
    const pdf = new JsPDF({unit:'mm',format:'a4'});
    const pageW = 210, left=16, right=16, width=pageW-left-right;
    let y=43;
    const graphite=[24,33,43], silver=[199,208,218], ink=[38,50,62], muted=[102,117,134];
    const header = () => {
      pdf.setFillColor(...graphite); pdf.rect(0,0,210,32,'F');
      pdf.setTextColor(255,255,255); pdf.setFont('helvetica','bolditalic'); pdf.setFontSize(20); pdf.text('SwiftHaul',16,19);
      pdf.setDrawColor(...silver); pdf.setLineWidth(0.8); pdf.line(66,10,69,25); pdf.line(72,10,75,25);
      pdf.setTextColor(...silver); pdf.text('SA',79,19); pdf.setFont('helvetica','normal'); pdf.setFontSize(7);
      pdf.text('LOGISTICS • TRANSPORT • DELIVERY',194,13,{align:'right'}); pdf.text('swifthaul-sa.co.za',194,19,{align:'right'});
      pdf.setDrawColor(...silver); pdf.line(16,285,194,285); pdf.setTextColor(...muted); pdf.setFontSize(7);
      pdf.text('SwiftHaul//SA | Management industry briefing | South Africa',16,290);
      pdf.text('Page '+pdf.internal.getNumberOfPages(),194,290,{align:'right'});
    };
    const ensure = h => { if(y+h>277){pdf.addPage();header();y=43;} };
    const para = (value, size=8.5, leading=4.1, bold=false, color=ink) => {
      pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...color);
      const lines=pdf.splitTextToSize(value,width);
      ensure(lines.length*leading+2);pdf.text(lines,left,y);y+=lines.length*leading+2;
    };
    header();
    pdf.setFont('helvetica','bold');pdf.setFontSize(17);pdf.setTextColor(...graphite);pdf.text(report.title,16,y);y+=8;
    para('Week ending '+report.date+' | Prepared for SwiftHaul SA leadership | South Africa first',7.8,3.8,false,muted);
    pdf.setFillColor(241,244,247);pdf.setDrawColor(...silver);pdf.roundedRect(16,y,178,23,2,2,'FD');y+=6;
    para(report.summary,8.5,4.2,true,graphite);y+=5;
    para('1. WHAT HAPPENED',12,5,true,graphite);
    report.items.forEach(item=>{
      para(item.group.toUpperCase()+' — '+item.title,9.5,4.3,true,graphite);
      para('Reported facts: '+item.facts);
      para('Why it matters to SwiftHaul: '+item.why);
      para('Source: '+item.url,7.3,3.6,false,[49,91,130]);y+=2;
    });
    para('2. WHY IT MATTERS TO SWIFTHAUL SA',12,5,true,graphite);
    [['Platform resilience','Prioritise secure authentication, monitoring, backups, graceful failure states and service-status communication.'],['Driver operations','Use verified onboarding, availability controls, proof of delivery and incident reporting.'],['Pricing & margins','Review motorbike, bakkie/panel-van and truck fares against actual costs and driver payouts.'],['Customer experience','Set realistic ETAs, send proactive delay updates and make failed-delivery resolution straightforward.'],['Growth','Approach local retailers, wholesalers and SMEs needing flexible local delivery capacity.']].forEach(([a,b])=>{para(a,8.7,4,true,graphite);para(b);});
    para('3. WHAT TO WATCH NEXT',12,5,true,graphite);report.watch.forEach(x=>para('• '+x));
    para('4. RECOMMENDED FOUNDER ACTIONS',12,5,true,graphite);report.actions.forEach((x,i)=>para((i+1)+'. '+x));
    y+=3;pdf.setFillColor(241,244,247);pdf.roundedRect(16,y,178,21,2,2,'FD');y+=6;
    para('BOTTOM LINE',9,4,true,graphite);
    para('SwiftHaul’s opportunity is to become a dependable, transparent and flexible local delivery partner. The best near-term advantage is reliable execution, sensible pricing and customer trust.');
    para('Editorial note: Facts are attributed to linked sources. Business implications and recommendations are analysis for SwiftHaul SA, not statements made by the sources.',7.2,3.6,false,muted);
    pdf.save('SwiftHaul-SA-Weekly-Logistics-Briefing-2026-12-13.pdf');
    status.textContent = 'Your branded SwiftHaul PDF has been downloaded.';
  });
})();