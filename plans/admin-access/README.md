# Admin access management tickets

Status: all five tickets implemented; local verification passed; all three independent Luna quality reviews approved. Production release is pending.

## Scope

Any enabled guide editor (called an admin in the interface) can view approved admins and add another admin by email. New admins use the existing email-code sign-in flow. There is one permission level. Removing admins, owner roles, invitation emails, and public signup are outside this iteration.

The app currently checks `private.guide_editors` through `is_guide_editor()`. Sign-in uses `shouldCreateUser: false`, and hosted public signup is disabled. Adding an admin must therefore create or find a Supabase Auth account as well as enable its membership. Preserve existing memberships and all guide/media access checks.

## Assignment

Root authored the ticket specs. Each ticket is assigned to a `gpt-6-luna` implementation agent. Separate Luna reviewers run the requested code-quality audit only after verification passes. Commits, production changes, sending emails, and deployment remain gated.

| Ticket | Implementation owner | Implementation dependencies |
| --- | --- | --- |
| [AA-01: Manage admins page](AA-01-manage-admins-page.md) | Luna `aa01_impl` | AA-02 and AA-03 contracts |
| [AA-02: Account provisioning and membership](AA-02-account-provisioning.md) | Luna `aa02_impl` | AA-03 authorization contract |
| [AA-03: Authorization and credential boundary](AA-03-authorization.md) | Luna `aa03_impl` | None |
| [AA-04: End-to-end verification](AA-04-verification.md) | Luna `aa04_impl` | AA-01 through AA-03 implemented |
| [AA-05: Deployment and operator documentation](AA-05-release.md) | Luna `aa05_impl` | AA-04 passed; approved release |

AA-01 UI work and AA-02 service work can proceed in parallel after AA-03 fixes their interfaces. AA-04 can design fixtures and scenarios in parallel; its final run waits for integration. AA-05 can prepare documentation in parallel; production work waits for verification and approval.

## Shared design constraints

- Keep privileged Auth operations server-only. The existing `SUPABASE_STORAGE_SECRET_KEY` is documented as storage-only: do not silently reuse it for account administration. Specify a separate server-only Auth admin credential and its deployment requirements.
- Account provisioning and membership changes cross different systems. Retries must converge without duplicate accounts, and a failed operation must never display success. Do not compensate by deleting an existing account or changing its password/identity.
- Validate current caller membership at the database grant boundary, including concurrent revocation. A browser-only guard or a service-role write after a stale pre-check is insufficient.
- Prefer a narrow database function using the caller's verified session for membership changes and listing. Keep direct membership writes denied to browser roles. No caller-controlled administrator IDs or user metadata as authorization.
- Only enabled admins can see the approved list. Return only the email and membership details needed by the interface, never Auth secrets or unrelated account data. Use bounded results/pagination.
- Creating an account sends no invitation and requires no password chosen by the existing admin. A new admin proves email ownership through the existing OTP sign-in. Preserve six-digit sign-in behavior and existing signup settings.
- Record who granted access and when using trusted caller identity; preserve that original provenance on duplicate submissions. Define a safe re-enable policy for disabled memberships.
- Do not add removal, role hierarchies, marketing/invitation emails, public signup, or a general user management console.

## Verification approach

The installed Vercel `verification` skill is applicable: verify UI → server action → Auth/database → visible result, with durable effects and evidence. No project-local verification skill was found during specification. Extend the existing local Playwright and database authorization harnesses; do not send test messages to real inboxes or alter production accounts. The installed `create-verification-skill` can generate a tailored driver later if requested; that is not required for these tickets.

Each ticket must name intended files, interfaces, acceptance criteria, failure behavior, tests, and dependencies. Before implementation, resolve conflicting contracts across tickets. Run typecheck, tests, lint, build, and the relevant real-browser flow before release. Ask before committing as required by project instructions.

## Evidence and review

See [verification.md](verification.md) for the local checks and browser journey. Independent Luna reviewers cover database, service, and frontend/test structure in separate reports under /private/tmp/cubikerepair-admin-quality-review. Commit and push were approved by the user. Hosted migration, credential configuration, and deployment remain pending.
