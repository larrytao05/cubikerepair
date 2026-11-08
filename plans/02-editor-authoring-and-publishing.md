# Add authorized guide authoring and publishing

Phase 2 lets approved editors sign in, create and edit repair guides, preview their work, upload instructional images, and publish complete guides. The public catalog continues to show published content.

The baseline is commit `54bfe880e52b7c4db5af390d24bec0405b7f64dc`. The application already has public guide browsing, literal title search, pagination, a reusable data reader, three guide tables, publication-based read policies, and real database and browser tests. The browser-storage form in `demo/admin.html` is a visual reference.

## Product decisions

These are proposed defaults for this phase.

- Provision editor accounts through a maintainer-operated workflow. Editors sign in with an email code. Public visitors browse without signing in.
- Give all active editors permission to manage all guides. Maintain one editor permission level for the club.
- Save drafts privately, including partially written supplies and instructions. Require a title before the first save.
- For a published guide, use an explicit Publish changes action that replaces the complete saved content in one transaction. Keep the current public version visible while the editor works in the browser.
- Use Unpublish to withdraw a guide. After that operation, editors can save further changes privately and republish when ready.
- Assign the URL slug when a guide is first saved. Keep it stable through title changes, unpublishing, and republishing.
- Use explicit saves. Show unsaved and saving states, preserve form contents after failures, and reject stale updates from another editing session.
- Support uploaded raster images and the existing repository diagrams. Store uploads privately and expose them publicly when a published guide references them.

A separately saved revision of a currently published guide, public account registration, multiple editorial roles, guide deletion, revision history, store management, the map, and cloud deployment are later work. This phase adds the content workflow needed before those features.

## User journeys

### Sign in

A provisioned editor enters an email at `/login`, requests a code, and verifies it on the same page. Successful verification establishes the server-side session and opens `/admin/guides`. A valid account without active editor membership receives an access-required screen with sign-out and public-browsing links.

Configure the email template for a code, a ten-minute expiry, and a sixty-second resend cooldown. Use `shouldCreateUser: false` when requesting the code, and disable public sign-up in the provider configuration. Provider rate limits remain authoritative. Use the same generic request response for unknown accounts and accepted requests.

A maintainer creates or confirms an Auth user and enables that user's editor membership through trusted local tooling or the Supabase dashboard. Account provisioning is separate from the running app. Its privileged credential belongs only in the operator environment.

### Create a guide

An editor opens `/admin/guides/new`, enters the repair title and URL slug, and adds the description, introduction, supplies, steps, and final checks. Optional compatibility information, images, help, and references use the fields already supported by the public page.

Save draft creates the guide under a stable UUID and opens its edit page. Preview displays the current form values. Publish validates the complete guide, saves it, and makes it available at `/guides/[slug]`.

### Update a guide

The editor list shows drafts and published guides. A draft offers Save draft and Publish. A published guide offers Publish changes and Unpublish. Publishing changes applies the full edit atomically. Unpublish requires confirmation and withdraws the saved guide without changing its slug.

If another editor changes the record, the stale save fails with a conflict message. Preserve the unsaved form and offer to open the latest saved version. Never silently overwrite another editor's changes.

## Routes and interface

- `/login` contains email and code steps, resend feedback, and authentication errors.
- `/admin` redirects to `/admin/guides` after authorization.
- `/admin/guides` lists the title, status, and last update time of every guide. Provide title search, a status filter, and New guide. Paginate in groups of twenty using URL parameters.
- `/admin/guides/new` contains the authoring form.
- `/admin/guides/[id]/edit` loads a saved guide, its version, and ordered child rows.
- Preview is a form view that uses current unsaved values. Switching between Edit and Preview preserves those values.
- `/guide-media/[guideId]/[filename]` serves a permitted uploaded image.

Add a quiet Manage guides link to the shared navigation. Keep public navigation independent of session lookup. Editor pages have an authenticated toolbar and sign-out control. Protect each editor read and mutation separately, even when a layout already checks access. Editor responses and previews use private, non-shared caching and include noindex metadata.

Retain the approved compact red-and-white design. The authoring form groups overview, supplies, compatibility, instructions, final checks, and help in that order. Reordering uses keyboard-accessible Move up and Move down controls. A selected image shows its preview and alt-text field beside the related content.

## Data and permission changes

### Editor membership

Add `private.guide_editors` with `user_id` referencing `auth.users`, an `enabled` flag, and an added timestamp. Do not expose membership management through the public API or editor form. Add a narrowly scoped membership helper for policies and trusted database functions.

