# Build database-backed repair guides

This plan turns the approved Ithaca Bike Repair mockup into a Next.js application that reads published guides from Supabase. A visitor can browse repairs, open any published guide, and follow its parts list and instructions. A content update appears after a fresh request without a code change or rebuild.

The baseline is commit `11bd107b52002b384dd028cff6034210486c7d88`. At planning time, the repository contains six static files under `demo/`. It has no application, database schema, dependency manifest, or automated test setup.

## Phase boundary

Deliver the public guide list, title search, pagination, guide detail, and the database setup needed to run them. Seed the existing flat-tire guide. Retain the approved Cornell red and white palette, compact typography, practical diagrams, and Ithaca Bike Repair name.

Editor login, guide creation, publishing controls, store records, the map, image uploads, and deployment belong to later phases. The existing admin mockup saves in browser storage and remains a design reference. The live application's navigation exposes the implemented public pages. It gains an editor link when authenticated authoring is implemented.

For this phase, a developer maintains content through versioned seed data locally and trusted database access in a development project. This is an implementation assumption, since the content editor is the next phase. The flat-tire text remains draft project content pending the team's repair-content review.

## Architecture decisions

- Use Next.js App Router, React, TypeScript, and the existing CSS approach. Put the application at the repository root and retain `demo/` as reference material.
- Use Supabase Postgres and the official JavaScript client. Generate database types from migrations.
- Fetch guides in Server Components through a small server-only data module. Components receive typed guide data. Keep database queries out of UI components.
- Use a publishable Supabase key with anonymous read permissions and row-level security. This phase requires no privileged key in the application.
- Render guide content at request time. Use the installed Next.js version's supported request-time mechanism, such as `connection()`. Avoid persistent data and route caches in this phase.
- Keep checklist state in the browser for the current page visit. Database content supplies the checklist labels.
- Keep the existing diagrams as repository assets. Store guide-specific image paths and descriptions with guide content. Add managed uploads when the editor is built.
- Render instructions as plain text and paragraphs. Links and images use explicit fields. This avoids adding a rich-text format and editor before authoring requirements are known.

A guide page calls `getPublishedGuide(slug)`. The data module makes one query for the parent guide and its child rows, then returns an ordered guide. The browser receives the rendered page and the small amount of code needed for interactions.

## Public routes and behavior

- `/` redirects to `/guides`.
- `/guides` lists published guides in title order, with the guide ID as a stable tie-breaker. Each entry shows the title, short description, difficulty, and an Open guide link.
- `/guides?q=flat&page=1` filters titles by a case-insensitive literal substring. Trim the query and retain its first 100 characters. Treat SQL wildcard characters as literal text. Show 20 results per page. Search submissions reset to page 1.
- Invalid, nonpositive, or noninteger page values resolve to page 1. An out-of-range page shows a clear message and a link to the first page of the current search.
- `/guides/[slug]` shows a published guide. Unknown and draft slugs return the same 404 experience.
- A database failure shows an error with a retry control. It never appears as an empty catalog or a missing guide.
- Links, reloads, copied guide URLs, browser Back, and browser Forward work without a prior visit to the list.

Use `q` and `page` as the source of search state. The empty catalog and an unsuccessful search have different messages. Show the count of matching published guides and previous and next page controls when applicable.

## Content model

Use three tables. IDs are UUIDs. Every required text field rejects empty or whitespace-only content.

### `guides`

- `id`, primary key.
- `slug`, unique, lowercase words separated by single hyphens, 1 to 100 characters.
- `title`, 1 to 80 characters.
- `summary`, 1 to 280 characters, for the list entry.
- `introduction`, required text for the detail page.
- `difficulty`, one of `beginner`, `intermediate`, or `advanced`.
- `status`, either `draft` or `published`, defaulting to `draft`.
- `compatibility_title`, `compatibility_text`, and `compatibility_example`, optional text. These preserve the mockup's Match your tube section.
- `compatibility_image_path`, `compatibility_image_alt`, and `compatibility_image_caption`, optional text. A supplied image requires descriptive alt text.
- `pre_ride_checks`, a non-null text array, defaulting to an empty array. Reject blank entries.
- `help_text`, `help_url`, and `help_link_label`, optional. A help link requires both its URL and label.
- `source_url` and `source_label`, optional and supplied together.
- `created_at` and `updated_at`, database timestamps. Maintain `updated_at` with a database trigger.

