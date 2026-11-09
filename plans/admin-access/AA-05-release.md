# AA-05 — Operator documentation and release preparation
Status: Documentation complete; production release pending approval
Owner: Luna implementation agent AA-05
Dependencies: Can draft docs now; release waits for AA-04 and independent reviews.
## Scope and files
Update README.md and .env.example (if present; otherwise the documented env example) with admin management usage, configuration and release/rollback instructions. Update plans/admin-access/README.md with verified status/evidence when supplied by root. No live service changes, commits, pushes, emails or deployment in this ticket.
## Documentation requirements
- Define admin as an enabled guide editor; all admins can add peers. Explain Manage guides → Manage admins → email → Add admin → new person requests OTP.
- Public signup stays disabled; account creation sends no invitation and no password is assigned by the granting admin. OTP verifies inbox possession.
- Document separate server-only SUPABASE_AUTH_ADMIN_SECRET_KEY for Auth provisioning. Storage key remains storage-only. Never use NEXT_PUBLIC_ for secrets or store real values in docs.
- List/grant RPCs use caller session and membership validation. Explain missing provisioning secret affects new accounts; existing account approval/listing can still work.
- Document disabled-member handling (operator controlled, no re-enable UI), trusted audit columns, duplicate/retry behavior, and safely retrying after account-only partial success.
- Describe local test configuration using only local secrets, isolation/cleanup and test artifacts.
## Release checklist
Before any production work: all checks + browser story pass and independent requested Luna reviews resolved. Ask before git commit/push per AGENTS.md. The current implementation request does not authorize new live credential copying or production account changes.
Apply reviewed migration before deploying application code; add dedicated secret to intended environment with explicit approval identifying source/destination and privilege. Do not widen preview access silently. Deploy approved commit, confirm runtime config and protected routing; use a user-authorized real email for manual OTP smoke test.
Rollback: roll back application deployment; additive migration can remain. Membership grants are durable and must not be undone broadly. Document known limitations; never claim deployed/live behavior based on local checks.
## Acceptance
A maintainer can configure, test, release and troubleshoot the feature from the docs without secrets in source. Statements match actual implementation. Production release marked pending until explicitly performed and verified.

