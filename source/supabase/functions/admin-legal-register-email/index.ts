import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });
const clean = (value: unknown, max = 180) =>
  String(value ?? "").replace(/[\r\n\t]+/g, " ").slice(0, max);
const partyLabel = (value: string) => value === "customer" ? "Customer" : "Driver";
const documentLabel = (value: string) =>
  value === "privacy" ? "POPIA Privacy Policy" : "Terms & Conditions";

async function createPdf(records: any[], party: string, document: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 842, pageHeight = 595, margin = 28, rowHeight = 18;
  const columns = [
    { title: "Party", width: 52 }, { title: "User ID", width: 110 },
    { title: "Reference", width: 75 }, { title: "Reference ID", width: 100 },
    { title: "Document", width: 105 }, { title: "Version", width: 65 },
    { title: "Accepted (SAST)", width: 105 }, { title: "Method", width: 90 },
  ];
  const title = "SwiftHaul SA - Legal & Consent Register";
  const subtitle = `${party === "all" ? "All parties" : partyLabel(party)} | ${document === "all" ? "All documents" : documentLabel(document)} | ${records.length} records`;
  let page: any, y = 0;
  const startPage = () => {
    page = pdf.addPage([pageWidth, pageHeight]);
    page.drawText(title, { x: margin, y: pageHeight - 34, size: 16, font: bold, color: rgb(0.08, 0.1, 0.14) });
    page.drawText(subtitle, { x: margin, y: pageHeight - 53, size: 9, font, color: rgb(0.3, 0.32, 0.36) });
    y = pageHeight - 82;
    let x = margin;
    for (const col of columns) {
      page.drawRectangle({ x, y: y - 4, width: col.width, height: rowHeight, color: rgb(0.91, 0.92, 0.94) });
      page.drawText(col.title, { x: x + 3, y: y + 2, size: 7, font: bold, color: rgb(0.1, 0.12, 0.15) });
      x += col.width;
    }
    y -= rowHeight;
  };
  startPage();
  for (const record of records) {
    if (y < 38) startPage();
    const accepted = record.accepted_at
      ? new Date(record.accepted_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })
      : "";
    const values = [
      partyLabel(record.party_type), clean(record.user_id, 32), clean(record.reference_type, 22),
      clean(record.reference_id || "-", 30), documentLabel(record.document_type),
      clean(record.terms_version, 18), clean(accepted, 25), clean(record.acceptance_method, 20),
    ];
    let x = margin;
    for (let i = 0; i < columns.length; i++) {
      page.drawText(values[i], { x: x + 3, y: y + 2, size: 6.4, font, maxWidth: columns[i].width - 6, color: rgb(0.12, 0.13, 0.15) });
      x += columns[i].width;
    }
    page.drawLine({ start: { x: margin, y: y - 4 }, end: { x: pageWidth - margin, y: y - 4 }, thickness: 0.35, color: rgb(0.82, 0.83, 0.85) });
    y -= rowHeight;
  }
  return await pdf.save();
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
async function sendSmtp(to: string, subject: string, pdfBytes: Uint8Array, filename: string) {
  const host = Deno.env.get("NAMHOST_SMTP_HOST") || "swifthaul-sa.co.za";
  const port = Number(Deno.env.get("NAMHOST_SMTP_PORT") || "465");
  const user = Deno.env.get("NAMHOST_SMTP_USER") || "Account@swifthaul-sa.co.za";
  const password = Deno.env.get("NAMHOST_SMTP_PASSWORD");
  if (!password) throw new Error("smtp_password_not_configured");
  const from = "Account@swifthaul-sa.co.za";
  const socket = await Deno.connectTls({ hostname: host, port });
  let buffer = "";
  async function readLine(): Promise<string> {
    while (!buffer.includes("\r\n")) {
      const chunk = new Uint8Array(4096);
      const count = await socket.read(chunk);
      if (count === null) throw new Error("smtp_connection_closed");
      buffer += decoder.decode(chunk.subarray(0, count), { stream: true });
      if (buffer.length > 32768) throw new Error("smtp_response_too_large");
    }
    const index = buffer.indexOf("\r\n");
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 2);
    return line;
  }
  async function response(expected: number) {
    let line = await readLine();
    const lines = [line];
    while (line.length >= 4 && line[3] === "-") {
      line = await readLine();
      lines.push(line);
    }
    const code = Number(lines[lines.length - 1].slice(0, 3));
    if (code !== expected) throw new Error("smtp_rejected_" + code);
  }
  async function command(value: string, expected: number) {
    await socket.write(encoder.encode(value + "\r\n"));
    await response(expected);
  }
  const base64 = (bytes: Uint8Array) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };
  const boundary = "swifthaul-" + crypto.randomUUID().replaceAll("-", "");
  try {
    await response(220);
    await command("EHLO swifthaul-sa.co.za", 250);
    await command("AUTH LOGIN", 334);
    await command(btoa(user), 334);
    await command(btoa(password), 235);
    await command("MAIL FROM:<" + from + ">", 250);
    await command("RCPT TO:<" + to + ">", 250);
    await command("DATA", 354);
    const attachment = base64(pdfBytes).match(/.{1,76}/g)?.join("\r\n") || "";
    const message = [
      "From: SwiftHaul SA <" + from + ">",
      "To: <" + to + ">",
      "Subject: " + subject,
      "MIME-Version: 1.0",
      "Content-Type: multipart/mixed; boundary=\"" + boundary + "\"",
      "",
      "--" + boundary,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 7bit",
      "",
      "Attached is the requested filtered Legal & Consent Register PDF.",
      "This report contains confidential administrative records.",
      "",
      "--" + boundary,
      "Content-Type: application/pdf; name=\"" + filename + "\"",
      "Content-Transfer-Encoding: base64",
      "Content-Disposition: attachment; filename=\"" + filename + "\"",
      "",
      attachment,
      "--" + boundary + "--",
      ".",
    ].join("\r\n").replace(/\r\n\./g, "\r\n..");
    await socket.write(encoder.encode(message + "\r\n"));
    await response(250);
    await command("QUIT", 221);
  } finally {
    try { socket.close(); } catch { /* already closed */ }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError || !user) return reply(401, { error: "invalid_or_expired_session" });
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile, error: profileError } = await db.from("user_profiles")
    .select("role,account_status").eq("id", user.id).maybeSingle();
  if (profileError || profile?.role !== "admin" || profile?.account_status !== "active") {
    return reply(403, { error: "active_admin_required" });
  }
  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  const to = String(input?.to || "").trim();
  const party = ["all", "customer", "driver"].includes(input?.party) ? input.party : "all";
  const document = ["all", "terms", "privacy"].includes(input?.document) ? input.document : "all";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || to.length > 254) {
    return reply(400, { error: "valid_recipient_email_required" });
  }
  const [{ data: rows, error: registerError }, { data: rewards, error: rewardError }] = await Promise.all([
    db.from("legal_acceptance_register")
      .select("id,party_type,user_id,reference_type,reference_id,document_type,terms_version,accepted_at,acceptance_method,source_table")
      .order("accepted_at", { ascending: false }).limit(1000),
    db.from("customer_dash_reward_terms_acceptances")
      .select("id,user_id,action,terms_version,accepted_at")
      .order("accepted_at", { ascending: false }).limit(1000),
  ]);
  if (registerError || rewardError) return reply(500, { error: "legal_register_unavailable" });
  const rewardRows = (rewards || []).map((row: any) => ({
    ...row, party_type: "customer", reference_type: "dash_reward", reference_id: null,
    document_type: "terms", acceptance_method: row.action || "checkbox",
    source_table: "customer_dash_reward_terms_acceptances",
  }));
  const allRecords = [...(rows || []), ...rewardRows]
    .map((r: any) => ({ ...r, source_table: r.source_table || "legal_acceptance_register" }))
    .filter((r: any) => (party === "all" || r.party_type === party) &&
      (document === "all" || r.document_type === document))
    .sort((a: any, b: any) => new Date(b.accepted_at).getTime() - new Date(a.accepted_at).getTime());
  const selectionMode = input?.selection_mode === "selected" ? "selected" : "filtered";
  const selectedRecords = Array.isArray(input?.selected_records) ? input.selected_records : [];
  if (selectionMode === "selected") {
    if (!selectedRecords.length || selectedRecords.length > 1000) return reply(400, { error: "valid_selected_records_required" });
    const wanted = new Set(selectedRecords.map((r: any) => String(r?.source_table || "") + ":" + String(r?.id || "")));
    const allowedTables = new Set(["legal_acceptance_register", "customer_dash_reward_terms_acceptances"]);
    if (selectedRecords.some((r: any) => !allowedTables.has(String(r?.source_table || "")) || !String(r?.id || ""))) {
      return reply(400, { error: "invalid_selected_records" });
    }
    const records = allRecords.filter((r: any) => wanted.has(String(r.source_table) + ":" + String(r.id)));
    if (records.length !== wanted.size) return reply(400, { error: "selected_records_not_in_filtered_register" });
    allRecords.splice(0, allRecords.length, ...records);
  }
  const records = allRecords;
  if (!records.length) return reply(400, { error: "no_records_match_selection" });
  try {
    const pdf = await createPdf(records, party, document);
    const filename = `swifthaul-legal-consent-${party}-${document}-${selectionMode}.pdf`;
    const subject = "SwiftHaul SA Legal & Consent Register - " + party + " / " + document;
    await sendSmtp(to, subject, pdf, filename);
    return reply(200, { success: true, sent: true, recipient: to, record_count: records.length, sender: "Account@swifthaul-sa.co.za" });
  } catch (error) {
    console.error("legal_register_email_failed", error);
    const message = error instanceof Error ? error.message : "email_delivery_failed";
    return reply(502, { error: message === "smtp_password_not_configured" ? message : "email_delivery_failed" });
  }
});
