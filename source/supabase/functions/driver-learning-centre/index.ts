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
const shuffle = <T>(values: T[]): T[] => {
  const result = [...values];
  const random = new Uint32Array(result.length);
  crypto.getRandomValues(random);
  for (let i = result.length - 1; i > 0; i--) {
    const j = random[i] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const safeError = (label: string, error: { message?: string } | null) => {
  if (error) console.error(label, error.message || "unknown");
};
type Body = { action?: string; module_key?: string; attempt_id?: string; answers?: unknown; acknowledged?: boolean };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const raw = await req.text();
  if (raw.length > 24000) return reply(413, { error: "request_too_large" });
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
  const { data: profile, error: profileError } = await admin
    .from("user_profiles").select("role,account_status").eq("id", driverId).maybeSingle();
  if (profileError) { safeError("training profile lookup failed", profileError); return reply(500, { error: "profile_lookup_failed" }); }
  if (!profile || profile.role !== "driver" || profile.account_status !== "active") {
    return reply(403, { error: "active_driver_account_required" });
  }
  const { data: driver, error: driverError } = await admin
    .from("driver_profiles").select("user_id").eq("user_id", driverId).maybeSingle();
  if (driverError) { safeError("training driver lookup failed", driverError); return reply(500, { error: "driver_profile_lookup_failed" }); }
  if (!driver) return reply(403, { error: "driver_profile_required" });

  const { data: course, error: courseError } = await admin
    .from("training_courses").select("id,course_key,version,title,status,pass_mark,attempt_limit,attempt_window_minutes,acknowledgement_text")
    .eq("course_key", "driver-core").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (courseError) { safeError("training course lookup failed", courseError); return reply(500, { error: "course_lookup_failed" }); }
  if (!course) return reply(404, { error: "training_course_not_found" });

  const { data: modules, error: moduleError } = await admin
    .from("training_modules").select("id,module_key,sort_order,title,summary,lesson_text,mandatory,active")
    .eq("course_id", course.id).eq("active", true).order("sort_order", { ascending: true });
  if (moduleError) { safeError("training modules lookup failed", moduleError); return reply(500, { error: "modules_lookup_failed" }); }
  const moduleRows = modules || [];
  const audit = async (eventType: string, moduleKey: string | null, attemptId: string | null, details: Record<string, unknown> = {}) => {
    const { error } = await admin.from("training_audit_events").insert({
      actor_user_id: driverId, driver_user_id: driverId, event_type: eventType,
      course_key: course.course_key, course_version: course.version, module_key: moduleKey,
      attempt_id: attemptId, details,
    });
    if (error) safeError("training audit insert failed", error);
  };

  if (body.action === "catalog") {
    const { data: completions, error: completionError } = await admin
      .from("training_module_completions").select("module_id,course_version,completed_at")
      .eq("driver_user_id", driverId).eq("course_id", course.id).eq("course_version", course.version);
    if (completionError) { safeError("training completion lookup failed", completionError); return reply(500, { error: "progress_lookup_failed" }); }
    const completed = new Map((completions || []).map((row: any) => [row.module_id, row.completed_at]));
    return reply(200, {
      course: { key: course.course_key, version: course.version, title: course.title, status: course.status,
        pass_mark: course.pass_mark, available: course.status === "pilot" || course.status === "active" },
      modules: moduleRows.map((module: any) => ({
        key: module.module_key, order: module.sort_order, title: module.title, summary: module.summary,
        mandatory: module.mandatory, completed_at: completed.get(module.id) || null,
      })),
      progress: { completed: completed.size, total_mandatory: moduleRows.filter((m: any) => m.mandatory).length },
    });
  }

  if (body.action === "start_attempt") {
    const moduleKey = typeof body.module_key === "string" ? body.module_key : "";
    if (!/^[a-z0-9-]{2,64}$/.test(moduleKey)) return reply(400, { error: "valid_module_key_required" });
    if (!["pilot", "active"].includes(course.status)) return reply(409, { error: "training_not_published", course_status: course.status });
    const module = moduleRows.find((row: any) => row.module_key === moduleKey && row.mandatory);
    if (!module) return reply(404, { error: "mandatory_module_not_found" });

    const { data: completion, error: completedError } = await admin
      .from("training_module_completions").select("id,completed_at")
      .eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
    if (completedError) { safeError("training completion check failed", completedError); return reply(500, { error: "progress_lookup_failed" }); }
    if (completion) return reply(200, { already_complete: true, completed_at: completion.completed_at });

    const now = new Date();
    const { data: previous, error: previousError } = await admin
      .from("training_attempts").select("id,attempt_number,status,expires_at,started_at")
      .eq("driver_user_id", driverId).eq("module_id", module.id).order("attempt_number", { ascending: false }).limit(20);
    if (previousError) { safeError("training attempts lookup failed", previousError); return reply(500, { error: "attempt_lookup_failed" }); }
    const attempts = previous || [];
    const inProgress = attempts.find((attempt: any) => ["started", "submitting"].includes(attempt.status) && new Date(attempt.expires_at).getTime() > now.getTime());
    if (inProgress) return reply(409, { error: "attempt_already_in_progress", attempt_id: inProgress.id, expires_at: inProgress.expires_at });
    const stale = attempts.filter((attempt: any) => ["started", "submitting"].includes(attempt.status) && new Date(attempt.expires_at).getTime() <= now.getTime());
    for (const attempt of stale) {
      await admin.from("training_attempts").update({ status: "expired" }).eq("id", attempt.id).in("status", ["started", "submitting"]);
    }
    const lastDay = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    // The database-side count is authoritative; this query prevents a client from resetting the limit.
    const { count, error: countError } = await admin.from("training_attempts")
      .select("id", { count: "exact", head: true }).eq("driver_user_id", driverId).eq("module_id", module.id).gte("started_at", lastDay);
    if (countError) { safeError("training attempt rate check failed", countError); return reply(500, { error: "attempt_rate_check_failed" }); }
    if ((count || 0) >= course.attempt_limit) return reply(429, { error: "daily_attempt_limit_reached", attempts_remaining: 0 });

    const { data: bank, error: bankError } = await admin.from("training_questions")
      .select("id,prompt,options,critical").eq("module_id", module.id).eq("enabled", true);
    if (bankError) { safeError("training question bank lookup failed", bankError); return reply(500, { error: "question_bank_unavailable" }); }
    if (!bank || bank.length < 5) return reply(503, { error: "assessment_not_ready" });
    const selected = shuffle(bank).slice(0, 5);
    const attemptNumber = Math.max(0, ...attempts.map((row: any) => row.attempt_number)) + 1;
    const expiresAt = new Date(now.getTime() + course.attempt_window_minutes * 60 * 1000).toISOString();
    const contentHash = await sha256(module.lesson_text);
    const assessmentSnapshot = selected.map((question: any) => ({
      id: question.id, prompt: question.prompt, options: question.options,
      correct_option: question.correct_option, critical: question.critical,
    }));
    const assessmentHash = await sha256(JSON.stringify(assessmentSnapshot));
    const { data: attempt, error: attemptError } = await admin.from("training_attempts").insert({
      driver_user_id: driverId, course_id: course.id, module_id: module.id, course_version: course.version,
      module_content_sha256: contentHash, assessment_sha256: assessmentHash,
      attempt_number: attemptNumber, pass_mark: course.pass_mark, expires_at: expiresAt,
    }).select("id,attempt_number,expires_at,pass_mark").single();
    if (attemptError || !attempt) { safeError("training attempt insert failed", attemptError); return reply(500, { error: "attempt_start_failed" }); }
    const questionRows = selected.map((question: any, index: number) => ({ attempt_id: attempt.id, question_id: question.id, display_order: index + 1 }));
    const { error: linkError } = await admin.from("training_attempt_questions").insert(questionRows);
    if (linkError) {
      safeError("training attempt question insert failed", linkError);
      await admin.from("training_attempts").update({ status: "expired" }).eq("id", attempt.id);
      return reply(500, { error: "attempt_start_failed" });
    }
    await audit("assessment_started", moduleKey, attempt.id, { attempt_number: attemptNumber, question_count: selected.length, expires_at: expiresAt });
    return reply(201, { attempt_id: attempt.id, attempt_number: attempt.attempt_number, expires_at: attempt.expires_at,
      pass_mark: attempt.pass_mark, questions: selected.map((question: any, index: number) => ({
        id: question.id, order: index + 1, prompt: question.prompt, options: question.options,
      })) });
  }

  if (body.action === "submit_attempt") {
    const attemptId = typeof body.attempt_id === "string" ? body.attempt_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(attemptId)) return reply(400, { error: "valid_attempt_id_required" });
    if (!Array.isArray(body.answers) || body.answers.length !== 5) return reply(400, { error: "five_answers_required" });
    const answers = new Map<string, string>();
    for (const item of body.answers as any[]) {
      if (!item || typeof item !== "object" || typeof item.question_id !== "string" || !/^[0-9a-f-]{36}$/i.test(item.question_id) ||
          !["A", "B", "C", "D"].includes(item.option) || answers.has(item.question_id)) {
        return reply(400, { error: "invalid_assessment_answers" });
      }
      answers.set(item.question_id, item.option);
    }
    const { data: attempt, error: attemptError } = await admin.from("training_attempts")
      .select("id,driver_user_id,course_id,module_id,course_version,module_content_sha256,assessment_sha256,status,expires_at,pass_mark,attempt_number")
      .eq("id", attemptId).eq("driver_user_id", driverId).maybeSingle();
    if (attemptError) { safeError("training attempt lookup failed", attemptError); return reply(500, { error: "attempt_lookup_failed" }); }
    if (!attempt) return reply(404, { error: "attempt_not_found" });
    if (attempt.status !== "started") return reply(409, { error: "attempt_already_submitted" });
    if (Date.now() > new Date(attempt.expires_at).getTime()) {
      await admin.from("training_attempts").update({ status: "expired" }).eq("id", attempt.id).eq("status", "started");
      return reply(410, { error: "attempt_expired" });
    }
    if (attempt.course_id !== course.id || attempt.course_version !== course.version) return reply(409, { error: "course_version_changed" });
    const module = moduleRows.find((row: any) => row.id === attempt.module_id);
    if (!module || await sha256(module.lesson_text) !== attempt.module_content_sha256) return reply(409, { error: "lesson_version_changed" });
    const { data: links, error: linksError } = await admin.from("training_attempt_questions")
      .select("question_id").eq("attempt_id", attempt.id).order("display_order", { ascending: true });
    if (linksError) { safeError("training attempt question lookup failed", linksError); return reply(500, { error: "attempt_questions_unavailable" }); }
    const selectedIds = (links || []).map((row: any) => row.question_id);
    if (selectedIds.length !== 5 || selectedIds.some((id: string) => !answers.has(id)) || answers.size !== selectedIds.length) {
      return reply(400, { error: "answers_do_not_match_attempt" });
    }
    const { data: claimed, error: claimError } = await admin.from("training_attempts")
      .update({ status: "submitting" }).eq("id", attempt.id).eq("driver_user_id", driverId).eq("status", "started")
      .select("id").maybeSingle();
    if (claimError) { safeError("training submission claim failed", claimError); return reply(500, { error: "assessment_claim_failed" }); }
    if (!claimed) return reply(409, { error: "attempt_already_submitted" });
    const { data: questions, error: questionError } = await admin.from("training_questions")
      .select("id,prompt,options,correct_option,critical").in("id", selectedIds);
    if (questionError || !questions || questions.length !== 5) { safeError("training assessment key lookup failed", questionError); return reply(500, { error: "assessment_unavailable" }); }
    const questionMap = new Map((questions as any[]).map((question: any) => [question.id, question]));
    const orderedQuestions = selectedIds.map((id: string) => questionMap.get(id)).filter(Boolean) as any[];
    if (orderedQuestions.length !== 5) return reply(409, { error: "assessment_bank_changed" });
    const currentAssessmentHash = await sha256(JSON.stringify(orderedQuestions.map((question: any) => ({
      id: question.id, prompt: question.prompt, options: question.options,
      correct_option: question.correct_option, critical: question.critical,
    }))));
    if (currentAssessmentHash !== attempt.assessment_sha256) return reply(409, { error: "assessment_version_changed" });
    let correct = 0, criticalMisses = 0;
    for (const question of orderedQuestions) {
      const selectedOption = answers.get(question.id)!;
      const isCorrect = selectedOption === question.correct_option;
      if (isCorrect) correct++;
      if (question.critical && !isCorrect) criticalMisses++;
      const { error } = await admin.from("training_attempt_questions")
        .update({ selected_option: selectedOption, is_correct: isCorrect })
        .eq("attempt_id", attempt.id).eq("question_id", question.id);
      if (error) { safeError("training answer record failed", error); return reply(500, { error: "assessment_record_failed" }); }
    }
    const score = Math.round(correct / orderedQuestions.length * 100);
    const passed = score >= attempt.pass_mark && criticalMisses === 0;
    const { error: updateError } = await admin.from("training_attempts").update({
      status: passed ? "passed" : "failed", score, critical_misses: criticalMisses, submitted_at: new Date().toISOString(),
    }).eq("id", attempt.id).eq("driver_user_id", driverId).eq("status", "submitting");
    if (updateError) { safeError("training attempt result update failed", updateError); return reply(500, { error: "assessment_result_save_failed" }); }
    await audit(passed ? "assessment_passed" : "assessment_failed", module.module_key, attempt.id,
      { score, pass_mark: attempt.pass_mark, critical_misses: criticalMisses, question_count: orderedQuestions.length });
    return reply(200, { passed, score, pass_mark: attempt.pass_mark, critical_items_passed: criticalMisses === 0,
      acknowledgement_required: passed, message: passed ? "Assessment passed. Confirm the module acknowledgement to record completion." : "Assessment not passed. Review the module and try again when eligible." });
  }

  if (body.action === "acknowledge") {
    const attemptId = typeof body.attempt_id === "string" ? body.attempt_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(attemptId) || body.acknowledged !== true) return reply(400, { error: "passed_attempt_and_explicit_acknowledgement_required" });
    const { data: attempt, error: attemptError } = await admin.from("training_attempts")
      .select("id,driver_user_id,course_id,module_id,course_version,module_content_sha256,status,score,critical_misses")
      .eq("id", attemptId).eq("driver_user_id", driverId).maybeSingle();
    if (attemptError) { safeError("training acknowledgement attempt lookup failed", attemptError); return reply(500, { error: "attempt_lookup_failed" }); }
    if (!attempt || attempt.status !== "passed" || attempt.course_id !== course.id || attempt.course_version !== course.version) {
      return reply(409, { error: "a_passed_current_version_attempt_is_required" });
    }
    const module = moduleRows.find((row: any) => row.id === attempt.module_id);
    if (!module || await sha256(module.lesson_text) !== attempt.module_content_sha256) return reply(409, { error: "lesson_version_changed" });
    const acknowledgementHash = await sha256(course.acknowledgement_text);
    const { data: existing, error: existingError } = await admin.from("training_acknowledgements")
      .select("id,attempt_id,acknowledged_at").eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
    if (existingError) { safeError("training acknowledgement lookup failed", existingError); return reply(500, { error: "acknowledgement_lookup_failed" }); }
    let acknowledgement = existing;
    if (!acknowledgement) {
      const { data: createdAck, error: ackError } = await admin.from("training_acknowledgements").insert({
        driver_user_id: driverId, course_id: course.id, module_id: module.id, attempt_id: attempt.id,
        course_version: course.version, module_content_sha256: attempt.module_content_sha256,
        acknowledgement_sha256: acknowledgementHash,
      }).select("id,attempt_id,acknowledged_at").single();
      if (ackError || !createdAck) {
        safeError("training acknowledgement insert failed", ackError);
        const { data: racedAck } = await admin.from("training_acknowledgements").select("id,attempt_id,acknowledged_at")
          .eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
        if (!racedAck) return reply(500, { error: "acknowledgement_record_failed" });
        acknowledgement = racedAck;
      } else acknowledgement = createdAck;
    }
    if (!acknowledgement) return reply(500, { error: "acknowledgement_record_failed" });
    const { data: existingCompletion, error: existingCompletionError } = await admin.from("training_module_completions")
      .select("id,completed_at").eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
    if (existingCompletionError) { safeError("training completion lookup failed", existingCompletionError); return reply(500, { error: "completion_lookup_failed" }); }
    if (existingCompletion) return reply(200, { completed: true, completed_at: existingCompletion.completed_at, already_recorded: true });
    const completionAttemptId = acknowledgement.attempt_id || attempt.id;
    const { data: completion, error: completionError } = await admin.from("training_module_completions").insert({
      driver_user_id: driverId, course_id: course.id, module_id: module.id, attempt_id: completionAttemptId,
      acknowledgement_id: acknowledgement.id, course_version: course.version,
      module_content_sha256: attempt.module_content_sha256,
    }).select("id,completed_at").single();
    if (completionError || !completion) {
      safeError("training completion insert failed", completionError);
      const { data: racedCompletion } = await admin.from("training_module_completions").select("id,completed_at")
        .eq("driver_user_id", driverId).eq("module_id", module.id).eq("course_version", course.version).maybeSingle();
      if (!racedCompletion) return reply(500, { error: "completion_record_failed" });
      return reply(200, { completed: true, completed_at: racedCompletion.completed_at, already_recorded: true });
    }
    await audit("module_completed", module.module_key, completionAttemptId, { score: attempt.score, acknowledgement_sha256: acknowledgementHash, completion_id: completion.id });
    return reply(201, { completed: true, completed_at: completion.completed_at, module_key: module.module_key, course_version: course.version });
  }

  return reply(400, { error: "unsupported_action" });
});
