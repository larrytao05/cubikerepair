# Deploy Ithaca Bike Repair

Vercel hosts the Next.js app. Supabase provides Postgres, Auth, and Storage. Brevo delivers the editor sign-in codes through Supabase Auth. This setup needs one hosted Supabase project.

| Service | Production |
| --- | --- |
| GitHub | [`larrytao05/cubikerepair`](https://github.com/larrytao05/cubikerepair), branch `main` |
| Vercel | [Ithaca Bike Repair project](https://vercel.com/larry-f377/ithaca-bike-repair), [live site](https://ithaca-bike-repair.vercel.app) |
| Supabase | [Ithaca Bike Repair project](https://supabase.com/dashboard/project/ovxeabkwlyvzxoijjzgp), ref `ovxeabkwlyvzxoijjzgp` |

## 1. Prepare and test the checkout

Install Node.js 24 and Docker. Run `npm ci` to install the pinned dependencies, including Supabase CLI 3.0.0. Follow the [local setup instructions](README.md#set-up-the-local-app) to start Supabase and populate the ignored `.env.local` with local credentials. The local email inbox is at <http://127.0.0.1:54324>.

Install the Playwright browser once. Run the checks against local Supabase before releasing.

```sh
npx playwright install chromium
npm run build
npm run typecheck
npm run lint
npm test
npm run test:db
npm run test:e2e
```

## 2. Set up the hosted database and storage

1. Create or select the Supabase project. The current deployment uses Postgres 17. Copy the project ref for the CLI and the project API URL for Vercel.
2. Check that `pg_jsonschema` version `0.3.3` is available. The guide-write migration checks the extension version and URI parsing behavior. If the version is unavailable, resolve the migration compatibility before proceeding.
3. Link the checkout and preview the pending migrations. Replace `your-project-ref` with the intended project's ref. Review the target and pending filenames before applying them. [Supabase CLI v3 remote targets](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3)

   ```sh
   npx supabase login
   npx supabase link --project-ref your-project-ref
   npx supabase migration list --remote
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase migration list --remote
   ```

4. Verify that [Storage](https://supabase.com/dashboard/project/ovxeabkwlyvzxoijjzgp/storage/buckets) shows private `guide-media` and `provider-media` buckets. The [migrations](supabase/migrations/) create them, add the guide and shop tables, set access policies, and backfill service tags from published guides.

If an earlier dashboard or API migration has a different timestamp, compare its applied SQL with the repository file before reconciling migration history. Run `npx supabase migration list --remote` again after reconciliation.

Use [the seed file](supabase/seed.sql) for local fixtures. Reapplying it replaces the seeded flat-tire guide's content. Use the editor for production content and refer to the [approved launch listing details](plans/04-rd-07-listing-review.md) for the two initial shops.

## 3. Configure editor sign-in email

1. In Brevo, configure a verified sender. In **SMTP & API**, copy the SMTP login and generate an SMTP key. [Brevo SMTP instructions](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)
2. In Supabase Auth, enable custom SMTP. Fill in the verified sender address and the following relay settings. Store the SMTP key in Supabase Auth. [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

   | SMTP field | Value |
   | --- | --- |
   | Sender name | `Ithaca Bike Repair` |
   | Sender email | The sender address verified in Brevo |
   | Host | `smtp-relay.brevo.com` |
   | Port | `587` |
   | Username | The SMTP login shown in Brevo |
   | Password | The Brevo SMTP key |

3. Set the Auth **Site URL** to the production app origin. Keep the Email provider enabled and turn off public signups.
4. Under the Email provider, set **Email OTP length** to `6` and **Email OTP expiration** to `600` seconds. The app expects exactly six digits.
5. Replace the Auth **Magic Link** email body with [the checked-in template](supabase/templates/magic-link.html). Use the subject `Your editor sign-in code`. The template renders `{{ .Token }}` for the sign-in form. [Supabase email OTP setup](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## 4. Grant access to the first admin

1. In Supabase **Authentication → Users**, create a confirmed Auth account for the approved editor. Copy the user's UUID. Use the SQL Editor to insert the first enabled membership. Replace the example UUID with the confirmed user's UUID.

   ```sql
   insert into private.guide_editors (user_id, enabled)
   values ('00000000-0000-0000-0000-000000000000', true)
   on conflict (user_id) do update set enabled = excluded.enabled;
   ```

2. After deployment, have the editor open `/login` and request a code. Verify that the code arrives through Brevo and the editor can open **Manage guides**.
3. Use **Manage guides → Manage admins → Add admin** for subsequent admins. The editor still signs in with an email code. [Admin access behavior](README.md#manage-admin-access)

## 5. Connect GitHub to Vercel and deploy

1. Import `larrytao05/cubikerepair` into the existing Vercel project, or create a project from the GitHub repository for a fresh setup. Use the **Next.js** framework preset, the repository root, Node.js `24.x`, and `main` as the production branch. [Vercel Git deployments](https://vercel.com/docs/git)
2. In **Settings → Environment Variables**, set the following values. Get the project URL and keys from the same Supabase project. Keep the two server keys sensitive and scoped to **Production**. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Vercel sensitive environment variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | Supabase project API URL, such as `https://your-project-ref.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (`sb_publishable_…`) |
   | `SUPABASE_STORAGE_SECRET_KEY` | Supabase secret key (`sb_secret_…`) for server-side media access |
   | `SUPABASE_AUTH_ADMIN_SECRET_KEY` | Supabase secret key (`sb_secret_…`) for server-side Auth account provisioning |

   Use [`.env.example`](.env.example) as the list of variable names. The current project scopes the URL and publishable key to **Production** and **Preview**. Store key values in Vercel. Keep database operator credentials and Brevo credentials in their respective setup tools.

3. Apply and verify pending Supabase migrations before deploying app code that depends on them. With approval, merge the tested change into `main`.
4. In Vercel **Deployments**, verify that the intended commit reaches **Ready** and serves the production domain. If the Git integration fails to start a deployment, check the commit in Vercel. Create a production deployment of the exact approved `main` commit if Vercel received no build.
5. Redeploy after changing Vercel environment variables, then verify the production domain again. [Vercel environment variables](https://vercel.com/docs/environment-variables)

## 6. Verify production

1. Open `/guides` and `/shops` in a signed-out session. On a fresh database, confirm the pages load, then publish reviewed content through the editor.
2. Open the [flat-tire guide](https://ithaca-bike-repair.vercel.app/guides/fix-a-flat-tire) and follow **Find someone to fix it**. Confirm that `/shops?service=fix-a-flat-tire` shows REI Ithaca and excludes the untagged Gorges Cycles. Clear the filter and check both directions links.
3. Open `/admin/guides`, `/admin/shops`, and `/admin/admins` while signed out. Confirm that each redirects to `/login`.
4. With an approved admin account, verify that a six-digit code arrives, sign in, and open both editor areas. Upload an image to a draft and check that its preview loads. The [local test suite](README.md#run-the-checks) covers publishing, hiding, and private image access.

## 7. Confirm the daily database request

[`vercel.json`](vercel.json) schedules a daily GET to `/shops` in the `14:00 UTC` hour. The production page reads repair services and providers from Supabase on each request. In the [Vercel Cron Jobs dashboard](https://vercel.com/larry-f377/ithaca-bike-repair/schedules/cron-jobs), confirm `/shops` is **Active** after the production deployment.

Real database requests count toward Supabase activity. A light daily schedule reduces the chance of a Free project pause. If Supabase pauses the project, resume it in the [Supabase dashboard](https://supabase.com/dashboard/project/ovxeabkwlyvzxoijjzgp) and recheck `/shops`. [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) · [Vercel Cron Jobs](https://vercel.com/docs/schedules/cron-jobs)

## Common deployment issues

| Symptom | Check |
| --- | --- |
| `/guides` or `/shops` fails | Verify the Supabase project is active, the API URL and publishable key belong to it, and migration history matches the repository. |
| The sign-in email never arrives | Check the Brevo SMTP login, SMTP key, verified sender, delivery logs, and Supabase Auth rate limits. |
| The email code has eight digits | Set the Supabase Email OTP length to six and request a fresh code. |
| The editor cannot upload an image | Check `SUPABASE_STORAGE_SECRET_KEY`, the private buckets, and the deployed environment. |
| Adding a new admin fails | Check `SUPABASE_AUTH_ADMIN_SECRET_KEY` in Production and redeploy after changes. |
| A production app release needs to be rolled back | Use Vercel to roll back to the previous working deployment. Keep additive migrations and content in place. [Vercel rollback](https://vercel.com/docs/deployments/instant-rollback) |
