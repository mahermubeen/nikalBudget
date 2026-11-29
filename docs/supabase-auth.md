# Supabase Auth setup

The server talks to Supabase Auth with the project's **anon** key only. No service-role key is needed or used.

## 1. Keys

Supabase Dashboard → **Project Settings → API**:

- `SUPABASE_URL`: the project URL
- `SUPABASE_ANON_KEY`: the `anon` public key

The anon key is designed to be public, but it can read any table that lacks Row Level Security. Apply `migrations/0001_enable_rls.sql` before going live (see the README).

## 2. URL configuration

**Authentication → URL Configuration**:

- **Site URL:** `https://<your-app>.vercel.app` (use `http://localhost:5000` locally)
- **Redirect URLs:** add `https://<your-app>.vercel.app/reset-password` and `http://localhost:5000/reset-password`

Set `RESET_PASSWORD_URL` to the same reset URL. In production the server refuses to send reset emails without it: building the link from the request's `Host` header would let an attacker point reset links at their own site.

## 3. Email confirmation

Keep **Authentication → Providers → Email → Confirm email** on. After signup the app shows "check your email" and sends the user to the login page. No session exists until the address is confirmed.

Email changes from Settings also go through Supabase's confirmation flow (**Secure email change**). The new address takes effect once confirmed and is synced into the app on the next sign-in.

## 4. Password reset flow

1. `POST /api/auth/forgot-password` asks Supabase to email a recovery link (the same response is returned whether or not the account exists).
2. The link opens `/reset-password` with an access token in the URL fragment.
3. `POST /api/auth/reset-password` validates the token with Supabase and sets the new password as that user.

## 5. Rate limits

The server applies per-IP limits to sign-in, signup, reset and change-password (20 per 15 minutes) and to forgot-password (5 per hour). On Vercel these limits are per function instance. Supabase Auth's own limits (**Authentication → Rate Limits**) are the global backstop. Consider a custom SMTP provider for production email volume.
