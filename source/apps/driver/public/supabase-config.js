// Public browser configuration only. Never place a service-role or secret key here.
// Keep Driver preview traffic isolated from production customer, driver, and finance records.
const isNetlifyStagingPreview = typeof window !== 'undefined' && window.location.hostname.endsWith('--swifthaul-sa.netlify.app') && window.location.hostname !== 'swifthaul-sa.netlify.app';
const isGitHubPagesStagingPreview = typeof window !== 'undefined' &&
  window.location.hostname === 'bongat061-swifthaul-sa.github.io' &&
  (window.location.pathname.startsWith('/swifthaul-sa-preview/') ||
   window.location.pathname.startsWith('/swifthaul-sa-staging/'));
const isSwiftHaulStagingDomain = typeof window !== 'undefined' &&
  (window.location.hostname === 'swifthaul-sa.co.za' ||
   window.location.hostname === 'www.swifthaul-sa.co.za');
// The current Android APK workflow produces staging previews. Capacitor's Android WebView
// uses a local origin (normally https://localhost), so hostname-only detection would
// incorrectly select the production Supabase project and reject staging Driver accounts.
const isCapacitorAndroidPreview = typeof window !== 'undefined' &&
  window.location.hostname === 'localhost' &&
  window.Capacitor?.getPlatform?.() === 'android';
const isStagingPreview = isNetlifyStagingPreview || isGitHubPagesStagingPreview ||
  isSwiftHaulStagingDomain || isCapacitorAndroidPreview;
export const SUPABASE_URL = isStagingPreview
  ? 'https://tagkbropgzthsbjlhyvz.supabase.co'
  : 'https://jikstpnvsdjhcibtjilp.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = isStagingPreview
  ? 'sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892'
  : 'sb_publishable_K1USNabR38GFuMqupYAVNA_6gx3rKH2';
