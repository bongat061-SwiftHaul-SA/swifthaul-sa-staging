# SwiftHaul Google Maps setup

The Customer booking map supports Google Maps JavaScript API and retains the free MapLibre/CARTO map as a fallback.

## Before enabling Google Maps

Do not use a shared demo key or an unrestricted key in a published app. Create a dedicated browser key in the SwiftHaul Google Cloud project and restrict it before adding it to the site.

1. In Google Cloud Console, enable **Maps JavaScript API**.
2. Attach a billing account if Google requires it for the selected project/key. Review the current Maps Platform pricing and usage limits before enabling production traffic.
3. Under **Application restrictions**, choose **Websites (HTTP referrers)** and add:
   - `https://swifthaul-sa.co.za/*` (official Namhost app domain)
   - `https://localhost/*` (Capacitor Android WebView origin; required when the JavaScript Maps API is loaded inside the APKs configured with `androidScheme: "https"`)
4. Under **API restrictions**, choose **Restrict key** and allow only:
   - **Maps JavaScript API**
5. Save the restrictions. Wait for them to take effect, then test the key on the GitHub Pages Customer app.
6. Configure budget alerts and review Maps Platform quotas/usage. Budget alerts notify you; they are not a hard spending cap.

If a separately controlled staging hostname is introduced later, add only that exact hostname as another allowed referrer. Avoid broad wildcards such as `https://*.github.io/*`.


For the Android WebView, the app origin is `https://localhost` when the Capacitor Android scheme is `https`. The Driver APK build also declares Android `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` permissions in its generated manifest; Capacitor's WebView permission handler can then request those permissions at runtime when the driver explicitly enables location. If the website works but an APK shows a blank Google map, check the browser-key HTTP-referrer restriction first: include the exact `https://localhost/*` referrer and keep the key restricted to Maps JavaScript API. Do not remove the existing official-domain restrictions or use an unrestricted key. This is a Google Cloud Console setting; a repository change alone cannot add the referrer to the live key.

## Add the restricted browser key

Edit `public/google-maps-config.js` and set:

```js
window.SWIFTHAUL_GOOGLE_MAPS_API_KEY = 'YOUR_RESTRICTED_BROWSER_KEY';
```

A browser Maps key is visible to visitors in page source and network requests. That is expected for Maps JavaScript API; HTTP-referrer and API restrictions are the security controls. Never place a service-account credential or server-side secret in this file.

The Customer staging configuration now includes the browser key supplied by the project owner and the configured Map ID. Keep the key restricted to the exact SwiftHaul staging and official-domain HTTP referrers and Maps JavaScript API. Do not add broad wildcard domains. Google Maps loading failures fall back to the free map provider.
