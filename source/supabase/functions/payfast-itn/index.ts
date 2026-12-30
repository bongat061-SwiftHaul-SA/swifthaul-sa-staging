import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const headers = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
};

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers });
  }

  // PayFast is retired for SwiftHaul. Never validate or settle new notifications.
  // Historical PayFast transaction records remain unchanged for audit/reference.
  return new Response("Payment provider retired. Use Paystack for online payments.", {
    status: 410,
    headers,
  });
});
