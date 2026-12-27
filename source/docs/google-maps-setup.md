# SwiftHaul Google Maps setup

The Customer booking map supports Google Maps JavaScript API and retains the free MapLibre/CARTO map as a fallback.

## Before enabling Google Maps

Do not use a shared demo key or an unrestricted key in a published app. Create a dedicated browser key in the SwiftHaul Google Cloud project and restrict it before adding it to the site.

1. In Google Cloud Console, enable **Maps JavaScript API**.
2. Attach a billing account if Google requires it for the selected project/key. Review the current Maps Platform pricing and usage limits before enabling production traffic.
3. Under **Application restrictions**, choose **Websites (HTTP referrers)** and add:
   - `https://swifthaul-sa.co.za/*` (official SwiftHaul app domain)
   - `https://localhost/*` (Capacitor Android WebView origin when the app scheme is HTTPS)
4. Under **API restrictions**, choose **Restrict key** and allow only:
   - **Maps JavaScript API**
5. Save the restrictions. Wait for them to take effect, then test the key on the official SwiftHaul domain and in the staging Android apps.
6. Configure budget alerts and review Maps Platform quotas/usage. Budget alerts notify you; they are not a hard spending cap.

If a separately controlled staging hostname is introduced later, add only that exact hostname as another allowed referrer. Avoid broad wildcards such as `https://*.github.io/*`.


For the Android WebView, the app origin is `https://localhost` when the Capacitor Android scheme is `https`. The Driver APK build declares Android `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` permissions in its generated manifest and loads the shared Capacitor Geolocation bridge in both the main workspace and standalone map page. The map reports an actionable origin error if Google rejects the browser key. Keep the key restricted to the official domain, the exact Android WebView origin and Maps JavaScript API; do not remove existing restrictions or use an unrestricted key. A repository change cannot update Google Cloud Console key restrictions for you.

## Add the restricted browser key

Edit `public/google-maps-config.js` and set:

```js
window.SWIFTHAUL_GOOGLE_MAPS_API_KEY = 'YOUR_RESTRICTED_BROWSER_KEY';
```

A browser Maps key is visible to visitors in page source and network requests. That is expected for Maps JavaScript API; HTTP-referrer and API restrictions are the security controls. Never place a service-account credential or server-side secret in this file.

The Customer and Driver app configurations use the project-owned restricted browser key and configured Map ID. Keep the key restricted to the official-domain and Android WebView HTTP referrers and Maps JavaScript API. Do not add broad wildcard domains. Customer booking maps retain their configured fallback provider.
