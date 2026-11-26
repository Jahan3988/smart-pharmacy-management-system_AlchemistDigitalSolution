# Environment and provider configuration

Copy `.env.example` to `.env.local` for local development. Do not commit `.env.local`, paste secrets into source files, or expose server-only values through a `NEXT_PUBLIC_` variable.

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public | Supabase project URL used by the browser and server clients. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Public | Supabase publishable/anon key. This key is designed for client use; RLS remains mandatory. |
| `SUPABASE_SERVICE_ROLE_KEY` | For invitations and invoice scanning | Server only | Admin API and private invoice storage access. Never expose this key to a browser. |
| `GEMINI_API_KEY` | For AI invoice scanning | Server only | Sends supplier invoice files to Google's Gemini API for extraction. |
| `GEMINI_MODEL` | No | Server only | Gemini model name; defaults to `gemini-2.5-flash`. |

Set the public Supabase variables for local development and each Vercel environment (Development, Preview, and Production). Add `SUPABASE_SERVICE_ROLE_KEY` only where user invitations or invoice scanning are enabled. Add `GEMINI_API_KEY` only where invoice scanning is enabled. Rotate any key that was ever committed or shared.

## Supabase Auth

- Disable public sign-ups. The local `supabase/config.toml` sets `auth.enable_signup = false`; mirror this in the hosted project's Auth settings.
- Require confirmed email addresses, a minimum 8-character password with lower/upper-case letters and digits, and secure password changes. The local config contains these settings; verify their hosted equivalents.
- Configure production SMTP before sending invitation or password recovery emails.
- Add the exact local, Preview, and Production `/auth/callback` URLs to the Supabase redirect allow list. Set the hosted Site URL to the production origin.
- Provision the initial account through a trusted operator; public registration is disabled. A signed-in user without an active pharmacy membership can create the first pharmacy at `/setup-pharmacy` and becomes its initial Admin. See [the migration and bootstrap guide](../supabase/README.md).

## Invoice privacy

Invoice scanning uploads documents to a private Supabase Storage bucket and sends the invoice content to Google Gemini for extraction. Before enabling the feature, review supplier-document contents, data residency, retention, and applicable privacy/contractual requirements. Keep `GEMINI_API_KEY` server-side and restrict invoice scanning to authorized Admins.

## Local Supabase

`supabase/config.toml` is for the local Supabase CLI environment. Hosted project Auth settings and secrets are managed separately in Supabase; deploying the Next.js app does not automatically apply them.
