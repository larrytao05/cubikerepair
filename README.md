# Ithaca Bike Repair

A public bicycle repair guide catalog with a private editor, built with Next.js and local Supabase. Read the [Phase 2 editor plan](plans/02-editor-authoring-and-publishing.md) for the full authorization, publishing, and media requirements. `demo/` contains the original design reference. `demo/admin.html` is a static mockup; the editor runs under `src/app/admin/`. The flat-tire guide is draft project content pending repair-content review.

## Set up the local app

Install Node.js 24, npm, and Docker Desktop. The repository pins Supabase CLI 3.0.0. Start Docker, then run these commands from the project root:

```sh
nvm use
npm ci
npx supabase start >/dev/null
```

The local stack applies the checked-in migrations and `supabase/seed.sql`. The local email inbox runs at <http://127.0.0.1:54324>. It receives six-digit sign-in codes. Codes expire after ten minutes, and resend requests have a 60-second cooldown. Public sign-up is disabled. The CLI warns that `auth.email.enable_signup` is deprecated and recommends `auth.email.enabled`. Do not change the checked-in setting during setup; verify the supported replacement against the local OTP flow first.

If `.env.local` does not exist, create it from the template before running the filtered setup script:

```sh
cp .env.example .env.local
```

The Supabase CLI prints local credentials when it starts, so the command above suppresses its status output. Store only the app's required local values in the ignored `.env.local` file. The script below captures CLI status in memory and writes the loopback API URL, publishable key, and local secret under separate Storage and Auth Admin environment variable names. It does not print keys or write database operator credentials.

```sh
node --input-type=module <<'NODE'
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";

const status = JSON.parse(
  execFileSync("npx", ["supabase", "status", "--output", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const host = new URL(status.API_URL).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
  throw new Error("Expected the local Supabase API.");
}
if (!status.PUBLISHABLE_KEY || !status.SECRET_KEY) {
  throw new Error("Local publishable key or Storage secret is missing.");
}

const path = ".env.local";
const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
const values = {
  SUPABASE_URL: status.API_URL,
  SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_STORAGE_SECRET_KEY: status.SECRET_KEY,
  SUPABASE_AUTH_ADMIN_SECRET_KEY: status.SECRET_KEY,
};
for (const [key, value] of Object.entries(values)) {
  const index = lines.findIndex((line) => line.startsWith(`${key}=`));
  const entry = `${key}=${value}`;
  if (index < 0) lines.push(entry);
  else lines[index] = entry;
}
writeFileSync(path, `${lines.join("\n")}\n`, { mode: 0o600 });
chmodSync(path, 0o600);
NODE
```

The app uses `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` with the signed-in user's verified session for guide reads and writes. Protected pages and actions verify claims with `getClaims` and check current editor membership. Protected responses use private, no-store caching. Failed refreshes during a save keep the submitted form values.

`SUPABASE_STORAGE_SECRET_KEY` is server-only and belongs only in `src/lib/media/storage.ts`. Never send it to the browser or use it for guide database writes. Keep `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` out of `.env.local` and out of the app process. The media route checks current access before each download and returns `Cache-Control: private, no-store` with `X-Content-Type-Options: nosniff`. Auth network and server failures return a service error; invalid or expired credentials remain inaccessible. Uploaded images use direct canonical routes; the Next image optimizer does not serve them.

### Manage admin access

An admin is an enabled guide editor. All enabled admins have equal access to edit guides and can add other admins. From **Manage guides**, open **Manage admins**, enter the person's email, and choose **Add admin**. The person then opens the sign-in page and requests a six-digit code for that email. Public signup remains disabled. Granting access sends no invitation email and assigns no password; the normal code verifies that the person can access the inbox.

Admin account provisioning uses the server-only `SUPABASE_AUTH_ADMIN_SECRET_KEY`. Keep it separate from `SUPABASE_STORAGE_SECRET_KEY`, which remains storage-only, and never use a `NEXT_PUBLIC_` name for either secret. Set the Auth Admin secret only in the intended server environment; `.env.example` contains placeholders, not working credentials. In local development, use the local Supabase `SECRET_KEY` only as the value for `SUPABASE_AUTH_ADMIN_SECRET_KEY` in the ignored `.env.local` file. Do not copy a hosted key into local configuration. The account provisioning client is unavailable if `SUPABASE_URL` or this secret is missing. In that case, adding a new account fails safely, while listing admins and granting membership to an already-existing Auth account can still work.

