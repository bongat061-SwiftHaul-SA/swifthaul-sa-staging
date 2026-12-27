const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const workflow = read('../.github/workflows/build-staging-android-apks.yml');
const packageJson = JSON.parse(read('apps/company/package.json'));
const entry = read('apps/company/public/location-permissions-entry.js');
const html = read('apps/company/public/index.html');
const capacitor = JSON.parse(read('apps/company/capacitor.config.json'));

function check(condition, message) {
  if (!condition) throw new Error(message);
}
check(workflow.includes('label: Company-Admin') && workflow.includes('path: source/apps/company'), 'Staging APK matrix must include Company Admin.');
check(workflow.includes('swifthaul-company-admin-staging-apk'), 'Company Admin APK must be published as its own staging artifact.');
check(workflow.includes('workflow_dispatch') && workflow.includes('approve_build') && workflow.includes('inputs.approve_build == true'), 'All three staging APKs must require explicit manual approval.');
check(!/^  push:/m.test(workflow), 'Staging APK builds must not run automatically on pushes.');
check(workflow.includes("matrix.label == 'Company-Admin'") && workflow.includes('cp -a source/public/. source/apps/company/public/public/'), 'Company Admin APK must package its shared public shell assets.');
check(workflow.includes('source/apps/company/public/supabase-config.js') && workflow.includes('sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892'), 'Company Admin preview APK must use the isolated staging Supabase project.');
check(workflow.includes('npx esbuild public/location-permissions-entry.js') && workflow.includes('location-permissions.bundle.js'), 'Native location bridge must be bundled for Company Admin.');
check(packageJson.dependencies['@capacitor/geolocation'] === '7.1.8', 'Company Admin must pin the Capacitor Geolocation plugin.');
check(packageJson.devDependencies.esbuild, 'Company Admin must include esbuild for the native bridge bundle.');
check(entry.includes('../../../public/location-permissions.js'), 'Company Admin entry point must reuse the shared location bridge.');
check(html.includes('location-permissions.bundle.js') && html.indexOf('location-permissions.bundle.js') < html.indexOf('location-picker.js'), 'Company Admin must load the native location bridge before location-picker.');
check(capacitor.appId === 'za.co.swifthaul.company' && capacitor.webDir === 'public', 'Company Admin Android package identity and web directory must remain unchanged.');
console.log('Company Admin staging Android build checks passed.');
