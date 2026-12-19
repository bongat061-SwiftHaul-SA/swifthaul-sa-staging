package za.co.swifthaul.driver;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.ar.core.ArCoreApk;
import com.google.ar.core.Config;
import com.google.ar.core.Session;
import com.google.ar.core.exceptions.UnavailableException;

/**
 * Driver-only ARCore capability probe.
 *
 * This deliberately does not open the camera or start an AR session. It only
 * reports whether the installed device/runtime supports ARCore Depth API.
 * Parcel dimensions must not be marked as measured from this probe.
 */
@CapacitorPlugin(name = "CargoDepth")
public final class CargoDepthPlugin extends Plugin {
    @PluginMethod
    public void checkSupport(PluginCall call) {
        JSObject result = new JSObject();
        result.put("arCoreSupported", false);
        result.put("depthApiSupported", false);
        result.put("measurementReady", false);

        try {
            ArCoreApk.Availability availability =
                ArCoreApk.getInstance().checkAvailability(getContext());

            result.put("availability", availability.name());

            if (availability.isTransient()) {
                result.put("status", "checking");
                result.put("message", "ARCore availability is still being checked. Try again shortly.");
                call.resolve(result);
                return;
            }

            if (!availability.isSupported()) {
                result.put("status", "unsupported");
                result.put("message", "This device or Android environment does not support ARCore.");
                call.resolve(result);
                return;
            }

            result.put("arCoreSupported", true);
            Session session = null;
            try {
                session = new Session(getContext());
                boolean depthSupported =
                    session.isDepthModeSupported(Config.DepthMode.AUTOMATIC);
                result.put("depthApiSupported", depthSupported);
                result.put("status", depthSupported
                    ? "depth_supported"
                    : "depth_unsupported");
                result.put("message", depthSupported
                    ? "ARCore Depth API is available. Parcel measurement is not enabled yet."
                    : "ARCore is available, but its Depth API is not supported on this device.");
            } finally {
                if (session != null) {
                    session.close();
                }
            }
        } catch (UnavailableException | SecurityException exception) {
            result.put("status", "unavailable");
            result.put("reason", exception.getClass().getSimpleName());
            result.put("message", "ARCore could not be initialised. Continue with tape-measure and scale measurements.");
        } catch (Exception exception) {
            result.put("status", "error");
            result.put("reason", exception.getClass().getSimpleName());
            result.put("message", "Device capability could not be confirmed. Continue with manual measurements.");
        }

        call.resolve(result);
    }
}