Resolve identity from a verified session and `auth.uid()`. Do not accept the acting user, permission level, or editor status from form data or user-editable Auth metadata. Check current membership for each protected operation. Revocation must deny subsequent protected reads and writes even if the user's access token is still valid.

Public read policies retain their published-only behavior. Active editors gain read access to drafts and their children. Ordinary authenticated users keep their current public-read permissions. Both anonymous and authenticated roles continue to lack direct INSERT, UPDATE, and DELETE privileges on guide tables. Authorized writes use the database functions below.

### Draft representation and versions

Add `guides.version` as a positive integer. Backfill existing records at version 1. Every successful guide save or publication transition increments it once. Adapt the existing update trigger so trusted parent-row maintenance also advances the version.

Allow blank summary and introduction values in drafts, and blank names or bodies in partially written child rows. Preserve non-null types, slug rules, field pairing, supply kinds, position uniqueness, and foreign keys. The public reader must still reject incomplete published content. Publication checks at the write boundary enforce all public-content requirements.

Drafts can contain zero supplies, steps, or final checks. Keep a nonblank title so the editor list can identify them. Blank optional text normalizes to null. Supplied URLs and image references must be valid even in a draft. A partially entered optional link may remain in the unsaved form, but saving identifies the missing paired field.

Existing published guides, URLs, diagrams, and seeded content remain valid after migration. New authoring request limits must not truncate existing records or make the public reader reject previously valid stored text solely because it exceeds a new form limit.

### Atomic writes

Provide two database operations.

- `save_guide` accepts a stable guide UUID, expected version, normalized complete document payload, and the requested result of draft or published.
- `unpublish_guide` accepts a guide UUID and expected version. It withdraws the saved record and increments its version.

Use a narrowly granted security-definer function when needed to retain denied direct table writes. Set an empty search path, fully qualify relations, revoke default PUBLIC and anonymous execution, and grant authenticated execution only. The function itself must verify active editor membership before reading private content or writing. A server action also checks access, but direct RPC calls must receive the same protection.

Within one transaction, lock the editor membership and guide record, compare the expected version, validate the document, write the parent, replace its supplies and steps, and return the committed guide ID, version, and status. Use a membership row lock that serializes saves against revocation. If revocation has completed, a subsequent save must fail. A failed validation or child insertion leaves the previous document and version intact.

Positions come from the submitted array order. Child replacement can assign fresh child IDs because current public anchors identify sections, not individual database rows. Reject duplicate client row keys and ignore caller attempts to assign authoritative child ownership or guide version.

A new form holds one guide UUID for its lifetime and sends expected version 0 for creation. Retrying the same create cannot make another guide. Existing-record saves require the loaded positive version. A committed request whose response was lost may produce a version conflict on retry. Display an uncertain-save or conflict state and offer to load the saved copy while preserving local edits. Do not report an unconfirmed save as successful.

Save draft is valid for a new or already-draft guide. It cannot silently withdraw a published guide. Publish and Publish changes validate the whole submitted document. Unpublish is a separate confirmed transition. Existing slugs are immutable on updates.

## Validation and rendering

Use one pure TypeScript content-validation module for the editor, preview preparation, and existing reader where their rules overlap. Keep database authorization, ownership, version, and publication checks authoritative for direct RPC callers as well. Test agreement between those boundaries rather than creating separate field rules in every component.

Publishing requires the existing public reader contract, including a title, summary, introduction, valid difficulty and slug, at least one named supply, one fully written step, and one nonblank final check. Every supplied link has an HTTPS URL and label. Every image has a permitted reference and descriptive alt text. Image captions require an image. Optional sections render only when they contain content.

Keep existing title and summary limits of eighty and 280 characters. Bound new editor requests to thirty supplies, thirty steps, twenty final checks, 10,000 characters per step body, and a 512 KiB serialized document. These are submission limits. Show field errors and retain values rather than dropping excess rows or trimming away content. The implementer should document any additional limits needed by the chosen framework request parser.

Extract the current guide display into a shared presentation component. Public pages load and validate published data before rendering it. Preview adapts the current draft form into display data and uses the same presentation. Put editor-only draft labels and validation messages outside that component. Preserve public metadata, request-scoped read memoization, image aspect ratios, escaped plain text, section anchors, checkbox behavior, and JavaScript-free public search.

## Image lifecycle

Enable Supabase Storage locally and create a private `guide-media` bucket. New uploaded objects use `<guide UUID>/<random UUID>.<extension>`. The server chooses the filename, uploads without overwrite, and returns a canonical application path under `/guide-media/`. Keep existing `/images/guides/` references valid.

