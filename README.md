# Bill Box — Personal Household Asset & Payment Manager

> **Every bill remembered. Every warranty protected. Every payment on time.**

Bill Box is a responsive, production-structured household asset, receipt vault, warranty tracker, EMI manager, and credit card due-date platform built with **React 19, TypeScript, Vite, Tailwind CSS, Supabase (Auth, PostgreSQL, Storage, RLS, Edge Functions), and Vercel**.

Regional defaults for every new user:
- **Currency**: `INR (₹)` with Indian numbering (`en-IN`: `₹1,25,000`, `₹12,50,000.50`)
- **Timezone**: `Asia/Kolkata` (IST)
- **Date Format**: `DD MMM YYYY` (e.g., `22 Dec 2026`)
- **Data Rule**: Zero demo, sample, or pre-populated user records.

---

## 1. Local VS Code Setup

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local` with your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
# Legacy alias also supported:
# VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_MAX_RECEIPT_MB=25
VITE_WEB_PUSH_VAPID_PUBLIC_KEY=
```

Run the development server (port 3000):

```bash
npm run dev
```

### Verification & Test Scripts
- `npm run lint` — strict TypeScript check (`tsc --noEmit`)
- `npm run build` — production Vite build to `dist/`
- `npm run test:unit` — unit & regression tests (dates, INR formatting, warranties, EMIs, cards, reminder ID parity, email & Web Push providers)
- `npm run test:security` — static security & architecture checks (zero Firebase, zero client secrets, RLS migrations, card last-4 rule, Edge Functions)
- `npm run test:integration` — live Supabase HTTP verification; pass `QA_USER_A_JWT`, `QA_USER_B_JWT`, optional `QA_CRON_SECRET`, and (for disposable user only) `QA_DELETE_ACCOUNT_JWT` + `QA_ALLOW_DESTRUCTIVE_DELETE=1` to run the full authenticated suite
- `npm run test:e2e` — Playwright browser suite across 9 desktop, tablet, and mobile viewports (including `320×640`). First run locally: `npm i -D @playwright/test && npx playwright install chromium`.

---

## 2. Supabase Database, RLS & Storage Setup

All SQL migrations are **idempotent** and safe for both brand-new projects and pre-existing Bill Box databases (they never drop tables or delete user data).

Run the following SQL files in order inside **Supabase Dashboard → SQL Editor** (or via `supabase db push`):

1. `supabase/migrations/20261222000100_billbox_base_schema.sql`
   - Creates `profiles`, `notification_preferences`, `products`, `receipts`, `warranties` (unique `product_id`), `emis`, `emi_payments` (unique `emi_id, instalment_number`), `credit_cards` (last 4 digits only), `card_payments` (unique `card_id, cycle_key`), `payment_history`, `notification_states`, `notifications`, `push_subscriptions`.
   - Sets `INR`, `en-IN`, `Asia/Kolkata`, and `DD MMM YYYY` defaults via `handle_new_user()` trigger.
2. `supabase/migrations/20261222000200_billbox_safe_alter_existing.sql`
   - Safely adds newer columns (`model`, `warranty_start_date`, `card_network`, `statement_day`, `locale`, `date_format`, `notification_preferences` reminder columns, delivery retry columns) to pre-existing databases and reloads PostgREST schema cache.
3. `supabase/migrations/20261222000300_billbox_rls_and_storage.sql`
   - Enables Row Level Security on all 13 tables, revokes `anon` grants, enforces `auth.uid()` owner-scoped policies, and provisions private `receipts` (25 MB, JPG/PNG/PDF) and `avatars` (5 MB, JPG/PNG/WebP) storage buckets scoped strictly to `{auth.uid()}/...`.
4. `supabase/migrations/20261223000100_billbox_reconcile_policies_and_push.sql`
   - Safely inspects any pre-existing `public.profiles.billbox_owner_access` policy: preserves it if already strictly owner-scoped to `authenticated` (`auth.uid() = id`), or replaces it cleanly without touching user data if overly broad.
   - Logs warnings for any other permissive policy exposing `anon`/`public` or unconditional access.
   - Guarantees `public.push_subscriptions` (with HTTPS endpoint check, index, trigger, RLS, grants), private `receipts`/`avatars` buckets, and PostgREST schema reload.

### Verify Live Security (Read-Only SQL Checks)
Run these read-only queries in **Supabase SQL Editor**:
- `supabase/tests/01_verify_schema.sql` — tables, columns, uniqueness constraints, foreign keys, indexes, and triggers
- `supabase/tests/02_verify_rls.sql` — RLS status, exact `profiles` policies (including `billbox_owner_access`), broad-policy scan, `anon` revokes, and `authenticated` grants
- `supabase/tests/03_verify_storage.sql` — private `receipts`/`avatars` bucket config, 8 owner-scoped policies, and broad-policy scan

