import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { buildAppendOnlyRoutePlan } from "../_shared/dispatch-route-plan.ts";

const now = Date.parse("2026-12-19T10:00:00.000Z");
const location = {
  lat: -26.2041, lng: 28.0473,
  updated_at: new Date(now - 30_000).toISOString(),
  accuracy_m: 12,
};
const stops = [
  { id: "s2", order_id: "WB2", stop_type: "dropoff" as const, sequence_order: 20, status: "pending" as const, lat: -26.19, lng: 28.03 },
  { id: "s1", order_id: "WB1", stop_type: "pickup" as const, sequence_order: 10, status: "arrived" as const, lat: -26.20, lng: 28.04 },
];

Deno.test("route plan preserves stored stop order and appends pickup before drop-off", () => {
  const plan = buildAppendOnlyRoutePlan({
    location, existingStops: stops,
    newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 },
    nowMs: now,
  });
  assertEquals(plan.snapshot.orderedStopIds, ["s1", "s2"]);
  assertEquals(plan.snapshot.locationUpdatedAtEpochMs, now - 30_000);
  assertEquals(plan.snapshot.driverLocation, { latitude: -26.2041, longitude: 28.0473 });
  assertEquals(plan.snapshot.orderedStops.map((stop) => stop.id), ["s1", "s2"]);
  assertEquals(plan.snapshot.orderedStops.map((stop) => stop.status), ["arrived", "pending"]);
  assertEquals(plan.baselineStops.length, 3);
  assertEquals(plan.candidateStops.length, 5);
  assertEquals(plan.candidateStops[3], { lat: -26.18, lng: 28.02 });
  assertEquals(plan.candidateStops[4], { lat: -26.17, lng: 28.01 });
});

Deno.test("stale, future-dated, or inaccurate GPS fails closed", () => {
  assertThrows(() => buildAppendOnlyRoutePlan({
    location: { ...location, updated_at: new Date(now - 91_000).toISOString() },
    existingStops: stops, newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
  assertThrows(() => buildAppendOnlyRoutePlan({
    location: { ...location, updated_at: new Date(now + 1_000).toISOString() },
    existingStops: stops, newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
  assertThrows(() => buildAppendOnlyRoutePlan({
    location: { ...location, accuracy_m: 51 },
    existingStops: stops, newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
});

Deno.test("incomplete coordinates, ambiguous ordering, and excessive route size fail closed", () => {
  assertThrows(() => buildAppendOnlyRoutePlan({
    location, existingStops: [{ ...stops[0], lat: Number.NaN }],
    newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
  assertThrows(() => buildAppendOnlyRoutePlan({
    location, existingStops: [stops[0], { ...stops[1], sequence_order: 20 }],
    newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
  assertThrows(() => buildAppendOnlyRoutePlan({
    location,
    existingStops: [
      { id: "drop", order_id: "SAME-WAYBILL", stop_type: "dropoff", sequence_order: 10, status: "pending", lat: -26.19, lng: 28.03 },
      { id: "pickup", order_id: "SAME-WAYBILL", stop_type: "pickup", sequence_order: 20, status: "pending", lat: -26.20, lng: 28.04 },
    ],
    newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
  assertThrows(() => buildAppendOnlyRoutePlan({
    location, existingStops: Array.from({ length: 24 }, (_, i) => ({
      id: "s" + i, order_id: "WB" + i,
      stop_type: i % 2 ? "dropoff" as const : "pickup" as const,
      sequence_order: i + 1, status: "pending" as const,
      lat: -26.2 + i / 1000, lng: 28.04 + i / 1000,
    })),
    newPickup: { lat: -26.18, lng: 28.02 },
    newDropoff: { lat: -26.17, lng: 28.01 }, nowMs: now,
  }));
});
