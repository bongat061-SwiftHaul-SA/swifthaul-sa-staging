import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const ALLOWED_ORIGINS = new Set([
  "https://swifthaul-sa.co.za",
  "https://www.swifthaul-sa.co.za",
  "https://bongat061-swiftthaul-sa.github.io",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

function response(status: number, body: Record<string, unknown>, origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://swifthaul-sa.co.za";
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });
}

async function db(path: string, method = "GET", body?: unknown): Promise<any> {
  const result = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await result.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!result.ok) throw new Error(data?.message || "Workforce database request failed (" + result.status + ").");
  return data;
}

function select(table: string, filters: Record<string, string>) {
  const params = new URLSearchParams(filters);
  return db(table + "?" + params.toString());
}

async function signedInUser(req: Request): Promise<any> {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ") || !PUBLIC_KEY) throw new Error("Sign in to your SwiftHaul employee account.");
  const result = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: PUBLIC_KEY, Authorization: authorization },
  });
  if (!result.ok) throw new Error("Your session has expired. Sign in again.");
  const user = await result.json();
  if (!user.id || !user.email) throw new Error("A verified employee account is required.");
  return { ...user, email: String(user.email).trim().toLowerCase() };
}

async function getContext(user: any) {
  const adminRows = await select("user_profiles", {
    id: "eq." + user.id,
    role: "eq.admin",
    account_status: "eq.active",
    select: "id",
    limit: "1",
  });
  const hrRows = await select("hr_staff", {
    email: "eq." + user.email,
    user_id: "eq." + user.id,
    is_active: "eq.true",
    select: "hr_role",
    limit: "1",
  });
  const profiles = await select("employee_profiles", {
    email: "eq." + user.email,
    select: "id,employee_number,email,full_name,employee_status,user_id",
    limit: "1",
  });
  const employee = profiles?.[0] || null;
  const manager = !!adminRows?.length || !!hrRows?.length;
  if (employee && employee.user_id !== user.id) throw new Error("Your employee profile is linked to a different account.");
  if (employee && !["active", "on_leave"].includes(employee.employee_status)) throw new Error("Your employee profile is not active.");
  if (!employee && !manager) throw new Error("An active employee profile linked to this account is required. Open Employee Workspace first or contact HR.");
  return { employee, hr: hrRows?.[0] || null, admin: !!adminRows?.length };
}

function requireManager(context: any) {
  if (!context.hr && !context.admin) throw new Error("Only authorised HR staff or Company Admin can manage workforce records.");
}
function requireEmployee(context: any) {
  if (!context.employee) throw new Error("An active employee profile is required for this action.");
}

