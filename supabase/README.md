# Database migrations and bootstrap

The SQL files in `migrations/` have not been applied or integration-tested against a live Supabase project. Review every pending migration and test the full sequence against a disposable project before production. Never point a local reset or migration test at production data.

## Apply migrations

1. Back up the target database and verify the Supabase project reference.
2. Install/use the Supabase CLI version compatible with the project.
3. Authenticate and link the intended project:

   ```powershell
   npx supabase login
   npx supabase link --project-ref <PROJECT_REF>
   ```

4. Inspect the migration plan:

   ```powershell
   npx supabase db push --dry-run
   ```

5. Apply only after an authorized operator approves the plan:

   ```powershell
   npx supabase db push
   ```

Vercel builds do not run database migrations. Apply schema changes as a separately reviewed release step, and confirm the migration history after deployment. The local config intentionally has automatic seed loading disabled because this repository does not include a seed file.

## Initial Admin and tenant

Public Auth sign-up is disabled by design. Create or invite the initial operator account through a trusted Supabase Auth administrator, then sign in using the application. An authenticated user without an active pharmacy membership is directed to `/setup-pharmacy`; submitting the form calls `public.create_pharmacy`, which creates the pharmacy and its initial Admin membership atomically. The database function serializes setup on the user's profile and rejects creation when an active pharmacy membership already exists. Do not call it from an unauthenticated SQL console: it relies on the authenticated user's `auth.uid()`.

After the first pharmacy is created, Admins can invite users from `/user-management`; configure hosted SMTP and the Vercel server-only `SUPABASE_SERVICE_ROLE_KEY` first.

## Deactivated pharmacies

The `20261126125000_prevent_inactive_pharmacy_access.sql` migration excludes inactive pharmacies from the admin authorization predicate and removes tenant-admin permission to update `pharmacies.is_active`. Reactivation is intentionally unavailable through the tenant application and must be performed by an authorized trusted operator. Reverting this migration restores tenant-admin access to inactive pharmacy data and the ability to reactivate it.

## Validation boundary

The GitHub workflow runs static checks and application authorization unit tests. It does not start a Supabase/PostgreSQL instance, apply migrations, validate RLS policies against a database, or test transaction isolation/concurrency. Before production, run migration, RLS, FEFO, return, duplicate-idempotency, and concurrent-stock tests against an isolated Supabase project.
