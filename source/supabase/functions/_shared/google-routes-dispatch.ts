// Server-only Google Routes API adapter for dispatch verification.
// Never import this module into browser bundles. The browser Maps key is not accepted here.

export type RoutePoint = { lat: number; lng: number };
export type RouteMetrics = {
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string;
};
export type DetourLimits = {
  maxAdditionalMeters: number;
  maxAdditionalSeconds: number;
};
export type RouteVerification = {
  eligible: boolean;
  reason: string;
  provider: "google_routes";
  checkedAt: string;
  baseline: RouteMetrics;
  candidate: RouteMetrics;
  additionalMeters: number;
  additionalSeconds: number;
};

const validPoint = (p: RoutePoint) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 &&
  !(p.lat === 0 && p.lng === 0);

const parseDuration = (value: unknown): number => {
  if (typeof value !== "string" || !/^\d+(\.\d+)?s$/.test(value)) return NaN;
  return Number(value.slice(0, -1));
};

const assertStops = (points: RoutePoint[]) => {
  if (!Array.isArray(points) || points.length < 2 || points.length > 26 ||
      points.some((p) => !p || !validPoint(p))) {
    throw new Error("route_stops_invalid");
  }
};

async function computeRoute(
  points: RoutePoint[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RouteMetrics> {
  assertStops(points);
  const [origin, ...rest] = points;
  const destination = rest[rest.length - 1];
  const intermediates = rest.slice(0, -1).map((p) => ({
    location: { latLng: { latitude: p.lat, longitude: p.lng } },
  }));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetchImpl("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        intermediates,
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        computeAlternativeRoutes: false,
        polylineEncoding: "ENCODED_POLYLINE",
        languageCode: "en-ZA",
        units: "METRIC",
      }),
    });
    if (!response.ok) {
      // Do not include provider response bodies or credentials in logs/errors.
      throw new Error(response.status === 429 ? "routes_provider_quota" : "routes_provider_unavailable");
    }
    const payload = await response.json();
    const route = payload?.routes?.[0];
    const distanceMeters = Number(route?.distanceMeters);
    const durationSeconds = parseDuration(route?.duration);
    const encodedPolyline = route?.polyline?.encodedPolyline;
    if (!Number.isFinite(distanceMeters) || distanceMeters <= 0 ||
        !Number.isFinite(durationSeconds) || durationSeconds <= 0 ||
        typeof encodedPolyline !== "string" || encodedPolyline.length < 2) {
      throw new Error("routes_provider_incomplete_response");
    }
    return { distanceMeters, durationSeconds, encodedPolyline };
  } finally {
    clearTimeout(timeout);
  }
}

export function readDetourLimits(env: (name: string) => string | undefined): DetourLimits | null {
  const meters = Number(env("DISPATCH_MAX_EXTRA_ROUTE_METERS"));
  const seconds = Number(env("DISPATCH_MAX_EXTRA_ROUTE_SECONDS"));
  if (!Number.isFinite(meters) || meters <= 0 || !Number.isFinite(seconds) || seconds <= 0) return null;
  return { maxAdditionalMeters: meters, maxAdditionalSeconds: seconds };
}

/**
 * Both arrays must contain the full remaining ordered route. candidateStops
 * must preserve all existing stop order and insert the new pickup before its drop-off.
 * The caller must build these arrays from trusted database rows, never client values.
 */
export async function verifyRoadDetour(
  baselineStops: RoutePoint[],
  candidateStops: RoutePoint[],
  limits: DetourLimits | null,
  env: (name: string) => string | undefined = (name) => Deno.env.get(name),
  fetchImpl: typeof fetch = fetch,
): Promise<RouteVerification> {
  if (!limits) throw new Error("route_detour_limits_not_configured");
  if (!Number.isFinite(limits.maxAdditionalMeters) || limits.maxAdditionalMeters <= 0 ||
      !Number.isFinite(limits.maxAdditionalSeconds) || limits.maxAdditionalSeconds <= 0) {
    throw new Error("route_detour_limits_invalid");
  }
  const apiKey = env("GOOGLE_ROUTES_API_KEY");
  if (!apiKey?.trim()) throw new Error("google_routes_server_key_missing");
  const [baseline, candidate] = await Promise.all([
    computeRoute(baselineStops, apiKey.trim(), fetchImpl),
    computeRoute(candidateStops, apiKey.trim(), fetchImpl),
  ]);
  const additionalMeters = Math.max(0, candidate.distanceMeters - baseline.distanceMeters);
  const additionalSeconds = Math.max(0, candidate.durationSeconds - baseline.durationSeconds);
  return {
    eligible: additionalMeters <= limits.maxAdditionalMeters &&
      additionalSeconds <= limits.maxAdditionalSeconds,
    reason: additionalMeters <= limits.maxAdditionalMeters &&
      additionalSeconds <= limits.maxAdditionalSeconds ? "detour_within_limits" : "detour_exceeds_limits",
    provider: "google_routes",
    checkedAt: new Date().toISOString(),
    baseline,
    candidate,
    additionalMeters,
    additionalSeconds,
  };
}
