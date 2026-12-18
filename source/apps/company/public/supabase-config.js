// Public browser configuration only. Never place a service-role or secret key here.
// Company Admin browser previews must use the isolated staging project.
// The production Company Admin URL remains connected to production.
const isNetlifyStagingPreview = typeof window !== 'undefined' &&
  window.location.hostname.endsWith('--swifthaul-sa.netlify.app' ) &&
  window.location.hostname !== 'swifthaul-sa.netlify.app';
const isGitHubPagesStagingPreview = typeof window !== 'undefined' &&
  window.location.hostname === 'bongat061-swifthaul-sa.github.io' &&
  (window.location.pathname.startsWith('/swifthaul-sa-preview/') ||
   window.location.pathname.startsWith('/swifthaul-sa-staging/'));
const isLocalBrowserPreview = typeof window !== 'undefined' && (window.location.protocol === 'file:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const isSwiftHaulStagingDomain = typeof window !== 'undefined' &&
  (window.location.hostname === 'swifthaul-sa.co.za' ||
   window.location.hostname === 'www.swifthaul-sa.co.za');
const isStagingPreview = isNetlifyStagingPreview || isGitHubPagesStagingPreview || isLocalBrowserPreview || isSwiftHaulStagingDomain;
export const SUPABASE_URL = isStagingPreview
  ? 'https://tagkbropgzthsbjlhyvz.supabase.co'
  : 'https://jikstpnvsdjhcibtjilp.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = isStagingPreview
  ? 'sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892'
  : 'sb_publishable_K1USNabR38GFuMqupYAVNA_6gx3rKH2';
