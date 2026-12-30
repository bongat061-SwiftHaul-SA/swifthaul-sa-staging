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

  // PayFast is permanently disabled for SwiftHaul. Do not validate, settle,
  // or mutate historical PayFast records from incoming provider notifications.
  return new Response("Payment provider retired. Use Paystack for online payments.", {
    status: 410,
    headers,
  });
});
