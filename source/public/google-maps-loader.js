// Shared Google Maps JavaScript API loader for Customer route previews and live driver tracking.
// The browser key is supplied by google-maps-config.js and must remain referrer-restricted.
(() => {
  let mapsPromise = null;
  function load() {
    if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
    if (mapsPromise) return mapsPromise;
    const key = window.SWIFTHAUL_GOOGLE_MAPS_API_KEY;
    if (typeof key !== 'string' || !key.trim()) {
      return Promise.reject(new Error('Google Maps API key is not configured on this page.'));
    }
    mapsPromise = new Promise((resolve, reject) => {
      const callbackName = '__swiftHaulGoogleMapsReady';
      const script = document.createElement('script');
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try { delete window[callbackName]; } catch { window[callbackName] = undefined; }
        if (error) {
          mapsPromise = null;
          script.remove();
          reject(error);
        } else if (window.google?.maps?.Map) {
          resolve(window.google.maps);
        } else {
          mapsPromise = null;
          script.remove();
          reject(new Error('Google Maps loaded without its map services.'));
        }
      };
      window[callbackName] = () => finish(null);
      script.async = true;
      script.defer = true;
      script.dataset.swifthaulGoogleMaps = 'true';
      script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key.trim()) +
        '&v=weekly&loading=async&callback=' + callbackName;
      script.onerror = () => finish(new Error('Google Maps could not load. Check the browser-key restrictions and internet connection.'));
      const timeout = setTimeout(() => finish(new Error('Google Maps is taking too long to load. Please retry.')), 15000);
      document.head.append(script);
    });
    return mapsPromise;
  }
  window.SwiftHaulGoogleMaps = Object.freeze({ load });
})();
