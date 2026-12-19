// Trusted, deterministic route-plan construction for server-side dispatch only.
// Input rows must come directly from service-role database reads.
import type { RoutePoint } from "./google-routes-dispatch.ts";

export type StoredRouteStop = RoutePoint & {
  id: string;
  order_id: string;
  stop_type: "pickup" | "dropoff";
  sequence_order: number;
  status: "pending" | "arrived" | "completed";
};

export type DriverLocation = RoutePoint & {
  updated_at: string;
  accuracy_m: number | null;
};

export type RoutePlan = {
  baselineStops: RoutePoint[];
  candidateStops: RoutePoint[];
  snapshot: {
    locationUpdatedAt: string;
    locationUpdatedAtEpochMs: number;
    locationAccuracyMeters: number | null;
    driverLocation: { latitude: number; longitude: number };
    orderedStopIds: string[];
    orderedStopSequence: number[];
    orderedStops: Array<{
      id: string;
      order_id: string;
      stop_type: "pickup" | "dropoff";
      sequence_order: number;
      status: "pending" | "arrived" | "completed";
      lat: number;
      lng: number;
    }>;
  };
};

const validPoint = (point: RoutePoint) =>
  Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
  Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 &&
  !(point.lat === 0 && point.lng === 0);

export function buildAppendOnlyRoutePlan(input: {
  location: DriverLocation | null;
  existingStops: StoredRouteStop[];
  newPickup: RoutePoint;
  newDropoff: RoutePoint;
  nowMs?: number;
  maxLocationAgeMs?: number;
  maxAccuracyMeters?: number;
  maxRoutePoints?: number;
}): RoutePlan {
  const now = input.nowMs ?? Date.now();
  const maxAge = input.maxLocationAgeMs ?? 90_000;
  const maxAccuracy = input.maxAccuracyMeters ?? 50;
  const maxPoints = input.maxRoutePoints ?? 26;
  const location = input.location;

  if (!location || !validPoint(location) ||
      typeof location.updated_at !== "string" ||
      !Number.isFinite(Date.parse(location.updated_at)) ||
      now - Date.parse(location.updated_at) < 0 ||
      now - Date.parse(location.updated_at) > maxAge) {
    throw new Error("driver_location_missing_or_stale");
  }
  if (location.accuracy_m == null || !Number.isFinite(location.accuracy_m) ||
      location.accuracy_m < 0 || location.accuracy_m > maxAccuracy) {
    throw new Error("driver_location_accuracy_unacceptable");
  }
  if (!validPoint(input.newPickup) || !validPoint(input.newDropoff)) {
    throw new Error("new_booking_coordinates_invalid");
  }
  if (!Array.isArray(input.existingStops)) throw new Error("existing_route_stops_invalid");

  const stops = [...input.existingStops].sort((a, b) => a.sequence_order - b.sequence_order);
  const seenIds = new Set<string>();
  const seenSequences = new Set<number>();
  for (const stop of stops) {
    if (!stop || typeof stop.id !== "string" || !stop.id ||
        typeof stop.order_id !== "string" || !stop.order_id ||
        !["pickup", "dropoff"].includes(stop.stop_type) ||
        !["pending", "arrived"].includes(stop.status) ||
        !Number.isInteger(stop.sequence_order) || stop.sequence_order <= 0 ||
        !validPoint(stop)) {
      throw new Error("existing_route_stop_incomplete");
    }
    if (seenIds.has(stop.id) || seenSequences.has(stop.sequence_order)) {
      throw new Error("existing_route_stop_order_ambiguous");
    }
    seenIds.add(stop.id);
    seenSequences.add(stop.sequence_order);
  }

  const orderPositions = new Map<string, { pickup?: number; dropoff?: number }>();
  for (const stop of stops) {
    const positions = orderPositions.get(stop.order_id) ?? {};
    positions[stop.stop_type] = stop.sequence_order;
    orderPositions.set(stop.order_id, positions);
  }
  for (const positions of orderPositions.values()) {
    if (positions.pickup != null && positions.dropoff != null &&
        positions.pickup >= positions.dropoff) {
      throw new Error("existing_order_pickup_dropoff_order_invalid");
    }
  }

  // Conservative policy: do not reorder, skip, or optimise existing customer stops.
  // The new pickup and drop-off are appended after every existing remaining stop.
  const baselineStops: RoutePoint[] = [
    { lat: location.lat, lng: location.lng },
    ...stops.map(({ lat, lng }) => ({ lat, lng })),
  ];
  const candidateStops: RoutePoint[] = [
    ...baselineStops,
    { lat: input.newPickup.lat, lng: input.newPickup.lng },
    { lat: input.newDropoff.lat, lng: input.newDropoff.lng },
  ];
  if (baselineStops.length < 2 || candidateStops.length > maxPoints) {
    throw new Error("route_stop_limit_exceeded");
  }

  return {
    baselineStops,
    candidateStops,
    snapshot: {
      locationUpdatedAt: location.updated_at,
      locationUpdatedAtEpochMs: Date.parse(location.updated_at),
      locationAccuracyMeters: location.accuracy_m,
      driverLocation: { latitude: location.lat, longitude: location.lng },
      orderedStopIds: stops.map((stop) => stop.id),
      orderedStopSequence: stops.map((stop) => stop.sequence_order),
      orderedStops: stops.map((stop) => ({
        id: stop.id,
        order_id: stop.order_id,
        stop_type: stop.stop_type,
        sequence_order: stop.sequence_order,
        status: stop.status,
        lat: stop.lat,
        lng: stop.lng,
      })),
    },
  };
}
