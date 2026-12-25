import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });
const sha256 = async (value: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};
const safeError = (label: string, error: { message?: string } | null) => {
  if (error) console.error(label, error.message || "unknown");
};
type Body = {
  action?: string;
  module_key?: string;
  course_version?: string;
  module_content_sha256?: string;
  acknowledged?: boolean;
  acknowledgement_text?: string;
  target_status?: string;
  confirm_publish?: boolean;
  policy_review_confirmed?: boolean;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const raw = await req.text();
  if (raw.length > 12000) return reply(413, { error: "request_too_large" });
  let body: Body;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "invalid_json" }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { error: "invalid_request" });

  const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const driverId = authData.user.id;

  const { data: profile, error: profileError } = await admin.from("user_profiles")
    .select("role,account_status").eq("id", driverId).maybeSingle();
  if (profileError) { safeError("training profile lookup failed", profileError); return reply(500, { error: "profile_lookup_failed" }); }
  if (!profile || profile.account_status !== "active") {
    return reply(403, { error: "account_not_active" });
  }

  if (body.action === "admin_catalog" || body.action === "publish_course") {
    if (profile.role !== "admin") return reply(403, { error: "company_admin_required" });
    const { data: adminCourse, error: adminCourseError } = await admin.from("training_courses")
      .select("id,course_key,version,title,status,acknowledgement_text,published_at")
      .eq("course_key", "driver-core").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (adminCourseError) { safeError("admin training course lookup failed", adminCourseError); return reply(500, { error: "course_lookup_failed" }); }
    if (!adminCourse) return reply(404, { error: "training_course_not_found" });
    const { data: adminModules, error: adminModulesError } = await admin.from("training_modules")
      .select("module_key,sort_order,title,summary,lesson_text,mandatory,active")
      .eq("course_id", adminCourse.id).eq("active", true).order("sort_order", { ascending: true });
    if (adminModulesError) { safeError("admin training module lookup failed", adminModulesError); return reply(500, { error: "modules_lookup_failed" }); }
    if (body.action === "admin_catalog") {
      return reply(200, { course: { key: adminCourse.course_key, version: adminCourse.version,
        title: adminCourse.title, status: adminCourse.status, published_at: adminCourse.published_at },
        modules: adminModules || [] });
    }
    if (body.target_status !== "pilot" || body.confirm_publish !== true || body.policy_review_confirmed !== true) {
      return reply(400, { error: "explicit_pilot_publication_and_policy_review_confirmation_required" });
    }
    if (adminCourse.status !== "draft") {
      return reply(409, { error: "course_not_in_draft", course_status: adminCourse.status });
    }
    const { data: published, error: publishError } = await admin.from("training_courses")
      .update({ status: "pilot", published_at: new Date().toISOString() })
      .eq("id", adminCourse.id).eq("status", "draft")
      .select("id,course_key,version,status,published_at").maybeSingle();
    if (publishError || !published) {
      safeError("training course pilot publication failed", publishError);
      return reply(409, { error: "course_publication_conflict" });
    }
    const { error: auditError } = await admin.from("training_audit_events").insert({
      actor_user_id: driverId, driver_user_id: null, event_type: "course_published_to_pilot",
      course_key: adminCourse.course_key, course_version: adminCourse.version,
      module_key: null, details: { target_status: "pilot", policy_review_confirmed: true, published_at: published.published_at },
    });
    if (auditError) {
      safeError("training publication audit insert failed", auditError);
      await admin.from("training_courses").update({ status: "draft", published_at: null })
        .eq("id", adminCourse.id).eq("status", "pilot");
      return reply(500, { error: "publication_audit_failed_course_reverted_to_draft" });
    }
    return reply(200, { published: true, course: published });
  }

  if (profile.role !== "driver") return reply(403, { error: "driver_account_required" });
  const { data: driver, error: driverError } = await admin.from("driver_profiles")
    .select("user_id").eq("user_id", driverId).maybeSingle();
  if (driverError) { safeError("training driver lookup failed", driverError); return reply(500, { error: "driver_profile_lookup_failed" }); }
  if (!driver) return reply(403, { error: "driver_profile_required" });

  const { data: course, error: courseError } = await admin.from("training_courses")
    .select("id,course_key,version,title,status,acknowledgement_text")
    .eq("course_key", "driver-core").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (courseError) { safeError("training course lookup failed", courseError); return reply(500, { error: "course_lookup_failed" }); }
  if (!course) return reply(404, { error: "training_course_not_found" });

  const { data: modules, error: moduleError } = await admin.from("training_modules")
    .select("id,module_key,sort_order,title,summary,lesson_text,mandatory,active")
    .eq("course_id", course.id).eq("active", true).order("sort_order", { ascending: true });
  if (moduleError) { safeError("training modules lookup failed", moduleError); return reply(500, { error: "modules_lookup_failed" }); }
  const moduleRows = modules || [];
  const audit = async (eventType: string, moduleKey: string | null, details: Record<string, unknown> = {}) => {
    const { error } = await admin.from("training_audit_events").insert({
      actor_user_id: driverId, driver_user_id: driverId, event_type: eventType,
      course_key: course.course_key, course_version: course.version, module_key: moduleKey, details,
    });
    if (error) safeError("training audit insert failed", error);
  };

  if (body.action === "email_handbook") {
    const verifiedEmail = authData.user.email_confirmed_at ? authData.user.email : null;
    if (!verifiedEmail) return reply(403, { error: "verified_account_email_required" });
    if (!["pilot", "active"].includes(course.status)) {
      return reply(409, { error: "training_not_published", course_status: course.status });
    }
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
    if (!resendKey || !fromEmail) return reply(503, { error: "handbook_email_not_configured" });

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recentRequests, error: rateError } = await admin.from("training_audit_events")
      .select("id").eq("driver_user_id", driverId)
      .eq("event_type", "driver_handbook_email_requested").gte("created_at", since).limit(1);
    if (rateError) {
      safeError("handbook email rate-limit lookup failed", rateError);
      return reply(500, { error: "handbook_email_rate_check_failed" });
    }
    if (recentRequests?.length) return reply(429, { error: "handbook_email_rate_limited" });

    const { error: requestLogError } = await admin.from("training_audit_events").insert({
      actor_user_id: driverId, driver_user_id: driverId,
      event_type: "driver_handbook_email_requested", course_key: course.course_key,
      course_version: course.version, module_key: null,
      details: { destination: "verified_account_email", status: "requested" },
    });
    if (requestLogError) {
      safeError("handbook email request audit insert failed", requestLogError);
      return reply(500, { error: "handbook_email_audit_failed" });
    }

    const appUrl = "https://swifthaul-sa.co.za/driver/";
    const subject = "Your SwiftHaul//SA Driver Learning Centre";
    const text = "Your Driver Learning Centre is ready. Sign in to the SwiftHaul Driver app, open More → Driver Learning Centre, then choose Print handbook / Save as PDF. Your training completion is recorded only when you complete the read-and-understood acknowledgement in the app.\n\n" + appUrl;
    const html = '<div style="font-family:Arial,sans-serif;line-height:1.6;color:#18202b"><h1>SwiftHaul//SA Driver Learning Centre</h1><p>Your driver handbook and eight learning modules are available in the authenticated Driver app.</p><p><a href="' + appUrl + '">Open the Driver app</a>, sign in, then open <strong>More → Driver Learning Centre</strong>. Choose <strong>Print handbook / Save as PDF</strong> to save a copy.</p><p>Printing or emailing this access link does not record training completion. Only the read-and-understood acknowledgement recorded in the app does that.</p></div>';
    const idempotencyKey = "driver-handbook-" + driverId + "-" + Math.floor(Date.now() / 3600000);
    let sendResponse: Response;
    try {
      sendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + resendKey,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from: fromEmail, to: [verifiedEmail], subject, text, html }),
      });
    } catch (error) {
      safeError("handbook email provider request failed", error as { message?: string });
      return reply(502, { error: "handbook_email_delivery_failed" });
    }
    if (!sendResponse.ok) {
      const providerMessage = await sendResponse.text();
      console.error("handbook email provider rejected request", sendResponse.status, providerMessage.slice(0, 500));
      return reply(502, { error: "handbook_email_delivery_failed" });
    }
    const sendResult = await sendResponse.json().catch(() => ({}));
    const { error: sentLogError } = await admin.from("training_audit_events").insert({
      actor_user_id: driverId, driver_user_id: driverId,
      event_type: "driver_handbook_email_sent", course_key: course.course_key,
      course_version: course.version, module_key: null,
      details: { destination: "verified_account_email", provider: "resend", provider_message_id: sendResult?.id || null },
    });
    if (sentLogError) safeError("handbook email sent audit insert failed", sentLogError);
    return reply(200, { sent: true, destination: "verified_account_email" });
  }

  if (body.action === "catalog") {
    const { data: completions, error: completionError } = await admin.from("training_module_completions")
      .select("module_id,course_version,completed_at").eq("driver_user_id", driverId)
      .eq("course_id", course.id).eq("course_version", course.version);
    if (completionError) { safeError("training completion lookup failed", completionError); return reply(500, { error: "progress_lookup_failed" }); }
    const completed = new Map((completions || []).map((row: any) => [row.module_id, row.completed_at]));
    return reply(200, {
      course: { key: course.course_key, version: course.version, title: course.title, status: course.status,
        acknowledgement_text: course.acknowledgement_text, available: course.status === "pilot" || course.status === "active" },
      modules: await Promise.all(moduleRows.map(async (module: any) => ({
        key: module.module_key, order: module.sort_order, title: module.title, summary: module.summary,
        lesson_text: module.lesson_text, content_sha256: await sha256(module.lesson_text), mandatory: module.mandatory,
        completed_at: completed.get(module.id) || null,
      }))),
      progress: { completed: completed.size, total_mandatory: moduleRows.filter((m: any) => m.mandatory).length },
    });
  }

  if (body.action === "acknowledge_module") {
    const moduleKey = typeof body.module_key === "string" ? body.module_key : "";
    if (!/^[a-z0-9-]{2,64}$/.test(moduleKey)) return reply(400, { error: "valid_module_key_required" });
    if (body.acknowledged !== true || typeof body.acknowledgement_text !== "string") {
      return reply(400, { error: "explicit_read_and_understood_acknowledgement_required" });
    }
    if (body.course_version !== course.version) return reply(409, { error: "course_version_changed" });
    if (typeof body.module_content_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(body.module_content_sha256)) {
      return reply(400, { error: "current_module_content_hash_required" });
    }
    if (!["pilot", "active"].includes(course.status)) return reply(409, { error: "training_not_published", course_status: course.status });
    if (body.acknowledgement_text !== course.acknowledgement_text) return reply(409, { error: "acknowledgement_text_changed" });
    const module = moduleRows.find((row: any) => row.module_key === moduleKey && row.mandatory);
    if (!module) return reply(404, { error: "mandatory_module_not_found" });
    const contentHash = await sha256(module.lesson_text);
    if (contentHash !== body.module_content_sha256) return reply(409, { error: "lesson_version_changed" });
    const acknowledgementHash = await sha256(course.acknowledgement_text);

    const { data: existing, error: existingError } = await admin.from("training_acknowledgements")
      .select("id,acknowledged_at").eq("driver_user_id", driverId).eq("module_id", module.id)
      .eq("course_version", course.version).maybeSingle();
    if (existingError) { safeError("training acknowledgement lookup failed", existingError); return reply(500, { error: "acknowledgement_lookup_failed" }); }
    let acknowledgement = existing;
    if (!acknowledgement) {
      const { data: createdAcknowledgement, error: ackError } = await admin.from("training_acknowledgements").insert({
        driver_user_id: driverId, course_id: course.id, module_id: module.id,
        course_version: course.version, module_content_sha256: contentHash,
        acknowledgement_sha256: acknowledgementHash,
      }).select("id,acknowledged_at").single();
      if (ackError || !createdAcknowledgement) {
        safeError("training acknowledgement insert failed", ackError);
        const { data: raced } = await admin.from("training_acknowledgements").select("id,acknowledged_at")
          .eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
        if (!raced) return reply(500, { error: "acknowledgement_record_failed" });
        acknowledgement = raced;
      } else acknowledgement = createdAcknowledgement;
    }
    if (!acknowledgement) return reply(500, { error: "acknowledgement_record_failed" });
    const { data: existingCompletion, error: existingCompletionError } = await admin.from("training_module_completions")
      .select("id,completed_at").eq("driver_user_id", driverId).eq("module_id", module.id)
      .eq("course_version", course.version).maybeSingle();
    if (existingCompletionError) { safeError("training completion lookup failed", existingCompletionError); return reply(500, { error: "completion_lookup_failed" }); }
    if (existingCompletion) return reply(200, { completed: true, already_recorded: true, completed_at: existingCompletion.completed_at });
    const { data: completion, error: completionError } = await admin.from("training_module_completions").insert({
      driver_user_id: driverId, course_id: course.id, module_id: module.id,
      acknowledgement_id: acknowledgement.id, course_version: course.version,
      module_content_sha256: contentHash,
    }).select("id,completed_at").single();
    if (completionError || !completion) {
      safeError("training completion insert failed", completionError);
      return reply(500, { error: "completion_record_failed_retry_same_module" });
    }
    await audit("module_read_and_understood_acknowledged", moduleKey, {
      acknowledgement_id: acknowledgement.id, acknowledgement_sha256: acknowledgementHash,
      module_content_sha256: contentHash, completion_id: completion.id,
    });
    return reply(201, { completed: true, completed_at: completion.completed_at,
      module_key: moduleKey, course_version: course.version });
  }
  return reply(400, { error: "unsupported_action" });
});