The list and membership grant RPCs run through the signed-in caller's session and check that caller's enabled membership. A new-account add first tries the grant RPC, provisions a confirmed Auth account only if the email does not exist, then retries the grant RPC. Duplicate requests are safe: an enabled account reports already enabled. A disabled membership reports that it is disabled; there is no re-enable control in the admin UI, so a maintainer must handle it separately. If provisioning succeeds but the final membership grant fails, retry **Add admin** after resolving the cause: the next request finds the existing Auth account and retries the grant. The database records `added_at` and `added_by` for membership audit; deleting the granting Auth account clears `added_by` to null.

For local checks, use only local Supabase credentials in `.env.local` and local email inbox accounts. Keep the test fixtures isolated: the automated suites use run-owned users and remove only their own users, guides, messages, and media objects. Review any test artifacts or cleanup failures before reusing the local database. Do not point these setup or test workflows at a shared or hosted project.

### Admin feature release and rollback

Before production work, require all project checks, the browser story, and resolution of the requested independent reviews. Apply the reviewed additive membership authorization migration (`20261109173827_admin_membership_authorization.sql`) before deploying application code. Configure `SUPABASE_AUTH_ADMIN_SECRET_KEY` in the specifically approved environment only after explicit approval identifies its source and destination; do not silently widen preview access. Deploy the approved commit, confirm the runtime configuration and protected admin routing, then run a manual OTP smoke test using an email whose owner has authorized its use. Production status must remain pending until these steps are performed and verified.

To roll back, roll back the application deployment. The additive migration can remain in place. Admin memberships are durable access grants; do not remove them broadly as part of application rollback. Investigate any partial account provisioning using the retry guidance above. Local checks do not establish deployed or live behavior.

Start the app and open <http://localhost:3000>:

```sh
npm run dev
```

Docker, the database, and Storage must be running to browse or edit guides. `npm run build` does not need live Auth credentials.

### Apply migrations without resetting data

Run `npx supabase start` on a fresh local database. To upgrade a populated Phase 1 local database, restart the local services so the updated Auth and Storage configuration is applied, then run the migrations:

```sh
npx supabase stop
npx supabase start >/dev/null
npx supabase migration up
```

An ordinary `stop` retains the local database volume. `migration up` targets the local database by default; do not add `--remote`. Do not run `npx supabase db reset`, or use `stop --no-backup`, to upgrade an existing database. Reset replays migrations and seed data, while `--no-backup` removes the local data volume.

Stop local services with `npx supabase stop`. This keeps the local database unless you explicitly remove it. Do not use the local setup commands against a shared or hosted project. Map any later deployment as a separate change with its own migration and credential review.

The migrations require `pg_jsonschema` 0.3.3 in the `extensions` schema. They check both the version and URI parser behavior. Version 0.3.4 changes URI parsing and fails the migration's compatibility guard. Revalidate the parser before changing the extension version.

After a migration change, regenerate database types and compare them with the checked-in file:

```sh
npx supabase gen types typescript --local --schema public > /tmp/cubikerepair-database.types.ts
cmp /tmp/cubikerepair-database.types.ts src/lib/supabase/database.types.ts
```

### Provision a local editor

Editor provisioning needs `psql`, the local service-role key, and the local database URL. The command below reads the local CLI status in memory, then passes operator credentials only to `scripts/editor.mjs`. It does not export those credentials into your shell or application environment. The script exits with a static error if the local status is missing a required field.

Change `operation` to `"revoke"` to disable editor access. Change the example email to the local account you want to manage.

```sh
node --input-type=module <<'NODE'
import { execFileSync, spawnSync } from "node:child_process";

const status = JSON.parse(
  execFileSync("npx", ["supabase", "status", "--output", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const host = new URL(status.API_URL).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
  throw new Error("Expected the local Supabase API.");
}
if (!status.SERVICE_ROLE_KEY || !status.DB_URL) {
  throw new Error("Local operator credentials are missing.");
}
const operation = "enable";
const email = "editor@example.com";
const result = spawnSync(
  process.execPath,
  ["scripts/editor.mjs", operation, email],
  {
    stdio: "inherit",
    env: {
      PATH: process.env.PATH ?? "",
      SUPABASE_URL: status.API_URL,
      SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
      SUPABASE_DB_URL: status.DB_URL,
    },
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
NODE
```

