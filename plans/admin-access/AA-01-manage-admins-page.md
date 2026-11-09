# AA-01 — Manage admins page
Status: Implemented and locally verified; independent Luna review approved
Owner: Luna implementation agent AA-01
Dependencies: AA-02 and AA-03 interfaces below; UI can be built against these contracts.
## User outcome
An enabled admin opens Manage admins from Manage guides, views approved emails, and adds an email. All enabled editors have equal admin permissions.
## Scope and files
Add src/app/admin/admins/page.tsx, actions.ts, and add-admin-form.tsx. Add a Manage admins link to src/app/admin/guides/page.tsx. Reuse existing Cornell utility styling; add only necessary rules in src/app/globals.css. Use existing requireEditor/editorAccess and SignOut. No deletion, roles, invitation emails, or password inputs.
## Contract
AA-02 exposes listAdmins(page) returning {admins: {email, added_at}[], hasNext:boolean}, and addAdmin(email) returning a discriminated result with kind: added | already_enabled | disabled | invalid | denied | unavailable. Results must preserve entered email and distinguish failure from success.
The server action validates the FormData field is a string (not a File), delegates to addAdmin, and returns a serializable state {email,message,kind}; redirect unauthenticated callers to login or show a sign-in message, and deny non-admin callers. Do not catch redirect exceptions. Revalidate /admin/admins only after confirmed success.
## Acceptance criteria
- Protected /admin/admins has a heading, back link to Manage guides, labeled email field, Add admin action, and approved admin list.
- Render 20 admins per page; bounded positive page input, Previous/Next navigation, and useful empty/out-of-range states.
- Success explicitly says the person can sign in with that email. Repeated submission says already approved. Disabled access directs operator help; this UI cannot re-enable it.
- Explain new admins should open the sign-in page and request a code; adding does not send an email.
- Preserve email after validation/network errors; pending state prevents accidental repeated submissions; announce results through a live region.
- Keyboard and screen-reader labels work, and 320/390/768/1440px views have no horizontal overflow.
- Admin emails never appear in public HTML, metadata, logs, or cached responses. Existing /admin no-store protection covers the new route.
## Verification
AA-04 covers navigation, successful addition, duplicate, invalid input, failures, denied caller, reload persistence, responsive layout and OTP onboarding. Run typecheck/lint and build after integration.

