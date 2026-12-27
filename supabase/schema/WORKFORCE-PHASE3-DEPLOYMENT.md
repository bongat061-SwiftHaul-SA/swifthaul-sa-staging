# Workforce Hub Phase 3 — deployment

This phase adds shift scheduling, employee clock-in/out, calculated weekly timesheets, overtime requests, leave applications and HR/Company Admin review.

## Deployment order

1. Apply `supabase/schema/employee-workforce-phase3.sql` to the SwiftHaul Supabase project.
2. Deploy `supabase/functions/employee-workforce/index.ts` as the `employee-workforce` Edge Function.
3. Set `verify_jwt=false` for this function because the handler validates the caller's Supabase session using `/auth/v1/user` before every action. Do not remove that in-handler authentication.
4. Publish the root `workforce.html` and `workforce.js` files with the updated Pages workflow.

## Access model

- Employees can see their own published shifts, attendance, timesheets and leave requests.
- HR Officers, HR Administrators and active Company Admins can publish shifts and review team timesheets, leave and attendance correction requests.
- The existing employee profile must first be linked to the signed-in user by opening Employee Workspace. The Workforce Hub is linked from that page.
- All four workforce tables have RLS enabled, and browser roles have no direct table privileges. The Edge Function uses the service role only after verifying the signed-in user and checking employee/manager access.
- No precise location tracking, salary calculation, payroll payment, or automatic BCEA overtime entitlement calculation is performed.

## Time and approval rules

- Attendance timestamps are stored as UTC instants and displayed in South African local time.
- Weekly hours are calculated server-side from completed clock records, less the recorded break duration. Employees cannot submit arbitrary total-hour values.
- Employees may submit overtime hours for review; these are requests, not automatic approval or wage calculations.
- Leave working days are entered by the employee and require HR/Company Admin review. Do not treat the displayed leave days as a legal entitlement balance until the company's leave policy and payroll rules are configured.
- Attendance corrections are flagged for HR review; the original clock records are not overwritten.

## Phase 4 additions

Apply `supabase/schema/employee-workforce-phase4.sql` after Phase 3. It adds an HR-reviewed approved-overtime field, constrained so approved overtime cannot exceed the employee's request.

The Workforce Hub includes a South Africa-local monthly calendar and an HR/Company Admin CSV export of approved weekly timesheet records. The export groups records by the week commencement date falling within the selected month; it does not prorate weeks across month boundaries, calculate wages, apply statutory deductions, or replace payroll review. Salary, banking details and tax identifiers are intentionally excluded.


## Phase 5 additions

Apply `supabase/schema/employee-workforce-phase5.sql` after Phase 4, then deploy the updated `employee-workforce` Edge Function and publish the updated Workforce Hub assets.

- HR Officers, HR Administrators and Company Admin can configure leave type enablement, annual policy entitlement, carry-over cap, evidence requirement, effective date and policy notes.
- Initial policy rows are deliberately seeded with zero entitlement days. HR must enter the approved SwiftHaul company policy; no statutory or contractual entitlement is assumed by the software.
- Employees can view enabled leave policy settings before submitting a request.
- Employees cannot submit a request for a disabled leave type or dates that overlap an existing pending or approved request.
- HR cannot approve a request that overlaps another approved leave period.
- Policy values are configuration records only. Automatic accrual, prorated balances, payroll deductions and legal entitlement calculations are not performed.
