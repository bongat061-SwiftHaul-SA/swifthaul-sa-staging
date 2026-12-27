'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'public', 'customer-guide.html'), 'utf8');
const customerHtml = fs.readFileSync(path.join(root, 'public', 'customer.html'), 'utf8');
const content = JSON.parse(fs.readFileSync(path.join(root, 'public', 'customer-guide-content.json'), 'utf8'));
const customerPages = fs.readFileSync(path.join(root, 'public', 'customer-pages.js'), 'utf8');
const bookingWizard = fs.readFileSync(path.join(root, 'public', 'booking-wizard.js'), 'utf8');
const code = fs.readFileSync(path.join(root, 'public', 'customer-code-of-conduct.html'), 'utf8');
const build = fs.readFileSync(path.join(root, 'scripts', 'build-pages.cjs'), 'utf8');
const android = fs.readFileSync(path.join(root, '..', '.github', 'workflows', 'build-staging-android-apks.yml'), 'utf8');
const androidDownloadInstaller = fs.readFileSync(path.join(root, 'scripts', 'install-android-pdf-download-listener.py'), 'utf8');
const welcomeEmail = fs.readFileSync(path.join(root, 'supabase', 'functions', 'customer-welcome-notify', 'index.ts'), 'utf8');

if (content.version !== '1.0.0' || content.pages.length !== 2) throw new Error('Customer Guide must be a two-page version 1.0.0 brochure.');
for (const phrase of ['BEFORE BOOKING','DURING DELIVERY','AT HANDOVER','AFTER DELIVERY','NEED HELP?']) {
  if (!content.pages.some(page => page.sections.some(section => section.heading === phrase))) throw new Error('Missing Customer Guide section: ' + phrase);
}
if (!page.includes('customer-guide-content.json')) throw new Error('Customer Guide page must use the canonical JSON content.');
if (!page.includes('customer-guide/downloads/v1.0.0/customer-guide.pdf')) throw new Error('Customer Guide page must expose the hosted PDF.');
if (!page.includes('window.print()')) throw new Error('Customer Guide must retain browser Print / Save as PDF.');
if (!customerHtml.includes('booking-wizard.js?v=customer-responsibilities-20261226-v1')) throw new Error('Customer booking review cache version must refresh.');
if (!customerHtml.includes('customer-guide.css?v=customer-guide-help-safety-20261226-v1')) throw new Error('Customer Help and Safety styles must load.');
if (!code.includes('Draft for legal review')) throw new Error('Full Customer Code must remain labelled as a draft pending legal review.');
for (const phrase of ['Customer Guide · Help &amp; Safety','data-customer-help-safety','customer-guide.html','physically received the parcel']) {
  if (!customerPages.includes(phrase)) throw new Error('Customer app is missing Customer Guide integration: ' + phrase);
}
if (!customerPages.includes('customer-code-of-conduct.html')) throw new Error('Existing full Customer Code link must remain available.');
if (!customerPages.includes('data-customer-code-link') || !customerPages.includes('Customer Code of Conduct')) throw new Error('Customer account must expose the full Customer Code link.');
if (!bookingWizard.includes('Full Customer Code of Conduct') || !bookingWizard.includes('customer-code-of-conduct.html')) throw new Error('Booking review must link to the full Customer Code of Conduct.');
if (!bookingWizard.includes('booking-terms-accepted') || !bookingWizard.includes('terms_conditions_accepted')) throw new Error('Customer Code integration must preserve required booking protection and general Terms acknowledgements.');
if (!bookingWizard.includes('Read Customer Responsibilities') || !bookingWizard.includes('customer-guide.html')) throw new Error('Booking review must link to Customer Responsibilities.');
if (!build.includes('generate-customer-guide-pdf.cjs')) throw new Error('Pages build must generate the Customer Guide PDF.');
if (!android.includes('Enable hosted Customer Guide downloads in Customer Android WebView')) throw new Error('Customer APK must install the PDF download handler.');
if (!android.includes('https://swifthaul-sa.co.za/customer/customer-guide/downloads/v1.0.0/')) throw new Error('Customer APK handler must allow-list the official Customer PDF path.');
if (!android.includes('install-android-pdf-download-listener.py')) throw new Error('Customer APK must use the Java/Kotlin-compatible download installer.');
if (!androidDownloadInstaller.includes('Environment.DIRECTORY_DOWNLOADS') || !androidDownloadInstaller.includes('DownloadManager.Request')) throw new Error('Customer APK download installer must save PDF files to Downloads.');
if (!androidDownloadInstaller.includes('public void onCreate') || !androidDownloadInstaller.includes('override fun onCreate')) throw new Error('Download installer must support Java and Kotlin Capacitor MainActivity files.');
if (!androidDownloadInstaller.includes('setDownloadListener')) throw new Error('Download installer must attach a WebView download listener.');
if (!welcomeEmail.includes('https://swifthaul-sa.co.za/customer/')) throw new Error('Customer welcome email must use the official Customer app URL.');
if (!welcomeEmail.includes('https://swifthaul-sa.co.za/customer/customer-guide.html')) throw new Error('Customer welcome email must link to the Customer Guide page.');
if (!welcomeEmail.includes('https://swifthaul-sa.co.za/customer/customer-guide/downloads/v1.0.0/customer-guide.pdf')) throw new Error('Customer welcome email must link to the hosted Customer Guide PDF.');
console.log('Customer Guide static checks passed (canonical two-page content, Help & Safety, booking/tracking links and Android download handling).');