Use a small authenticated upload Server Action with a framework-enforced request limit. Accept JPEG, PNG, and WebP inputs up to 2 MiB. Inspect and decode the bytes with a maintained image library, cap decoded images at twenty megapixels, and store a validated raster output. Set a request-body limit that accommodates the file and form overhead while staying below the anticipated hosting request limit. Reject malformed files, mismatched content types, and uploaded SVG or HTML.

Editors read private uploads through the application media route. Anonymous users use that route only while a published guide references the exact object. Deny direct Storage reads, uploads, overwrites, and deletes to client roles, including editor sessions. This prevents a direct Storage call from bypassing raster validation. Validate guide ownership in the object path and existence of every storage object referenced by a save. These checks also apply to direct RPC calls.

The media route checks current editor membership or the current published guide reference on every request, before fetching any bytes. It then downloads through a server-only Storage client. This explicit database check remains necessary even if the storage service returns cached bytes. It streams the correct image type with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. It returns the same missing response for absent and inaccessible objects. Infrastructure failure remains a service error. Do not put signed URLs or privileged credentials in stored guide data.

Add a server-only `SUPABASE_STORAGE_SECRET_KEY` for validated uploads and authorized image downloads. Keep its client private to the media module, with a fixed bucket and validated object paths. Guide database reads and writes continue to use the publishable key and the acting user's verified session. The media credential must never authorize guide mutations or be sent to a browser. This is an additional runtime requirement beyond phase 1.

Upload before saving references. If the save fails, the uploaded object remains unreferenced and private. Replacing an image creates a new object and changes references through the guide transaction. Detaching an image does not delete the underlying object in this phase. Object deletion belongs to trusted maintenance after checking references. This avoids a cross-service partial failure that could remove a published asset.

Unpublishing blocks new anonymous requests to the canonical application media path. Tests must verify that path and denied direct Storage access, not only the visibility of an image button in the UI. Existing repository diagrams keep their existing public asset behavior.

## Tickets

All tickets have priority P1 for this phase. Dependencies determine order. Keep each implementation focused, use a separate thermo-nuclear code-quality review, and resolve blocking findings before advancing. Commit approval remains a separate step.

### ED-01. Add editor membership and draft-compatible schema

Depends on no other phase-2 ticket.

**Deliverables**

- Add migrations for private editor membership, guide versions, partial draft content, and editor read policies.
- Preserve public policy behavior and denied direct writes. Add the narrowly scoped permission helper needed by later RPCs.
- Regenerate database types from the migrated local database.

**Acceptance criteria**

- Migrate a phase-1 database containing the existing seed without changing its URL or public content.
- A fresh local setup applies both phases in order.
- Anonymous and ordinary authenticated reads still hide drafts and their children. Active editors can read them.
- No client role can grant itself editor membership or write guide tables directly.
- Revoking membership removes protected read access for the next request with the same token.
- Partial drafts persist, published reader validation remains intact, and generated types reproduce exactly.

### ED-02. Add provisioned email-code login and server sessions

Depends on ED-01.

**Deliverables**

- Add the supported Supabase SSR session client, refresh integration, login, code verification, sign-out, and reusable editor guard.
- Configure the local mail inbox, email-code template, expiry, resend behavior, and disabled public sign-up.
- Document idempotent maintainer provisioning and revocation. Keep privileged provisioning credentials outside the app runtime.

**Acceptance criteria**

- A provisioned active editor signs in through a real locally delivered code and can sign out.
- Invalid, expired, and reused codes fail without creating a session. Resend feedback follows provider rate limits.
- Unknown emails receive generic request feedback and create no Auth account.
- A signed-in non-editor gets an access-required screen, rather than a redirect loop.
- Forged cookies do not pass identity verification. Current membership controls access after identity verification.
- Session refresh works through the installed Next.js and Supabase SSR contracts. Protected responses cannot enter a shared cache.
- A clean application build succeeds without live Auth credentials.

### ED-03. Implement transactional save and publication operations

Depends on ED-01 and ED-02.

**Deliverables**

- Implement the two RPCs, their grants, complete-document validation, row locks, expected-version checks, and structured outcomes.
- Add thin authenticated server actions that parse form input and call the canonical operations.
- Extract shared content validation from the current reader where useful.

**Acceptance criteria**