Published seed content must have at least one supply, one step, and one final check. Drafts can be incomplete. Implement the publication completeness check when public writes are introduced in the editor phase. The reader reports a content error if a published guide violates this contract.

### `guide_supplies`

- `id`, primary key.
- `guide_id`, required foreign key to `guides`, with cascading deletion.
- `position`, a positive integer, unique within a guide.
- `kind`, either `part` or `tool`.
- `name`, required text.
- `quantity_note` and `compatibility_note`, optional text.

Store each part or tool as its own row. Render the current combined tools-and-parts checklist in position order. Parts remain distinguishable from tools for the later store search. A later migration can associate parts with a shared store-search taxonomy.

### `guide_steps`

- `id`, primary key.
- `guide_id`, required foreign key to `guides`, with cascading deletion.
- `position`, a positive integer, unique within a guide.
- `title` and `body`, required text.
- `image_path`, `image_alt`, and `image_caption`, optional. A supplied image requires alt text.
- `reference_url` and `reference_label`, optional and supplied together.

Positions define ordering and may have gaps. Display consecutive step numbers regardless of stored position values.

For this phase, image paths must point under `/images/guides/`. Reference and help URLs must use HTTPS. Reject invalid values at the data boundary. Plain text containing markup displays as text. Do not interpret HTML or execute SVG supplied through a database field.

## Public data permissions

Enable row-level security on all three tables and express permissions in migrations.

- Anonymous and ordinary authenticated requests can select published guide rows.
- Child rows are readable only when their parent is published. Direct queries to a child table obey the same rule.
- Those roles cannot insert, update, or delete any of these rows.
- The application explicitly filters published guides as well as relying on database policy.
- The application's client receives the publishable key's permissions. Moving a query onto the server does not grant it additional access.

The later editor phase adds authorization policies for approved users. It must preserve these public-read rules.

## Data-module contract

Create `src/lib/guides/queries.ts` with two exported operations.

- `listPublishedGuides({ query, page })` returns summary records, the matching count, and pagination information. It reads only summary columns and uses a bounded query.
- `getPublishedGuide(slug)` returns one complete guide with ordered supplies and steps, or `null` when the published guide is absent.

Both operations throw on database, configuration, or content errors. Pages translate `null` into a 404 and thrown errors into the error UI. Do not return an empty array after catching a failed query.

Use generated database types for rows and explicit types for list summaries and complete guides. Validate external field values, URL pairs, and published-content completeness when constructing a complete guide. Avoid introducing a generic repository framework.

## Tickets

All tickets have priority P1 within this phase. Dependencies determine their order. Paths are proposed implementation locations and can move together if a framework convention requires it.

### DB-01. Create the Next.js application and shared layout

Depends on no other ticket.

**Deliverables**

- Add a supported stable Next.js version, React, TypeScript, ESLint, npm scripts, and one committed lockfile. Record the Node version the project supports.
- Create the shared layout, header, footer, typography, color tokens, and `/` redirect.
- Adapt the approved CSS and shared wheel asset. Keep the app name and footer copy from the final mockup.
- Add `.gitignore` rules for local environment files, build output, and local database state.

**Acceptance criteria**

- `npm ci` works from a clean checkout with the documented Node version.
- `npm run dev` opens the app and `/` redirects to `/guides`.
- The shared layout works at 320, 390, 768, and 1440 pixels without horizontal scrolling.
- Keyboard focus and the skip link are visible and usable.
- `demo/` remains available as the existing reference. Its browser-storage admin script is absent from the live app.
- Provide `typecheck`, `lint`, and `build` scripts. Leave test commands to DB-08 when their suites exist.

