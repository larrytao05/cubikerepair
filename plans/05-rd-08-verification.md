# Repair directory verification

The browser workflow runs a production Next.js build against local Supabase. An editor signs in with a code, saves a hidden provider and repair tags, then manages its photo and visibility. A separate visitor follows the guide link, filters the directory and checks the directions destination in the link. The browser test also unpublishes the guide through the editor and verifies that the selected repair still excludes unrelated providers.

## Evidence

- Node 24.14 passed the production build, typecheck, lint, 12 application tests, 16 database tests, and 26 browser tests.
- A disposable Supabase database applied all three directory migrations after the existing migrations and seed. The flat-tire guide gained a service tag, the provider photo bucket is private, and the empty directory showed its own message. The local security advisor reported no warnings.
- Browser fixtures cover durable saves, admin route protection, required alt text, private photo previews, replacement and removal, and public visibility changing after a provider is hidden. The directory checks include a keyboard retry after a database outage, a filter submission with JavaScript disabled, and cards at 320px and 1440px.
- Each ticket received an independent Terra 6.1 review using the Bugbot workflow. Follow-up checks covered visible alt-text errors, existing guide help navigation, image failures before hydration, database retry, and false positives in the unpublish test.
- The [listing review](04-rd-07-listing-review.md) records the two proposed launch listings and their checked Maps destinations.
- A rolled-back local rehearsal saved both proposed listings through the editor functions. An anonymous session saw neither draft, saw both after listing, and found only REI Ithaca under **Fix a flat tire**. The rollback left no listing rows behind.

## Hosted release

1. Confirm listing approval and recheck the current production guide catalog.
2. Apply the three additive migrations in filename order. Verify the migration history, backfilled tags, anonymous access rules and private bucket before exposing the new app code.
3. Publish the approved listings with their agreed tags. Deploy the tested build and confirm that its commit is serving the production alias.
4. Check `/shops`, the flat-tire guide handoff, both directions links, and the logged-out redirect for `/admin/shops`. An approved editor account is needed for a hosted sign-in and edit check.

The release and both launch listings were approved on 2026-11-21. Hosted checks follow deployment.
