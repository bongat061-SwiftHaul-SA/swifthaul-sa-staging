# SwiftHaul employee invitation email template

## Supabase Auth configuration

The employee invitation endpoint writes these fields to Auth user metadata:
- `full_name`
- `employee_number`
- `department`
- `job_title`
- `employment_type`
- `work_arrangement`
- `start_date`

To display the branded welcome message, open the Supabase project **Authentication → Email Templates → Invite user** and paste the HTML from `employee-invitation.html`. Set the subject to:

`Welcome to SwiftHaul SA — your employee workspace invitation`

The template uses Supabase's `{{ .ConfirmationURL }}` and `{{ .Data.* }}` variables. Keep the invite redirect URL allow-listed:

`https://bongat061-swiftthaul-sa.github.io/swifthaul-sa-staging/support-reset-password.html`

The template intentionally excludes salary, ID/passport numbers, bank account details and passwords. Those details must never be included in an invitation email.
