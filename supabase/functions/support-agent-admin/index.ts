import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const inviteRedirect = "https://bongat061-swiftthaul-sa.github.io/swifthaul-sa-staging/support-reset-password.html";
const allowedOrigins = new Set(["https://swifthaul-sa.co.za", "https://www.swifthaul-sa.co.za", "https://localhost", "https://bongat061-swiftthaul-sa.github.io"]);

function response(status: number, body: Record<string, unknown>, origin: string | null = null) {
  const allowOrigin = origin && allowedOrigins.has(origin) ? origin : "https://swifthaul-sa.co.za";
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": allowOrigin, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" } });
}
async function db(path: string, method = "GET", body?: unknown) {
  const r = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text(); let data: any = null; try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!r.ok) throw new Error(data?.message || `Database request failed (${r.status})`);
  return data;
}
async function requireSignedInUser(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || !publicKey) throw new Error("A valid invitation or password-recovery session is required.");
  const r = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: publicKey, Authorization: auth } });
  if (!r.ok) throw new Error("Your secure link has expired. Request a new invitation or recovery email.");
  return await r.json();
}
async function requireCompanyAdmin(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || !publicKey) throw new Error("Company Admin sign-in is required.");
  const r = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: publicKey, Authorization: auth } });
  if (!r.ok) throw new Error("Your session is invalid or expired. Sign in again.");
  const user = await r.json();
  const profiles = await db(`user_profiles?id=eq.${user.id}&select=id,role,account_status,full_name&limit=1`);
  const profile = profiles?.[0];
  if (!profile || profile.role !== "admin" || profile.account_status !== "active") throw new Error("Only an active Company Admin can manage support agents.");
  return { ...user, profile };
}
async function inviteAuthUser(email: string, displayName: string, employee: Record<string, unknown>) {
  const url = new URL(`${supabaseUrl}/auth/v1/invite`);
  url.searchParams.set("redirect_to", inviteRedirect);
  const r = await fetch(url, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, data: { full_name: displayName || email, employee_number: employee.employee_number, department: employee.department, job_title: employee.job_title, employment_type: employee.employment_type, work_arrangement: employee.work_arrangement, start_date: employee.start_date } }),
  });
  const raw = await r.text(); let data: any = null; try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (r.ok) return { invited: true };
  const detail = String(data?.msg || data?.message || data?.error_description || data?.error || data?.code || "");
  const duplicate = data?.code === "email_exists" || /already registered|already exists|email_exists|user already/i.test(detail);
  if (duplicate) return { invited: false };
  throw new Error(detail || `Could not send invitation email (${r.status}). Check Supabase Auth email configuration and allowed redirect URLs.`);
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    const allowOrigin = origin && allowedOrigins.has(origin) ? origin : "https://swifthaul-sa.co.za";
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": allowOrigin, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" } });
  }
  if (req.method !== "POST") return response(405, { success: false, message: "Method not allowed." }, origin);
  try {
    const input = await req.json(); const action = String(input?.action || "");
    if (action === "verify_password_setup") {
      const user = await requireSignedInUser(req);
      const email = String(user.email || "").trim().toLowerCase();
      const [agent, employee] = email ? await Promise.all([
        db(`support_agents?email=eq.${encodeURIComponent(email)}&is_active=eq.true&select=email,support_role&limit=1`),
        db(`employee_profiles?email=eq.${encodeURIComponent(email)}&employee_status=in.(invited,active,on_leave)&select=email,employee_status&limit=1`)
      ]) : [[],[]];
      if (!agent?.length && !employee?.length) return response(403, { success: false, message: "This account is not authorised for a SwiftHaul employee or support workspace." }, origin);
      if (agent?.length) {
        await db(`support_agents?email=eq.${encodeURIComponent(email)}&is_active=eq.true`, "PATCH", { user_id: user.id, updated_at: new Date().toISOString() });
      }
      return response(200, { success: true, allowed: true, employee: !!employee?.length, supportAgent: !!agent?.length }, origin);
    }
    const admin = await requireCompanyAdmin(req);
    if (action === "list") {
      const [agents, employees] = await Promise.all([
        db("support_agents?select=email,display_name,support_role,is_active,created_at,updated_at&order=support_role.asc,email.asc"),
        db("employee_profiles?select=email,employee_number,department,job_title,employee_status")
      ]);
      const employeeByEmail = new Map((employees || []).map((item: any) => [item.email, item]));
      const enriched = (agents || []).map((agent: any) => ({ ...agent, employee: employeeByEmail.get(agent.email) || null }));
      return response(200, { success: true, agents: enriched }, origin);
    }
    if (action === "add") {
      const email = String(input?.email || "").trim().toLowerCase();
      const displayName = String(input?.displayName || "").trim().slice(0, 100);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return response(400, { success: false, message: "Enter a valid staff email address." }, origin);
      if (email === "support@swifthaul-sa.co.za") return response(409, { success: false, message: "The support administrator account is managed separately." }, origin);
      const existing = await db(`support_agents?email=eq.${encodeURIComponent(email)}&select=email,display_name,support_role,is_active,added_by&limit=1`);
      if (existing?.[0]?.support_role === "support_admin") return response(409, { success: false, message: "The support administrator account cannot be changed." }, origin);
      const previous = existing?.[0] || null;
      const employment = input?.employment && typeof input.employment === "object" ? input.employment : {};
      const employmentType = String(employment.employmentType || "").trim();
      const workArrangement = String(employment.workArrangement || "").trim();
      const startDate = String(employment.startDate || "").trim();
      if (employmentType && !["permanent","fixed_term","part_time","temporary","intern"].includes(employmentType)) return response(400,{success:false,message:"Choose a valid employment type."},origin);
      if (workArrangement && !["office","hybrid","remote","field"].includes(workArrangement)) return response(400,{success:false,message:"Choose a valid work arrangement."},origin);
      if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return response(400,{success:false,message:"Enter a valid employment start date."},origin);
      const employeeRows = await db(`employee_profiles?email=eq.${encodeURIComponent(email)}&select=id,employee_number,email,full_name,department,job_title,employment_type,work_arrangement,work_location,manager_name,start_date,employee_status,onboarding_completed,created_by&limit=1`);
      const previousEmployee = employeeRows?.[0] || null;
      const employeePayload = {
        email, full_name: displayName || email,
        department: String(employment.department || "Customer Support").trim().slice(0,100) || "Customer Support",
        job_title: String(employment.jobTitle || "Support Agent").trim().slice(0,100) || "Support Agent",
        employment_type: employmentType || null, work_arrangement: workArrangement || null,
        work_location: String(employment.workLocation || "").trim().slice(0,160) || null,
        manager_name: String(employment.managerName || "").trim().slice(0,120) || null,
        start_date: startDate || null, employee_status: previousEmployee?.employee_status === "active" ? "active" : "invited",
        created_by: previousEmployee?.created_by || admin.id, updated_at: new Date().toISOString()
      };
      await db(previousEmployee ? `employee_profiles?id=eq.${previousEmployee.id}` : "employee_profiles", previousEmployee ? "PATCH" : "POST",
        previousEmployee ? employeePayload : [employeePayload]);
      const savedEmployeeRows = await db(`employee_profiles?email=eq.${encodeURIComponent(email)}&select=id,employee_number,email,full_name,department,job_title,employment_type,work_arrangement,work_location,manager_name,start_date,employee_status&limit=1`);
      const employeeRecord = savedEmployeeRows?.[0];
      await db(previous ? `support_agents?email=eq.${encodeURIComponent(email)}` : "support_agents", previous ? "PATCH" : "POST",
        previous ? { display_name: displayName || null, support_role: "agent", is_active: true, added_by: admin.id, updated_at: new Date().toISOString() }
          : [{ email, display_name: displayName || null, support_role: "agent", is_active: true, added_by: admin.id }]);
      try {
        const invitation = await inviteAuthUser(email, displayName, employeeRecord);
        return response(200, {
          success: true, invited: invitation.invited, existingAccount: !invitation.invited,
          message: invitation.invited ? "Invitation sent with employee onboarding details. The staff member must create their own password." : "Existing SwiftHaul account found. Employee profile and support access are active; the employee keeps their existing password.",
          employee: employeeRecord,
          agent: { email, display_name: displayName || null, support_role: "agent", is_active: true }
        }, origin);
      } catch (error) {
        if (previous) {
          await db(`support_agents?email=eq.${encodeURIComponent(email)}`, "PATCH", { display_name: previous.display_name, support_role: previous.support_role, is_active: previous.is_active, added_by: previous.added_by, updated_at: new Date().toISOString() });
        } else {
          await db(`support_agents?email=eq.${encodeURIComponent(email)}`, "DELETE");
        }
        if (previousEmployee) await db(`employee_profiles?id=eq.${previousEmployee.id}`, "PATCH", previousEmployee);
        else await db(`employee_profiles?email=eq.${encodeURIComponent(email)}`, "DELETE");
        throw error;
      }
    }
    if (action === "remove") {
      const email = String(input?.email || "").trim().toLowerCase();
      if (!email || email === "support@swifthaul-sa.co.za") return response(409, { success: false, message: "The support administrator cannot be removed." }, origin);
      const rows = await db(`support_agents?email=eq.${encodeURIComponent(email)}&support_role=eq.agent`, "PATCH", { is_active: false, updated_at: new Date().toISOString() });
      if (!rows?.length) return response(404, { success: false, message: "Active support agent not found." }, origin);
      return response(200, { success: true, email, is_active: false }, origin);
    }
    return response(400, { success: false, message: "Unknown support-agent management action." }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Support-agent management failed.";
    return response(message.includes("Only an active") ? 403 : 400, { success: false, message }, origin);
  }
});
