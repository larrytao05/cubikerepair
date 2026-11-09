# AA-03 — Database authorization for admin management
Status: Implemented and locally verified; independent Luna review approved
Owner: Luna implementation agent AA-03
Dependencies: None; establishes AA-01/AA-02 RPC contracts.
## Scope and files
Create a new Supabase migration with CLI migration new, update src/lib/supabase/database.types.ts, and add focused DB tests if isolated from AA-04's test files. Do not apply to production.
## Schema
Extend private.guide_editors with nullable added_by UUID referencing auth.users(id) ON DELETE SET NULL. Existing rows retain added_at and nullable legacy attribution. New grants derive added_by from auth.uid(); callers cannot set it. Preserve original added_at/added_by on duplicate submissions. Do not add a second role model or expose the private table directly.
## Exact RPC contracts
public.enable_guide_editor(p_email text) returns text: added | already_enabled | not_found | disabled. Auth failures raise insufficient_privilege (42501); invalid email raises invalid_parameter_value (22023).
public.list_guide_editors(p_offset integer default 0) returns table(email text, added_at timestamptz). Return up to 21 enabled rows ordered by added_at DESC, user_id DESC; offset 0..1000000, reject invalid offsets. Caller shows first 20 and uses 21st for hasNext.
## Security and concurrency
Both functions require a non-null auth.uid() and currently enabled private.guide_editors membership. Use SECURITY DEFINER only for the narrow private-table/auth.users access, empty search_path, fully qualified names, and revoke EXECUTE from PUBLIC/anon; grant only authenticated. Direct membership writes remain denied to authenticated.
enable_guide_editor locks the caller membership FOR SHARE for the whole transaction, so concurrent revocation cannot commit before the grant without forcing the grant to observe disabled membership. Resolve target auth.users by normalized exact email (no arbitrary user IDs). Normalize/validate inside SQL too. Lock target membership where appropriate; use conflict-safe insert, then correctly report duplicate/disabled outcomes. Never silently enable a disabled row, including a concurrently disabled target.
Listing is admin-only, enabled memberships only, returns minimal columns and bounded rows. No Auth user listing endpoint for outsiders. Keep current guide/media RLS intact.
## Acceptance/tests
Prove anonymous/nonmember/disabled caller cannot list or grant; active caller can grant existing account; missing account returns not_found and writes nothing; duplicate retains provenance; disabled target remains disabled; normalized emails work; invalid email/offset rejected; SQL injection-like input remains data; client cannot forge added_by or directly insert membership; pagination bounded and stable; current memberships survive migration; concurrent duplicate/revocation behavior is safe.
Run local migration and DB tests using real Supabase. Coordinate migration timing with root to avoid shared DB mutation during other tests. Run security advisor when supported; document intentional guarded definer RPCs rather than claiming warnings absent.