function validDate(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
function validIso(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  return new Date(value).toISOString();
}
function saWeekWindow(week: string) {
  const start = new Date(week + "T00:00:00+02:00");
  const end = new Date(start.getTime() + 7 * 86400000);
  return { start: start.toISOString(), end: end.toISOString(), endDate: new Date(end.getTime() - 86400000).toISOString().slice(0, 10) };
}

async function attachEmployees(rows: any[], selectFields: string) {
  const ids = [...new Set((rows || []).map((row: any) => row.employee_id))];
  if (!ids.length) return rows;
  const people = await select("employee_profiles", {
    id: "in.(" + ids.join(",") + ")",
    select: selectFields,
  });
  const byId = new Map((people || []).map((person: any) => [person.id, person]));
  for (const row of rows || []) row.employee = byId.get(row.employee_id) || null;
  return rows;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://swifthaul-sa.co.za";
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (req.method !== "POST") return response(405, { success: false, message: "Method not allowed." }, origin);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return response(403, { success: false, message: "Origin not allowed." }, origin);

  try {
    const user = await signedInUser(req);
    const context = await getContext(user);
    const input = await req.json();
    const action = String(input?.action || "");
    const employeeId = context.employee?.id || "";

    if (action === "access") {
      const employees = context.hr || context.admin ? await select("employee_profiles", {
        employee_status: "in.(active,on_leave)",
        select: "id,employee_number,full_name,department,job_title",
        order: "full_name.asc",
        limit: "500",
      }) : [];
      return response(200, { success: true, isManager: !!(context.hr || context.admin), employees: employees || [] }, origin);
    }

    if (action === "schedule_list") {
      const from = validIso(input.from) || new Date(Date.now() - 7 * 86400000).toISOString();
      const to = validIso(input.to) || new Date(Date.now() + 45 * 86400000).toISOString();
      const filters: Record<string, string> = {
        and: "(starts_at.gte." + from + ",starts_at.lte." + to + ")",
        select: "*",
        order: "starts_at.asc",
        limit: context.hr || context.admin ? "500" : "100",
      };
      if (!context.hr && !context.admin) {
        requireEmployee(context);
        filters.employee_id = "eq." + employeeId;
        filters.status = "eq.published";
      }
      const shifts = await select("employee_shifts", filters);
      if (context.hr || context.admin) await attachEmployees(shifts || [], "id,employee_number,full_name,department,job_title");
      return response(200, { success: true, shifts: shifts || [] }, origin);
    }

    if (action === "shift_save") {
      requireManager(context);
      const targetEmployee = String(input.employeeId || "");
      const startsAt = validIso(input.startsAt);
      const endsAt = validIso(input.endsAt);
      if (!targetEmployee || !startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) {
        throw new Error("Choose an employee and enter a valid shift start and end.");
      }
      const people = await select("employee_profiles", {
        id: "eq." + targetEmployee,
        employee_status: "in.(active,on_leave)",
        select: "id",
        limit: "1",
      });
      if (!people?.length) throw new Error("Choose an active employee.");
      const overlapFilters: Record<string, string> = {
        employee_id: "eq." + targetEmployee,
        and: "(starts_at.lt." + endsAt + ",ends_at.gt." + startsAt + ")",
        status: "in.(draft,published)",
        select: "id",
        limit: "5",
      };
      const overlaps = await select("employee_shifts", overlapFilters);
      if ((overlaps || []).some((shift: any) => shift.id !== input.id)) {
        throw new Error("This employee already has a shift that overlaps the selected time.");
      }
      const payload: Record<string, unknown> = {
        employee_id: targetEmployee,
        starts_at: startsAt,
        ends_at: endsAt,
        break_minutes: Math.max(0, Math.min(240, Number(input.breakMinutes) || 0)),
        work_location: String(input.location || "").slice(0, 160) || null,
        notes: String(input.notes || "").slice(0, 1000) || null,
        status: input.status === "draft" ? "draft" : "published",
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      if (input.id) await db("employee_shifts?id=eq." + encodeURIComponent(String(input.id)), "PATCH", payload);
      else {
        payload.created_by = user.id;
        await db("employee_shifts", "POST", [payload]);
      }
      return response(200, { success: true }, origin);
    }

    if (action === "attendance_list") {
      const from = validDate(input.from) || new Date(Date.now() - 30 * 86400000).toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
      const to = validDate(input.to) || new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
      const fromInstant = new Date(from + "T00:00:00+02:00").toISOString();
      const toInstant = new Date(new Date(to + "T00:00:00+02:00").getTime() + 86400000).toISOString();
      const filters: Record<string, string> = {
        and: "(clocked_in_at.gte." + fromInstant + ",clocked_in_at.lt." + toInstant + ")",
        select: "*",
        order: "clocked_in_at.desc",
        limit: context.hr || context.admin ? "500" : "100",
      };
      if (!context.hr && !context.admin) { requireEmployee(context); filters.employee_id = "eq." + employeeId; }
      const attendance = await select("employee_attendance", filters);
      if (context.hr || context.admin) await attachEmployees(attendance || [], "id,employee_number,full_name");
      return response(200, { success: true, attendance: attendance || [] }, origin);
    }

    if (action === "clock_in") {
      requireEmployee(context);
      const open = await select("employee_attendance", {
        employee_id: "eq." + employeeId,
        clocked_out_at: "is.null",
        select: "id",
        limit: "1",
      });
      if (open?.length) throw new Error("You are already clocked in. Clock out before starting another attendance record.");
      const shiftId = String(input.shiftId || "");
      if (shiftId) {
        const assigned = await select("employee_shifts", {
          id: "eq." + shiftId,
          employee_id: "eq." + employeeId,
          status: "eq.published",
          select: "id",
          limit: "1",
        });
        if (!assigned?.length) throw new Error("That shift is not assigned to your employee account.");
      }
      await db("employee_attendance", "POST", [{ employee_id: employeeId, shift_id: shiftId || null }]);
      return response(200, { success: true, message: "Clock-in recorded." }, origin);
    }

    if (action === "clock_out") {
      requireEmployee(context);
      const open = await select("employee_attendance", {
        employee_id: "eq." + employeeId,
        clocked_out_at: "is.null",
        select: "id,clocked_in_at",
        limit: "1",
      });
      if (!open?.length) throw new Error("There is no open clock-in record.");
      const breakMinutes = Number(input.breakMinutes);
      if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 360) throw new Error("Enter break minutes between 0 and 360.");
      if (Date.now() - Date.parse(open[0].clocked_in_at) < 60000) throw new Error("Clock-out must be at least one minute after clock-in.");
      await db("employee_attendance?id=eq." + open[0].id, "PATCH", {
        clocked_out_at: new Date().toISOString(),
        break_minutes: breakMinutes,
      });
      return response(200, { success: true, message: "Clock-out recorded." }, origin);
    }

    if (action === "correction_request") {
      requireEmployee(context);
      const id = String(input.id || "");
      const reason = String(input.reason || "").trim();
      if (reason.length < 8 || reason.length > 1000) throw new Error("Explain the attendance correction (8–1,000 characters).");
      const rows = await select("employee_attendance", {
        id: "eq." + id,
        employee_id: "eq." + employeeId,
        select: "id",
        limit: "1",
      });
      if (!rows?.length) throw new Error("Attendance record not found.");
      await db("employee_attendance?id=eq." + id, "PATCH", { correction_requested: true, correction_reason: reason });
      return response(200, { success: true }, origin);
    }

    if (action === "attendance_corrections") {
      requireManager(context);
      const rows = await select("employee_attendance", {
        correction_requested: "eq.true",
        select: "*",
        order: "clocked_in_at.desc",
        limit: "200",
      });
      await attachEmployees(rows || [], "id,employee_number,full_name");
      return response(200, { success: true, attendance: rows || [] }, origin);
    }

    if (action === "attendance_review") {
      requireManager(context);
      const id = String(input.id || "");
      const note = String(input.note || "").trim();
      if (note.length > 1000) throw new Error("Review note must be 1,000 characters or fewer.");
      const rows = await select("employee_attendance", {
        id: "eq." + id,
        correction_requested: "eq.true",
        select: "id",
        limit: "1",
      });
      if (!rows?.length) throw new Error("Pending attendance correction not found.");
      await db("employee_attendance?id=eq." + id, "PATCH", {
        correction_requested: false,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        review_note: note || "Reviewed by HR.",
      });
      return response(200, { success: true }, origin);
    }

    if (action === "timesheet_submit") {
      requireEmployee(context);
      const week = validDate(input.weekStart);
      if (!week) throw new Error("Choose a valid week commencing date.");
      if (new Date(week + "T12:00:00Z").getUTCDay() !== 1) throw new Error("Choose a Monday as the week commencing date.");
      const window = saWeekWindow(week);
      const attendance = await select("employee_attendance", {
        employee_id: "eq." + employeeId,
        and: "(clocked_in_at.gte." + window.start + ",clocked_in_at.lt." + window.end + ")",
        clocked_out_at: "not.is.null",
        select: "clocked_in_at,clocked_out_at,break_minutes",
        limit: "500",
      });
      if (!attendance?.length) throw new Error("No completed attendance records exist for this week.");
      let minutes = 0;
      for (const row of attendance) {
        const from = Math.max(Date.parse(window.start), Date.parse(row.clocked_in_at));
        const to = Math.min(Date.parse(window.end), Date.parse(row.clocked_out_at));
        minutes += Math.max(0, (to - from) / 60000 - (Number(row.break_minutes) || 0));
      }
      const totalHours = Math.round(minutes / 60 * 100) / 100;
      const overtimeHours = Math.max(0, Number(input.overtimeHours) || 0);
      if (overtimeHours > totalHours) throw new Error("Requested overtime cannot exceed total recorded hours.");
      const existing = await select("employee_timesheets", {
        employee_id: "eq." + employeeId,
        week_start: "eq." + week,
        select: "id,status",
        limit: "1",
      });
      if (existing?.[0]?.status === "approved") throw new Error("This week's timesheet has already been approved.");
      const payload = {
        employee_id: employeeId,
        week_start: week,
        week_end: window.endDate,
        total_hours: totalHours,
        overtime_requested_hours: overtimeHours,
        status: "submitted",
        employee_note: String(input.note || "").slice(0, 1000) || null,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (existing?.length) await db("employee_timesheets?id=eq." + existing[0].id, "PATCH", payload);
      else await db("employee_timesheets", "POST", [payload]);
      return response(200, { success: true, totalHours, overtimeHours }, origin);
    }

    if (action === "timesheet_list") {
      const filters: Record<string, string> = {
        select: "*",
        order: "week_start.desc",
        limit: context.hr || context.admin ? "300" : "52",
      };
      if (!context.hr && !context.admin) { requireEmployee(context); filters.employee_id = "eq." + employeeId; }
      const rows = await select("employee_timesheets", filters);
      if (context.hr || context.admin) await attachEmployees(rows || [], "id,employee_number,full_name,department");
      return response(200, { success: true, timesheets: rows || [] }, origin);
    }

    if (action === "timesheet_review") {
      requireManager(context);
      const id = String(input.id || "");
      const status = String(input.status || "");
      if (!["approved", "returned"].includes(status)) throw new Error("Choose approve or return.");
      const records = await select("employee_timesheets", { id: "eq." + id, select: "id,overtime_requested_hours", limit: "1" });
      if (!records?.length) throw new Error("Timesheet not found.");
      const requested = Number(records[0].overtime_requested_hours) || 0;
      const approvedOvertime = status === "approved" ? Number(input.approvedOvertimeHours ?? 0) : 0;
      if (!Number.isFinite(approvedOvertime) || approvedOvertime < 0 || approvedOvertime > requested) {
        throw new Error("Approved overtime must be between zero and the employee's requested overtime hours.");
      }
      const note = String(input.note || "").slice(0, 1000) || null;
      await db("employee_timesheets?id=eq." + id, "PATCH", {
        status,
        approved_overtime_hours: approvedOvertime,
        reviewer_id: user.id,
        reviewed_at: new Date().toISOString(),
        reviewer_note: note,
        updated_at: new Date().toISOString(),
      });
      return response(200, { success: true, approvedOvertimeHours: approvedOvertime }, origin);
    }

    if (action === "leave_create") {
      requireEmployee(context);
      const leaveType = String(input.leaveType || "");
      const startsOn = validDate(input.startsOn);
      const endsOn = validDate(input.endsOn);
      const days = Number(input.days);
      if (!["annual", "sick", "family_responsibility", "unpaid", "other"].includes(leaveType) ||
          !startsOn || !endsOn || endsOn < startsOn || !Number.isFinite(days) || days <= 0 || days > 366) {
        throw new Error("Enter valid leave type, dates and requested working days.");
      }
      const policies = await select("employee_leave_policies", {
        leave_type: "eq." + leaveType, enabled: "eq.true", select: "leave_type,effective_from", limit: "1",
      });
      if (!policies?.length) throw new Error("This leave type is not currently enabled. Contact HR.");
      const todaySA = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
      if (startsOn < policies[0].effective_from || policies[0].effective_from > todaySA) {
        throw new Error("The selected leave policy is not effective for the requested dates. Contact HR.");
      }
      const overlaps = await select("employee_leave_requests", {
        employee_id: "eq." + employeeId,
        status: "in.(pending,approved)",
        and: "(starts_on.lte." + endsOn + ",ends_on.gte." + startsOn + ")",
        select: "id",
        limit: "1",
      });
      if (overlaps?.length) throw new Error("These dates overlap an existing pending or approved leave request.");
      await db("employee_leave_requests", "POST", [{
        employee_id: employeeId,
        leave_type: leaveType,
        starts_on: startsOn,
        ends_on: endsOn,
        requested_days: days,
        reason: String(input.reason || "").slice(0, 1000) || null,
      }]);
      return response(200, { success: true }, origin);
    }

    if (action === "leave_list") {
      const filters: Record<string, string> = {
        select: "*",
        order: "starts_on.desc",
        limit: context.hr || context.admin ? "300" : "100",
      };
      if (!context.hr && !context.admin) filters.employee_id = "eq." + employeeId;
      const rows = await select("employee_leave_requests", filters);
      if (context.hr || context.admin) await attachEmployees(rows || [], "id,employee_number,full_name");
      return response(200, { success: true, leave: rows || [] }, origin);
    }

    if (action === "leave_policy_list") {
      const rows = await select("employee_leave_policies", {
        select: "*", order: "leave_type.asc", limit: "20",
      });
      return response(200, { success: true, policies: rows || [] }, origin);
    }

    if (action === "leave_policy_save") {
      requireManager(context);
      const leaveType = String(input.leaveType || "");
      const entitlement = Number(input.annualEntitlementDays);
      const carryover = Number(input.carryoverLimitDays);
      const effectiveFrom = validDate(input.effectiveFrom);
      if (!["annual", "sick", "family_responsibility", "unpaid", "other"].includes(leaveType) ||
          !Number.isFinite(entitlement) || entitlement < 0 || entitlement > 366 ||
          !Number.isFinite(carryover) || carryover < 0 || carryover > 366 || !effectiveFrom) {
        throw new Error("Enter a valid leave type, annual entitlement, carry-over limit and effective date.");
      }
      const payload = {
        annual_entitlement_days: entitlement,
        carryover_limit_days: carryover,
        requires_evidence: input.requiresEvidence === true,
        enabled: input.enabled !== false,
        policy_notes: String(input.notes || "").slice(0, 1000) || null,
        effective_from: effectiveFrom,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const existing = await select("employee_leave_policies", {
        leave_type: "eq." + leaveType, select: "leave_type", limit: "1",
      });
      if (existing?.length) await db("employee_leave_policies?leave_type=eq." + leaveType, "PATCH", payload);
      else await db("employee_leave_policies", "POST", [{ leave_type: leaveType, ...payload }]);
      return response(200, { success: true }, origin);
    }

    if (action === "leave_balance_list") {
      const filters: Record<string, string> = {
        select: "*", order: "period_start.desc", limit: context.hr || context.admin ? "500" : "100",
      };
      if (!context.hr && !context.admin) { requireEmployee(context); filters.employee_id = "eq." + employeeId; }
      const rows = await select("employee_leave_balances", filters);
      if (context.hr || context.admin) await attachEmployees(rows || [], "id,employee_number,full_name,department");
      return response(200, { success: true, balances: rows || [] }, origin);
    }

    if (action === "leave_balance_save") {
      requireManager(context);
      const targetEmployee = String(input.employeeId || "");
      const leaveType = String(input.leaveType || "");
      const periodStart = validDate(input.periodStart);
      const periodEnd = validDate(input.periodEnd);
      const allocated = Number(input.allocatedDays);
      const adjustment = Number(input.adjustmentDays || 0);
      if (!targetEmployee || !["annual", "sick", "family_responsibility", "unpaid", "other"].includes(leaveType) ||
          !periodStart || !periodEnd || periodEnd < periodStart ||
          !Number.isFinite(allocated) || allocated < 0 || allocated > 366 ||
          !Number.isFinite(adjustment) || adjustment < -366 || adjustment > 366) {
        throw new Error("Enter a valid employee, leave type, period, allocation and adjustment.");
      }
      const people = await select("employee_profiles", {
        id: "eq." + targetEmployee, employee_status: "in.(active,on_leave)",
        select: "id", limit: "1",
      });
      if (!people?.length) throw new Error("Choose an active employee.");
      const existing = await select("employee_leave_balances", {
        employee_id: "eq." + targetEmployee,
        leave_type: "eq." + leaveType,
        period_start: "eq." + periodStart,
        select: "id", limit: "1",
      });
      const payload = {
        employee_id: targetEmployee, leave_type: leaveType, period_start: periodStart, period_end: periodEnd,
        allocated_days: allocated, adjustment_days: adjustment,
        notes: String(input.notes || "").slice(0, 1000) || null,
        updated_by: user.id, updated_at: new Date().toISOString(),
      };
      if (existing?.length) await db("employee_leave_balances?id=eq." + existing[0].id, "PATCH", payload);
      else { payload.created_by = user.id; await db("employee_leave_balances", "POST", [payload]); }
      return response(200, { success: true }, origin);
    }

    if (action === "leave_review") {
      requireManager(context);
      const id = String(input.id || "");
      const status = String(input.status || "");
      if (!["approved", "declined"].includes(status)) throw new Error("Choose approve or decline.");
      const pending = await select("employee_leave_requests", {
        id: "eq." + id, status: "eq.pending", select: "id,employee_id,starts_on,ends_on", limit: "1",
      });
      if (!pending?.length) throw new Error("This leave request is no longer pending.");
      if (status === "approved") {
        const overlaps = await select("employee_leave_requests", {
          employee_id: "eq." + pending[0].employee_id,
          id: "neq." + id,
          status: "eq.approved",
          and: "(starts_on.lte." + pending[0].ends_on + ",ends_on.gte." + pending[0].starts_on + ")",
          select: "id",
          limit: "1",
        });
        if (overlaps?.length) throw new Error("This request overlaps another approved leave period.");
      }
      await db("employee_leave_requests?id=eq." + id, "PATCH", {
        status,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        reviewer_note: String(input.note || "").slice(0, 1000) || null,
        updated_at: new Date().toISOString(),
      });
      return response(200, { success: true }, origin);
    }

    return response(400, { success: false, message: "Unknown workforce action." }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Workforce request failed.";
    return response(message.startsWith("Only authorised") ? 403 : 400, { success: false, message }, origin);
  }
});
