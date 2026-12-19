# SwiftHaul Driver — Native ARCore parcel measurement plan

## Status

Design and compatibility gate only. This document does not enable parcel auto-measurement, change cargo approvals, or enable stacked dispatch.

## Integration boundary

- Target only the Capacitor Driver app: `za.co.swifthaul.driver`.
- Keep the Customer app, Company Admin app, landing page, and existing browser cargo camera unchanged.
- Keep the existing manual tape-measure and scale workflow available on every device.
- Do not make ARCore a required Android manifest feature. Unsupported devices must still install and use Driver.
- Do not upload continuous camera/depth streams. Capture only the minimum evidence needed for an explicitly submitted parcel measurement.

## Compatibility findings

The Driver app currently uses Capacitor 7.6.10. The surfaced third-party AR scanner package advertises Capacitor 8 compatibility and its Android implementation currently describes image-only capture, not validated Android parcel dimension measurement. It is therefore not a safe drop-in dependency for this app.

Use a purpose-built Capacitor 7-compatible Android plugin backed by Google's ARCore SDK, or upgrade Capacitor only in a separately reviewed change after all three app build pipelines are checked. Do not silently upgrade the shared app toolchain for this feature.

ARCore Depth API support must be checked at runtime. ARCore availability alone does not mean Depth API is supported. The plugin must query depth-mode support before starting a scan and gracefully return to manual measurement when unavailable.

## Native plugin contract (proposed)

Plugin name: `SwiftHaulCargoDepth`

- `checkSupport()`: returns platform, ARCore availability, Depth API support, install/update requirement, device model, and a human-readable fallback reason.
- `startScan()`: requests camera permission and starts a bounded, foreground-only guided scan.
- `captureMeasurement()`: returns a proposed length, width, height in centimetres, confidence/quality metrics, scan method, device and plugin versions, and a local evidence image reference.
- `stopScan()`: releases the ARCore session, camera and depth resources on success, cancellation, backgrounding, and error.

The JavaScript layer must reject malformed, non-finite, zero, negative, or implausible measurements. It must never infer weight.

## Measurement protocol

1. Ask the Driver to place the parcel on a stable, uncluttered surface.
2. Show guidance for all visible faces and safe camera movement; do not ask the Driver to move or lift heavy freight unsafely.
3. Require adequate AR tracking and depth confidence across multiple frames.
4. Estimate an oriented bounding box only when the parcel boundary is sufficiently observed; otherwise return an explicit low-confidence result.
5. Ask the Driver to compare the proposed dimensions against a tape measure and confirm or enter corrected values.
6. Store the scanner estimate separately from the Driver-confirmed dimensions. Never overwrite the manual value silently.
7. Upload a small, explicit evidence set through the existing private cargo evidence workflow only after the Driver submits.

## Safety and validation gates

- Compare scans against calibrated reference boxes over a range of sizes, shapes, colours, reflective surfaces, lighting conditions and camera distances.
- Record absolute and percentage error for each dimension; publish pass thresholds before accepting scanner values.
- Repeat tests across multiple supported Android models and OS versions. A single-device success is not sufficient.
- Reject scans with poor tracking, incomplete faces, low confidence, excessive variance or unsupported surfaces.
- Keep Admin review and vehicle payload verification mandatory.
- Continue to require a scale for parcel weight and verified vehicle payload evidence.
- Never treat a photo or AR estimate as proof that cargo is restrained safely or that usable space is sufficient.
- Keep stacked-dispatch feature flags disabled until end-to-end device, backend, concurrency and Admin-review tests pass.

## Test matrix

- Web Driver: scanner unavailable; current camera-photo and manual workflow works.
- Android without ARCore: graceful manual fallback.
- Android with ARCore but no Depth API: graceful manual fallback.
- Android with Depth API: permission, start, capture, cancel, background/foreground, camera contention and resource cleanup.
- Invalid native result: rejected by JavaScript and never submitted as a verified measurement.
- Network/upload failure: no false success; Driver can retry without duplicate measurement records.
- Admin review: scanner proposal, Driver-confirmed dimensions, evidence and confidence remain distinguishable.

## Rollout

1. Implement and unit-test the Capacitor 7 native plugin in isolation.
2. Add plugin capability detection to the Driver cargo screen without changing the existing form workflow.
3. Build the Driver APK in CI and test on physical Depth API-supported devices.
4. Complete reference-object accuracy testing and security review.
5. Only then consider using scanner results as supporting evidence in the existing Admin cargo-review workflow.

No production deployment, database migration, approval-policy change, or stacked-dispatch activation is part of this milestone.
