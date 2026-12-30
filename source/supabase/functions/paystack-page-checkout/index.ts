import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });

// This unused legacy Payment Page endpoint did not enforce the accepted-booking
// and selected-card-payment gates used by the active Customer checkout flow.
// Retire it so it cannot become an alternate path around those controls.
Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  return reply(410, {
    error: "payment_route_retired",
    message: "This legacy Payment Page route is unavailable. Start online payment from the accepted booking in the SwiftHaul Customer app.",
  });
});