### DB-02. Add the database schema and read policies

Depends on DB-01.

**Deliverables**

- Initialize local Supabase configuration and a timestamped migration for the three tables. Document the Supabase CLI and Docker prerequisites.
- Add foreign keys, status and kind constraints, position uniqueness, slug and text checks, timestamps, and query-supporting indexes.
- Add grants and row-level security policies for parent and child reads.
- Generate `src/lib/supabase/database.types.ts` from the migrated local database.

**Acceptance criteria**

- A fresh local database applies the migrations successfully.
- Duplicate slugs, orphaned children, duplicate positions, and invalid status values fail.
- Direct public queries return published parents and their children while hiding drafts and their children.
- Public inserts, updates, and deletes fail for both anonymous and ordinary authenticated roles.
- An index supports guide lookup by slug. Index child foreign keys for guide detail queries.
- Type generation is reproducible and produces no diff after the schema is unchanged.

### DB-03. Seed the flat-tire guide and its diagrams

Depends on DB-02.

**Deliverables**

- Add `supabase/seed.sql` with the existing Fix a flat tire content.
- Include the replacement tube as a part and the three tool entries, all five steps, all three final checks, compatibility text, the valve comparison, and the existing external references.
- Extract the inline valve comparison into a static SVG under `public/images/guides/` with an accurate database alt description.
- Use a stable guide ID and the slug `fix-a-flat-tire`.

**Acceptance criteria**

- A local database reset produces one published guide with four supplies and five steps.
- The seed preserves the information in `demo/flat-tire.html`, including the wheel-removal reference and local-help link.
- Seed insertion is transactional. Reapplying the seed updates its owned guide and children without duplicates or partial replacement.
- The seed affects only its own stable guide ID. Test fixtures live separately from normal seed content.
- Both diagrams load from local assets without an external image service.

### DB-04. Implement the server-only Supabase reader

Depends on DB-02 and DB-03.

**Deliverables**

