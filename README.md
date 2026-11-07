# Ithaca Bike Repair

A public repair guide catalog built with Next.js and local Supabase. `demo/` is the original design reference; its admin mockup is not part of the application. The flat-tire guide is draft project content pending repair-content review.

## Setup

Install Node.js 24 (use `nvm use` if available), npm, and Docker Desktop. Start Docker, then from the project root:

```sh
npm ci
npx supabase start
```

The pinned Supabase CLI downloads and starts the local services, applies migrations, and runs `supabase/seed.sql`. Copy `.env.example` to `.env.local` and set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the local API URL and publishable/anon key printed by `npx supabase status`. Do not commit local keys or use a service-role key in the application.

```sh
npm run dev
```

Open http://localhost:3000. The app redirects to the guide list. Docker and the database must be running to browse content; a build does not require database access or credentials.

To recreate the **local** database, `npx supabase db reset` reapplies migrations and the seed, deleting all local database data. Back up anything you need first. Do not run it against a shared or remote database. Stop services with `npx supabase stop`.

After applying a migration, regenerate types from the local database:

```sh
npx supabase gen types typescript --local --schema public > src/lib/supabase/database.types.ts
```

Re-run the command to a temporary file and compare it with the checked-in file to verify reproducibility.

## Content

The seed owns the stable `fix-a-flat-tire` guide and replaces its own supplies and steps transactionally when reapplied. Keep test fixtures separate from the seed. For local content changes, edit seed data and reset the local database, or update a guide using trusted local database access. The app reads published content on each fresh request; no rebuild is needed. Public anonymous and authenticated roles can read published guides and their children but cannot write. Drafts remain hidden. A published guide must include supplies, steps, and final checks; invalid content produces an error rather than an empty page.

## Verification

With the local stack running and `.env.local` configured as above:

```sh
npx playwright install chromium
npm run typecheck
npm run lint
npm run test
npm run test:db
npm run build
npm run test:e2e
```

Run these suites serially. They require Docker access and a loopback Supabase URL; they create and remove only their unique per-run fixture IDs. The browser suite starts the production build and a local proxy on ports 45422 and 45421. Its empty-catalog check temporarily changes the known seed's publication status and restores it in `finally`; it refuses to run if other published records exist. It does not reset the database. If a process is forcibly terminated during that check, verify the seed's status before continuing. `npm run test:e2e` expects a fresh `npm run build` after application changes.

Unknown and draft guide routes return HTTP 404. With JavaScript enabled they display the custom missing-guide screen. In the installed Next.js version, the matched dynamic route's server-rendered 404 response does not include that custom screen without JavaScript; ordinary search and form submission do work without JavaScript.