- Create, draft save, Publish, Publish changes, and Unpublish follow the defined transitions.
- Invalid direct RPC calls cannot publish incomplete content, change a slug, forge ownership, or bypass membership.
- A forced child-write failure rolls back the parent, all children, status, and version.
- Two saves using the same version produce one success and one conflict. The successful document stays intact.
- Retrying a create uses the same guide UUID and creates one record. Uncertain-response handling preserves local work and never claims an unconfirmed success.
- A concurrent publish and unpublish serialize through the guide row. Revocation and save obey the membership-lock contract.
- Successful operations increment the version exactly once and keep published readers on a complete old or new document.

### ED-04. Build the protected editor guide list

Depends on ED-02 and ED-03.

**Deliverables**

- Add `/admin`, `/admin/guides`, protected editor queries, the toolbar, and the shared Manage guides navigation link.
- Implement search, draft/published filtering, stable ordering, twenty-record paging, and new/edit links.

**Acceptance criteria**

- Editors can discover drafts and published guides without public catalog restrictions leaking into the editor reader.
- Search, filters, and page links survive reload and preserve each other.
- Anonymous requests go to login. Non-editors and revoked users cannot obtain draft content through pages or underlying data calls.
- Empty results, invalid paging, missing editor records, and database failures have distinct outcomes.
- The public catalog still works without authentication and retains its phase-1 behavior.

### ED-05. Build the complete authoring form

Depends on ED-03 and ED-04.

**Deliverables**

- Implement new and saved-guide forms for every supported content field.
- Add supplies, instructions, and final-check rows with accessible add, remove, and reorder controls.
- Add stable new-guide identity, field errors, unsaved/saving feedback, and draft saves.

**Acceptance criteria**

- Save a titled draft with unfinished sections, reload it, and recover the same partial text and ordering.
- Slug generation is editable before the first save. Slug collisions produce a field error, and saved slugs are read-only.
- Failed saves and expired sessions retain the form values. Double submission cannot create duplicate guides.
- The editor's Cancel control confirms discarding dirty content. Use the standard browser warning for reload or tab close when supported.
- All fields have labels. Row controls and errors are usable with a keyboard, and error submission focuses the first invalid field.
- Forms work at 320, 390, 768, and 1440 pixels without horizontal overflow.

### ED-06. Share the guide presentation and add current-form preview

Depends on ED-05.

**Deliverables**

- Extract the public guide presentation and reuse it for the editor preview.
- Adapt partial form data into preview display data without inventing saved content.
- Keep validation feedback and editor controls separate from the shared guide view.

**Acceptance criteria**

- Preview reflects unsaved text, ordering, selected images, and alt text. Returning to Edit preserves the form.
- Draft labels make the private preview's status clear. Preview causes no public mutation.
- Empty optional sections and dead section shortcuts are absent.
- The public seeded guide retains its approved layout, metadata, plain-text escaping, checkboxes, image ratios, and section anchors.
- One public detail HTTP request still uses one nested guide read shared by metadata and the page.
- Public search still works with JavaScript disabled.

### ED-07. Add private image uploads and controlled delivery

Depends on ED-02, ED-03, and ED-05.

**Deliverables**

- Enable local Storage, migrate the private bucket and policies, add the authenticated upload action, and add the media route.
- Extend validated image references in SQL, the reader, and editor to support canonical uploaded paths and existing repository diagrams.
- Add image selection, preview, alt text, replacement, and detach controls.

**Acceptance criteria**

- A valid image uploads and displays in the editor. Oversized, malformed, unsupported, and mismatched files fail with usable feedback.
- A database save cannot reference another guide's object or an object that does not exist.
- Client roles, including active editors, cannot bypass the application to read or modify Storage objects directly. The authorized application workflow still uploads and displays images.
- Publishing enables anonymous access to referenced images. Unpublish and reference replacement remove access to the old private reference on new requests.
- An unattached object remains private after a failed guide save. Detaching or replacing an image cannot break another committed reference.
- Revoked editor sessions lose protected upload and download access.
- Existing valve diagrams still render and image ratios remain correct. The server-only media credential is used after a fresh access check and is absent from browser responses, source bundles, and logs.

### ED-08. Complete publish, unpublish, and conflict UX

Depends on ED-05, ED-06, and ED-07.

**Deliverables**

- Add explicit Publish, Publish changes, and confirmed Unpublish controls.
- Show publication-blocking field errors, successful state transitions, version conflicts, and uncertain-save recovery.
- Refresh affected editor/public views through the installed Next.js mutation contract while preserving request-time public data reads.

**Acceptance criteria**

