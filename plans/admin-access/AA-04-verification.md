# AA-04 — Verify admin onboarding end to end
Status: Implemented and locally verified; independent Luna review approved
Owner: Luna implementation agent AA-04
Dependencies: AA-01..AA-03 integrated; fixture/test design can start earlier.
## Scope and files
Extend existing local real-Supabase and Playwright harnesses with tests/admin-access.test.mjs and an admin browser workflow/spec as appropriate. Wire into tests/run-db.mjs and tests/run-e2e.mjs without leaking operator secrets into the app. The app receives only the dedicated SUPABASE_AUTH_ADMIN_SECRET_KEY needed for this feature. Keep test-only credentials in test processes.
## Proof standard
Use the installed Vercel verification approach: browser action → server → Auth/database effect → visible result. Unit tests/build success alone are insufficient. Run only local services; use run-owned accounts and the local email inbox. Never send to real inboxes or mutate hosted accounts. Capture useful Playwright screenshots/traces in test artifacts without OTPs/keys.
## Required scenarios
- Existing admin navigates to Manage admins, adds a new email, sees success/list persistence after reload. Assert exactly one Auth account and active membership with trusted granting admin provenance.
- New person requests six-digit OTP through the normal UI, signs in via local inbox code, reaches editor, creates a draft and reloads it to prove durable access.
- Existing account, already-enabled admin, normalized duplicate, simultaneous duplicate, disabled target and partial-failure retry.
- Anonymous/non-admin/disabled caller denied at route/action/RPC. Revocation between precheck and final RPC cannot grant membership.
- Invalid email/File-valued FormData, bounded pagination, no direct table writes/provenance forgery.
- Provider failure and missing admin credential never report success or destroy account; retry can complete after orphan Auth creation.
- Keyboard/form announcements and 320/390/768/1440px layouts; public pages contain no admin email list.
## Run and completion
Run npm run typecheck, npm run lint, npm test, npm run test:db, npm run build, npm run test:e2e. Use existing local setup and record any prerequisites/blockers accurately; do not weaken assertions to manufacture a pass.
Retain evidence; clean only fixtures and processes owned by the test run. Do not run destructive DB reset or parallel shared DB/browser test suites. Tests must leave current seed/publication state intact.
Only after verification passes may root launch separate Luna reviewers using the requested thermo-nuclear-code-quality-review skill. Reviewers are distinct from implementers, read-only, and produce separate detail reports plus a root summary. Any accepted fixes require relevant verification again.

