# Rezeki Passport

Income evidence passport for Malaysian gig and informal workers — *No payslip, still provable.*

## Stack

- Next.js 16 + TypeScript + Tailwind
- Supabase Auth, Postgres, and private Storage with owner-only RLS
- Gemini-powered, human-confirmed image extraction
- Zod contracts in [`src/contracts`](src/contracts)

## Quick start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and create an account.

```bash
npm test          # unit tests
npm run build     # production build
```

## App routes

1. `/login` — email/password authentication
2. `/dashboard` — monthly income, commitments, net, and coverage
3. `/income` — income proof records
4. `/commitments` — commitments and payment status

## Configuration

All runtime configuration is centralized in [`src/config/env.ts`](src/config/env.ts).

| Key | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Deployed app URL |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser/runtime key; RLS enforces ownership |
| `GEMINI_API_KEY` | Server-only Gemini image extraction key |
| `GEMINI_MODEL` | Gemini model; defaults to `gemini-3.1-flash-lite` |

## Supabase migration and demo seed

The app requires Supabase Auth, Postgres, and the private `evidence` Storage bucket. The migrations create the required tables, RLS policies, and bucket policies.

### Configure Supabase Auth

1. Create a Supabase project.
2. In **Authentication → Providers → Email**, enable the Email provider.
3. For the hackathon/demo flow, in **Authentication → Providers → Email**, disable **Confirm email** so a newly created account receives a session immediately. Keep confirmation enabled in a production environment with verified email delivery.
4. In **Authentication → URL Configuration**, set:

   - **Site URL:** `http://localhost:3000` locally, or the deployed `https://your-domain` URL in production.
   - **Redirect URLs:** add both `http://localhost:3000/**` and `https://your-domain/**`.

5. In **Project Settings → API**, copy the project URL and publishable/anon key into `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Add `GEMINI_API_KEY` only if image extraction is required.

### Apply database schema and seed data

1. Authenticate and link this repository once:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
```

2. Apply schema migrations:

```bash
npm run db:migrate
```

3. Apply migrations and load the idempotent Aiman/Nadia demo seed:

```bash
npm run db:migrate:seed
```

The CLI uses the linked project’s database credentials. `SUPABASE_SERVICE_ROLE_KEY` is neither required nor supported. The seeded deployment uses `supabase/seed.sql` through Supabase CLI’s `db push --include-seed` workflow.

## Deploy to Vercel

This is one Next.js application: Vercel deploys both the frontend and every backend Route Handler under `app/api/**` together. No separate API server is required.

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In the [Vercel dashboard](https://vercel.com/new), import the repository. Vercel detects Next.js automatically; keep the default build command (`npm run build`) and output settings.
3. Add these environment variables in **Project Settings → Environment Variables** for Production (and Preview if required):

```env
NEXT_PUBLIC_APP_URL=https://YOUR_APP.vercel.app
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
GEMINI_API_KEY=YOUR_GEMINI_KEY
GEMINI_MODEL=gemini-3.1-flash-lite
```

`GEMINI_API_KEY` is optional; without it, image extraction safely falls back to manual entry. Do not add a Supabase service-role key.

4. Deploy the project. After the first deployment, copy its production URL.
5. In **Supabase → Authentication → URL Configuration**, set **Site URL** to the Vercel URL and add `https://YOUR_APP.vercel.app/**` under **Redirect URLs**. Add the corresponding custom-domain URL if used.
6. Redeploy after changing `NEXT_PUBLIC_APP_URL`.

### Production checklist

- Run `npm run db:migrate:seed` against the linked Supabase project before the demo.
- Keep the `evidence` bucket private; the migration creates owner-only policies.
- Test signup, login, proof-image upload, Gemini prefill, and `/api/summary/monthly` on the deployed URL.
- Do not prefix `GEMINI_API_KEY` with `NEXT_PUBLIC_`; it must remain server-only.

### Test the deployed API

Use a dedicated, disposable account. The smoke test logs in, preserves its session cookies, and exercises the deployed Route Handlers:

```powershell
$env:API_BASE_URL = "https://YOUR_APP.vercel.app"
$env:API_TEST_EMAIL = "api-test@example.com"
$env:API_TEST_PASSWORD = "a-test-password-with-8-or-more-characters"
npm run test:api
```

The default run cleans up the income record and proof image it creates. To test the commitment write/payment/archive routes and the destructive account-data deletion endpoint too, use a disposable account and run `npm run test:api -- --allow-destructive`. Set `CRON_SECRET` to test the protected cleanup endpoint. Add `--test-signup` to also test signup; it creates a new email-alias account and may require Supabase email confirmation to be disabled in the test project. Voice briefing is reported as skipped when Gemini voice is not configured.