- An incomplete draft stays private and points to the exact fields required for publication.
- The current public guide stays visible while an editor changes local form values. Publish changes exposes the complete replacement after commit.
- Unpublish withdraws the guide and uploaded media on fresh anonymous requests. Republishing restores the same guide URL.
- Two browser sessions produce a clear conflict without overwriting the newer edit or clearing the stale form.
- Authorization loss between page load and submission blocks the mutation.
- A simulated lost save response can be reconciled by loading the saved guide, with no duplicate record or false success message.

### ED-09. Verify database, authorization, and media boundaries

Depends on ED-01 through ED-08.

**Deliverables**

- Extend real database integration tests for membership, partial drafts, direct RPC protection, publication checks, concurrency, and rollback.
- Test actual authenticated and anonymous clients against the local API and Storage service.
- Keep fixtures and temporary state scoped to each run, with cleanup that preserves unrelated data.

**Acceptance criteria**

- Exercise anonymous, ordinary authenticated, active editor, and revoked-editor requests.
- Assert specific permission and validation failures using otherwise-valid writes. A constraint failure cannot masquerade as authorization proof.
- Test two independent transactions for conflicting saves and publication races, including revocation acknowledgement.
- Force a write failure midway through child replacement and verify the exact prior complete document remains.
- Verify partial draft round trips, stable slugs, request limits, uploaded media isolation, and every publication requirement.
- Migrate a populated phase-1 database and start a separate fresh instance successfully. Type regeneration is repeatable, and seed reapplication still affects only its owned guide.
- Existing phase-1 reader and permission tests pass with ordinary authenticated users still unable to write directly.

### ED-10. Verify the complete editor workflow and document setup

Depends on ED-09.

**Deliverables**

- Add production-browser tests for real email-code login, editing, preview, images, publication, conflicts, revocation, and recovery.
- Update the README with local mail/Storage setup, safe maintainer provisioning, request limits, migration steps, and verification commands.
- Run the existing and new suites, and compare final public/editor screenshots with the approved visual direction.

**Acceptance criteria**

- Complete sign-in, partial draft save/reload, preview, image upload, Publish, public browse, Publish changes, Unpublish, republish, and sign-out.
- Test the actual normal entry points, including a failed save and retry, expired session, revoked editor, direct editor URLs, and two-session conflict.
- Assert that draft text and uploads remain unavailable from a separate anonymous browser throughout editing.
- Verify public JavaScript-free search, pagination, direct detail, one nested read, fresh content updates, missing/draft HTTP 404, and outage recovery.
- Check editor keyboard operation and all four viewport widths. Preserve the phase-1 documented framework limitation around JavaScript-free custom 404 rendering.
- Pass `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:db`, `npm run build`, and `npm run test:e2e`.
- A second developer can install from a clean checkout, start local services, provision a local editor, obtain a code from the local inbox, publish a guide, and run the checks.
- Guide database operations use the publishable key and verified user sessions. The additional Storage secret stays inside the server-only media module. Provisioning credentials, Storage secrets, and real user data remain outside committed files.

## Delivery sequence

1. Complete ED-01 through ED-03 to establish identity, permissions, and transactional writes.
2. Complete ED-04 and ED-05 to create and save real drafts.
3. Complete ED-06 and ED-07 to preview content and attach permitted images.
4. Complete ED-08 to expose the complete publication workflow.
5. Complete ED-09 and ED-10, then audit the phase against the original acceptance criteria.

For each ticket, the implementation agent reports changed files and actual verification. A separate reviewer applies the requested thermo-nuclear code-quality skill. The implementation agent fixes blocking findings and obtains re-review before progression. Keep required test evidence distinct from framework limitations and unresolved observations.

## Sources

- [Supabase email-code authentication](https://supabase.com/docs/guides/auth/auth-email-passwordless) documents code templates, verification, and disabling automatic account creation.
- [Supabase server-side clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client) documents verified identity and cookie-backed server sessions.
- [Supabase Auth users](https://supabase.com/docs/guides/auth/users) documents trusted account provisioning and privileged key handling.
- [Supabase database functions](https://supabase.com/docs/guides/database/functions) documents execution privileges and security-definer boundaries.
- [Supabase private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals) and [Storage access policies](https://supabase.com/docs/guides/storage/security/access-control) document storage permissions.
- [Supabase private-file caching behavior](https://supabase.com/kb/troubleshooting/storage-private-bucket-files-still-accessible-after-remove-access-or-logout) explains why the media gateway performs a fresh access check before downloading bytes.
- [Next.js mutations](https://nextjs.org/docs/app/getting-started/mutating-data) and [path revalidation](https://nextjs.org/docs/app/api-reference/functions/revalidatePath) document server mutation and refresh mechanisms.
