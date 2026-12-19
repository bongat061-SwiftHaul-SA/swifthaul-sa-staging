# Driver ARCore capability probe

This folder contains a Driver-app-only native Android bridge for checking whether
ARCore and its Depth API are available on the current device.

## Safety boundary

- ARCore is declared **optional** so unsupported phones can still install and use Driver.
- The bridge does not open the camera, start a scanning session, estimate parcel
  dimensions, or estimate weight.
- `measurementReady` is always false. This is intentional until the actual
  depth-image processing, calibration, confidence filtering, and physical
  accuracy validation are implemented and tested.
- Drivers must continue using a tape measure and scale. Existing photo evidence
  remains evidence only.
- No cargo approval or stacked-dispatch gate is changed by this capability probe.

The CI workflow generates the Capacitor Android project, installs this Java
plugin only in the Driver APK, registers it with Capacitor, and builds a debug
APK. Customer and Company Admin Android builds are not modified.