---

## 3. Supabase Auth Configuration

In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3000` (update to your Vercel URL in production)
- **Redirect URLs**:
  - `http://localhost:3000/**`
  - `https://YOUR_PROJECT.vercel.app/**`

Optional Google OAuth:
- Enable Google provider under **Authentication → Providers → Google** with your Google Cloud OAuth Client ID and Secret.

---

## 4. Supabase Edge Functions (Server-Side Only)

Two Deno Edge Functions are included under `supabase/functions/`:
1. **`dispatch-reminders`** — Timezone-aware daily reminder evaluation, deduplication, XSS-safe HTML email delivery via **Resend** or **HTTPS SMTP relay**, **server-side Web Push delivery** via `npm:web-push` (VAPID + RFC 8291 encryption, retry on transient 429/5xx, automatic cleanup of expired 404/410 subscriptions), and combined `delivery_status` logging (`sent`, `partial`, `failed`, `skipped`).
2. **`delete-account`** — Authenticated endpoint (`verify_jwt = true`) requiring explicit `DELETE` confirmation; recursively removes the caller's private Storage objects under `{uid}/`, cascades database rows, and deletes the Auth user. Respects `APP_URL` for CORS.

### Generate VAPID Keys (for Web Push)
```bash
npx web-push generate-vapid-keys
```
Put the **public** key in `VITE_WEB_PUSH_VAPID_PUBLIC_KEY` (`.env.local` and Vercel) and keep the **private** key strictly in Supabase Edge Function secrets.

### Configure Secrets & Deploy
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF

supabase secrets set \
  CRON_SECRET="replace-with-strong-random-secret" \
  APP_URL="https://YOUR_PROJECT.vercel.app" \
  EMAIL_PROVIDER="resend" \
  EMAIL_FROM="Bill Box <reminders@your-verified-domain.com>" \
  RESEND_API_KEY="re_..." \
  WEB_PUSH_VAPID_PUBLIC_KEY="B..." \
  WEB_PUSH_VAPID_PRIVATE_KEY="..." \
  WEB_PUSH_SUBJECT="mailto:reminders@your-verified-domain.com"

supabase functions deploy dispatch-reminders --no-verify-jwt
supabase functions deploy delete-account
```

> **SMTP Relay Option**: Set `EMAIL_PROVIDER="smtp_relay"`, `SMTP_RELAY_URL="https://..."`, and `SMTP_RELAY_TOKEN="..."` if using your own authenticated SMTP HTTP gateway.

### Schedule Daily Reminders (`pg_cron` + `pg_net`)
Uncomment the template at the bottom of `supabase/migrations/20261222000300_billbox_rls_and_storage.sql` inside the Supabase SQL Editor (default schedule: `30 2 * * *` = 08:00 AM IST daily).

---

## 5. Vercel Deployment

1. Push the repository to GitHub/GitLab/Bitbucket (confirm `.env.local` is not committed).
2. Import the project in **Vercel** (`vercel.json` is preconfigured for Vite SPA routing, security headers, and non-cached `/sw-notifications.js`).
3. Add **only frontend public variables** in Vercel Project Settings → Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` *(or legacy `VITE_SUPABASE_ANON_KEY`)*
   - `VITE_MAX_RECEIPT_MB` (`25`)
   - `VITE_WEB_PUSH_VAPID_PUBLIC_KEY` *(optional, public key only)*
4. Never add `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `SMTP_RELAY_TOKEN`, `WEB_PUSH_VAPID_PRIVATE_KEY`, or `CRON_SECRET` to Vercel client variables.
5. Deploy and add the production Vercel URL to Supabase Auth Redirect URLs and Edge Function `APP_URL`.

---

## 6. Security Checklist
- [x] Zero Firebase dependencies or credentials in the repository.
- [x] Private `receipts` and `avatars` buckets (`public = false`) with short-lived signed URLs only.
- [x] Row Level Security enabled on all 13 user tables; `anon` has zero table privileges.
- [x] Credit cards store strictly the **last 4 digits** (never full numbers or CVV).
- [x] HTML email templates escape all user-supplied text.
- [x] Server-side Web Push validates HTTPS public endpoints, retries transient failures, and deletes expired 404/410 subscriptions.
- [x] Account deletion verifies caller JWT, requires explicit `DELETE` confirmation, and recursively removes Storage files.
- [x] `vercel.json` includes `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`.

> **Important**: Run the SQL migrations (including `20261223000100_billbox_reconcile_policies_and_push.sql`), the read-only verification queries, Edge Function deploys, and authenticated QA tests on your live Supabase project before inviting household users.
#   B u i l d - B O X  
 