- Add a server-only Supabase client using `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the runtime environment.
- Implement the two query operations and the complete-guide validation described above.
- Add request-time rendering at the page boundary, with no persistent guide cache.
- Create `.env.example` with names and placeholders. Include no actual credentials.

**Acceptance criteria**

- The list returns summaries, matching counts, and deterministic ordering for at most 20 results.
- Detail uses one nested database query for the guide, supplies, and steps. Sort children explicitly by position.
- Unknown and draft slugs both return `null`.
- Database outages and invalid published content throw useful server-side errors while excluding credentials from logs.
- A build succeeds without a running database or real Supabase credentials. Missing configuration produces a runtime error with setup guidance in server logs.
- Updating content in the database changes the result on a fresh request without rebuilding.

### DB-05. Build the guide list and title search

Depends on DB-01 and DB-04.

**Deliverables**

- Implement `src/app/guides/page.tsx` using database summaries.
- Adapt the approved repair picker into a list that supports multiple guides.
- Add a labeled search form, result count, clear-search link, and previous and next navigation.
- Add the empty catalog, no-match, and out-of-range page experiences.

**Acceptance criteria**

- The flat-tire seed appears and links to `/guides/fix-a-flat-tire`.
- Adding a second published fixture produces a second entry without changing the component.
- Draft fixtures never appear or contribute to result counts.
- Literal title search handles case, spaces, apostrophes, `%`, and `_` correctly.
- A query with more than 20 matching fixtures has working pagination. Page links preserve the search.
- Reloading a search URL restores its state. The page works with ordinary form submission when JavaScript is unavailable.

### DB-06. Build the guide detail page

Depends on DB-01 and DB-04.

**Deliverables**

- Implement `src/app/guides/[slug]/page.tsx` and guide-specific page metadata.
- Render the introduction, supply checklist, compatibility content, ordered steps, optional media and references, final checks, and local help from database fields.
- Add section shortcuts and a return link to `/guides`.

**Acceptance criteria**

- The seed retains the approved information order and campus utility styling.
- A different published fixture with a different number of supplies and steps renders through the same template.
- Checkboxes work independently. They reset on a fresh page load and never write to the database.
- Missing optional compatibility content, images, references, or help content creates no empty headings, broken images, or dead shortcuts.
- Step images retain their aspect ratios and have descriptive alternative text.
- Invalid slugs and drafts show the same 404. Plain-text markup renders without becoming HTML.
- Direct navigation, refresh, keyboard navigation, and mobile layouts work.

### DB-07. Add loading, error, and missing-guide states

Depends on DB-05 and DB-06.

**Deliverables**

- Add loading UI for the guide list, a guide-not-found page, and an error boundary with a retry action.
- Keep content areas stable while loading and provide readable status messages.
- Record technical failures on the server without exposing database details to visitors.

**Acceptance criteria**

- A slow database shows the list loading state through normal navigation. Fetch a detail record before streaming its body, so its existence can determine the HTTP status.
- A failed database query shows an error and retry action, never a zero-result message.
- An absent published guide returns a 404 experience and HTTP status. Keep the detail route outside a loading boundary that would commit a successful status before the lookup finishes.
- Retrying after recovery displays the expected database content.
- Error and loading messages remain usable with a keyboard and a screen reader.

### DB-08. Verify public reads and complete the phase

Depends on DB-02 through DB-07.

**Deliverables**

- Add a focused test setup for query behavior, database policies, and public browser flows.
- Use a real local Supabase database for the policy and integration checks. Keep fixtures isolated and remove only fixture-owned records during cleanup.
- Document local setup, database reset, type generation, content updates, and verification in `README.md`.
- Add working `test`, `test:db`, and `test:e2e` scripts alongside the checks from DB-01.

**Acceptance criteria**

- Database tests prove draft isolation on parent and child queries, denied public writes, and the schema constraints from DB-02.
- Integration checks prove ordering, title search, matching counts, pagination, and the distinction between absent content and a failed query.
- Browser checks cover browse to detail, direct detail access, search URLs, section shortcuts, checkboxes, missing guides, and database error recovery.
- A test updates a guide record, requests the page again, and observes the change without rebuilding.
- Check layouts at 320, 390, 768, and 1440 pixels. Review screenshots against the approved mockup.
- Run `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:db`, `npm run test:e2e`, and `npm run build` successfully before completion.
- A second developer can follow the README from a clean checkout, start the local database, apply migrations and seed content, and open the flat-tire guide.

## Implementation sequence

1. Complete DB-01 through DB-03 to establish the app, schema, and real content.
2. Complete DB-04 and verify public permissions through the actual database client.
3. Implement DB-05 and DB-06 against that reader.
4. Complete DB-07 and DB-08, then review the working application against the mockup.

Each ticket can become a focused pull request. DB-05 and DB-06 can proceed independently once DB-04's contract is verified. Obtain approval before creating commits, following the project's standing instruction.

## Completion demonstration

Run the app against the local seeded database. Open the guide list, search for flat, and follow the guide link. Confirm that tools, parts, instructions, diagrams, and checks come from the stored record. Add another published fixture and confirm that the list includes it. Change the original introduction and confirm that a fresh request shows the edit. Switch the fixture to draft and confirm that its URL and child rows are inaccessible through the public client. Restore the seed and run all required checks.

The later editor can use this schema's draft status and ordered children. Its writes should create or update a complete guide transactionally and check publication completeness. The later map connects the part records and repair categories to verified store offerings.

## Sources

- [Next.js Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) documents server-side data fetching and browser interactions.
- [Next.js dynamic route segments](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes) documents routes such as `/guides/[slug]`.
- [Next.js connection](https://nextjs.org/docs/app/api-reference/functions/connection) documents request-time rendering.
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) documents database read and write policies.
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys) describes publishable keys and their permissions.
- [Supabase database seeding](https://supabase.com/docs/guides/local-development/seeding-your-database) documents migration and seed ordering.
- [Supabase generated TypeScript types](https://supabase.com/docs/guides/api/rest/generating-types) documents schema-based client types.