`enable` creates a confirmed Auth account only when none exists, then enables membership. `revoke` disables membership without deleting the Auth account. Both operations are repeatable. Existing sessions lose editor access on their next protected request. Keep `psql` available on `PATH`; provisioning uses it to update membership. Do not run provisioning against a remote or shared project.

Sign in through the normal editor page. Retrieve the code from the local inbox. The app does not read or log the inbox itself. The editor keeps form values when a save fails or a session expires, and it reports conflicts without claiming an unconfirmed save.

## Edit and publish guides

The editor saves partial drafts, previews the current form through the public presentation, and offers explicit Publish, Publish changes, and confirmed Unpublish actions. Saving a draft does not publish it or withdraw an existing public version. Only published guides appear in the public catalog. Unpublishing or replacing an uploaded image reference blocks later anonymous requests to the old media path.

Uploads accept JPEG, PNG, and WebP files up to 2 MiB and 20 megapixels. The file picker rejects inputs over 2 MiB before upload. The server repeats the byte check, decodes and validates each image, then stores a raster result. The output limit is 8 MiB. The private `guide-media` bucket denies direct reads, uploads, overwrites, and deletes from client roles, including active editors. The media route checks current editor membership or the current published guide reference before it returns bytes.

Limits are 30 supplies, 30 steps, 20 final checks, 10,000 characters per step body, and 512 KiB per serialized guide. Next Server Actions accept up to 3 MiB for image data and form fields. Validation errors keep the user's text and rows; the editor does not silently trim or drop them.

The seed owns the stable `fix-a-flat-tire` guide. Reapplying the seed replaces only that guide's own data. Keep tests in unique fixtures. Public pages read current published content per request, so content changes do not need a rebuild. Anonymous and ordinary authenticated users can read published guides and their children, but cannot write guide tables directly.

Preserve the credit at the top of `src/app/globals.css`: "Design polish guided by unslop, Damir Sokolovsky (@heydamir), CC BY 4.0." The public catalog and editor follow a compact Cornell red-and-white utility layout. Keep the original demo files as design references; `demo/admin.html` remains a static mockup.

## Run the checks

Start local Supabase and create `.env.local` as described above. Install Chromium once for Playwright:

```sh
npx playwright install chromium
```

Run these checks serially from the project root:

```sh
npm run typecheck
npm run lint
npm run test
npm run test:db
npm run build
npm run test:e2e
```

The test suites require local Docker and Supabase services. `npm run test` includes reader tests that use the local database. `npm run test:db` runs the database, authorization, RPC, and media boundary checks. `npm run test:e2e` provisions a disposable local operator fixture, then runs the public Playwright suite, the real email-code editor workflows, and the upload-action boundary test. The browser runner starts a production app and local proxy on ports 45422 and 45421. Tests run with one worker and remove only run-owned users, guides, messages, and media objects. The empty-catalog test restores the seed guide's publication state in `finally`; if a process is forcibly stopped during that check, verify the seed before continuing. Rebuild after application changes before running `npm run test:e2e`.

The browser suite checks public search without JavaScript, pagination, details, current content, missing and draft 404s, media access after replacement and unpublish, optimizer denial, outage recovery, and a shared nested read. The real-auth workflow signs in with a code captured by the local inbox, saves and reloads a partial draft, previews, uploads an image, publishes, browses publicly, changes and unpublishes the guide, republishes at the same URL, signs out, and exercises failed saves, expired and revoked sessions, direct editor URLs, two-session conflicts, and private-media recovery after an Auth outage. It also checks keyboard use and 320, 390, 768, and 1440 pixel layouts.

Unknown and draft guide routes return HTTP 404. With JavaScript enabled, they display the custom missing-guide screen. In the installed Next.js version, the matched dynamic route's server-rendered 404 does not include that screen without JavaScript. Public search and form submission work without JavaScript.
