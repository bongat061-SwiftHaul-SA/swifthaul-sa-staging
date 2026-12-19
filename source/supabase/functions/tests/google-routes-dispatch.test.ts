import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { readDetourLimits, verifyRoadDetour } from "../_shared/google-routes-dispatch.ts";

const baseline = [{ lat: -26.2041, lng: 28.0473 }, { lat: -26.1952, lng: 28.0341 }];
const candidate = [
  { lat: -26.2041, lng: 28.0473 },
  { lat: -26.2020, lng: 28.0400 },
  { lat: -26.1952, lng: 28.0341 },
];
const env = (name: string) => ({
  GOOGLE_ROUTES_API_KEY: "test-server-key",
  DISPATCH_MAX_EXTRA_ROUTE_METERS: "5000",
  DISPATCH_MAX_EXTRA_ROUTE_SECONDS: "600",
}[name]);

Deno.test("detour limits require both positive configured thresholds", () => {
  assertEquals(readDetourLimits((name) => ({
    DISPATCH_MAX_EXTRA_ROUTE_METERS: "5000",
    DISPATCH_MAX_EXTRA_ROUTE_SECONDS: "600",
  }[name])), { maxAdditionalMeters: 5000, maxAdditionalSeconds: 600 });
  assertEquals(readDetourLimits(() => undefined), null);
  assertEquals(readDetourLimits((name) => name.endsWith("METERS") ? "0" : "600"), null);
});

Deno.test("server route verification compares road distance and duration", async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async (_input, init) => {
    calls++;
    const headers = new Headers(init?.headers);
    assertEquals(headers.get("X-Goog-Api-Key"), "test-server-key");
    assertEquals(headers.get("X-Goog-FieldMask"), "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline");
    const body = JSON.parse(String(init?.body));
    assertEquals(body.travelMode, "DRIVE");
    const result = calls === 1
      ? { distanceMeters: 10000, duration: "600s", polyline: { encodedPolyline: "abc" } }
      : { distanceMeters: 12000, duration: "780s", polyline: { encodedPolyline: "def" } };
    return new Response(JSON.stringify({ routes: [result] }), { status: 200 });
  };
  const result = await verifyRoadDetour(baseline, candidate, {
    maxAdditionalMeters: 3000, maxAdditionalSeconds: 300,
  }, env, fetchMock);
  assertEquals(calls, 2);
  assertEquals(result.additionalMeters, 2000);
  assertEquals(result.additionalSeconds, 180);
  assertEquals(result.eligible, true);
  assertEquals(result.provider, "google_routes");
});

Deno.test("detour exceeding either configured limit is rejected", async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls++;
    const route = calls === 1
      ? { distanceMeters: 10000, duration: "600s", polyline: { encodedPolyline: "abc" } }
      : { distanceMeters: 16000, duration: "1200s", polyline: { encodedPolyline: "def" } };
    return new Response(JSON.stringify({ routes: [route] }), { status: 200 });
  };
  const result = await verifyRoadDetour(baseline, candidate, {
    maxAdditionalMeters: 5000, maxAdditionalSeconds: 500,
  }, env, fetchMock);
  assertEquals(result.eligible, false);
  assertEquals(result.reason, "detour_exceeds_limits");
});

Deno.test("missing key, missing limits, and invalid coordinates fail closed", async () => {
  await assertRejects(() => verifyRoadDetour(baseline, candidate, null, env, fetch));
  await assertRejects(() => verifyRoadDetour(baseline, candidate, {
    maxAdditionalMeters: 5000, maxAdditionalSeconds: 500,
  }, () => undefined, fetch));
  await assertRejects(() => verifyRoadDetour([{ lat: 0, lng: 0 }, baseline[1]], candidate, {
    maxAdditionalMeters: 5000, maxAdditionalSeconds: 500,
  }, env, fetch));
});

Deno.test("provider errors and incomplete route responses fail closed", async () => {
  const failedFetch: typeof fetch = async () => new Response("unavailable", { status: 503 });
  await assertRejects(() => verifyRoadDetour(baseline, candidate, {
    maxAdditionalMeters: 5000, maxAdditionalSeconds: 500,
  }, env, failedFetch));
  const incompleteFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ routes: [{ distanceMeters: 1000, duration: "60s" }] }), { status: 200 });
  await assertRejects(() => verifyRoadDetour(baseline, candidate, {
    maxAdditionalMeters: 5000, maxAdditionalSeconds: 500,
  }, env, incompleteFetch));
});
