# AA-02 — Create/find accounts and enable membership
Status: Implemented and locally verified; independent Luna review approved
Owner: Luna implementation agent AA-02
Dependencies: AA-03 RPC/type contract. Can develop module concurrently.
## User outcome
Adding an email works for a brand-new person as well as an existing Auth account, without invitations or passwords.
## Scope and files
Add src/lib/admins/service.ts (server-only) and focused helpers only if necessary. Export listAdmins(page) and addAdmin(email) consumed by AA-01. Configure a dedicated SUPABASE_AUTH_ADMIN_SECRET_KEY; never reuse the storage-only key. Do not touch production settings.
## Contract and algorithm
- listAdmins(page) requires current editor access and calls list_guide_editors(p_offset) through that user's client. Return {admins:{email,added_at}[],hasNext}; RPC returns 21 rows and UI displays 20.
- addAdmin accepts a string email, trims/lowercases, enforces a practical email format and max 254 chars. Use editorAccess({preserveInvalidSession:true}) before Auth admin work; anonymous/nonmember returns denied, dependency errors return unavailable.
- First call enable_guide_editor(p_email) with the verified user's client. added/already_enabled are success; disabled is a blocked result; not_found proceeds to account creation.
- Provision using a server-only Supabase Auth admin client with persistSession/autoRefreshToken/detectSessionInUrl false and no-store fetches. auth.admin.createUser({email,email_confirm:true}) creates a passwordless account without sending email. This provisioning flag does not prove ownership; OTP sign-in still requires possession of the email inbox.
- If createUser succeeds, or returns a documented duplicate/email-exists code, call enable_guide_editor(p_email) again with the caller session. Do not list all Auth users or accept a caller-supplied user ID. Do not treat arbitrary HTTP 422 errors as duplicates.
- The final RPC rechecks and locks caller membership and resolves account by email. If caller was revoked during provisioning, fail and grant nothing.
- Return {kind:added|already_enabled|disabled|invalid|denied|unavailable}. Never claim success from createUser alone or when final membership is unknown.
- Missing admin secret must fail only account provisioning; reading the list and approving already-existing accounts may work without it.
## Failure/retry criteria
Concurrent requests and retries converge to one Auth account/membership. A crash after Auth creation may leave an account with no editor access: retry finishes membership. Do not delete accounts as compensation, alter passwords, edit existing email/identity, or enable disabled membership.
Do not log provider response bodies, credentials, tokens, or entire account records. Map errors to stable product messages. Keep signup and six-digit sign-in unchanged.
## Verification
AA-04 covers new/existing/concurrent/retry accounts, narrow duplicate errors, missing configuration, revoked caller and provider outage. Validate privileged config never reaches client bundles. Run required checks after integration.

