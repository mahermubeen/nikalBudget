# Password Reset Setup Guide

This guide will help you configure Supabase to enable password reset functionality for Budget Nikal.

## ✅ What's Been Implemented

The password reset feature is now fully integrated into your application:

### Frontend Pages:
- **Forgot Password Page** (`/forgot-password`) - Users enter their email
- **Reset Password Page** (`/reset-password`) - Users set a new password
- **Login Page** - Added "Forgot password?" link

### Backend API:
- **POST `/api/auth/forgot-password`** - Sends reset email via Supabase
- **POST `/api/auth/reset-password`** - Updates user password

### Features:
- Eye icon to toggle password visibility
- Email validation
- Password strength validation (min 6 characters)
- Success/error toast notifications
- Automatic redirect after password reset
- Secure token handling via Supabase

---

## 🔧 Supabase Configuration (REQUIRED)

You need to configure Supabase to make password reset work. Follow these steps:

### 1. Access Supabase Dashboard

1. Go to [https://supabase.com](https://supabase.com)
2. Sign in to your account
3. Select your Budget Nikal project

### 2. Configure Email Templates

1. In the left sidebar, click **Authentication**
2. Click **Email Templates**
3. Find **Reset Password** template

### 3. Set Redirect URL

**IMPORTANT:** You need to configure where users are redirected after clicking the reset link.

#### For Local Development:
Set the redirect URL to:
```
http://localhost:5000/reset-password
```

#### For Production (Vercel):
Set the redirect URL to your production domain:
```
https://yourdomain.vercel.app/reset-password
```

**How to set it:**
1. In Supabase Dashboard → **Authentication** → **URL Configuration**
2. Add your redirect URL to **Redirect URLs** list:
   - Click **Add URL**
   - Enter: `http://localhost:5000/reset-password` (for dev)
   - Enter: `https://yourdomain.vercel.app/reset-password` (for prod)
   - Click **Save**

### 4. Customize Email Template (Optional)

By default, Supabase sends a plain email. You can customize it:

1. Go to **Authentication** → **Email Templates** → **Reset Password**
2. Edit the template HTML/text as needed
3. Available variables:
   - `{{ .ConfirmationURL }}` - The reset link
   - `{{ .SiteURL }}` - Your site URL
   - `{{ .Email }}` - User's email

Example template:
```html
<h2>Reset your password</h2>
<p>Click the link below to reset your password for Budget Nikal:</p>
<p><a href="{{ .ConfirmationURL }}">Reset Password</a></p>
<p>If you didn't request this, you can safely ignore this email.</p>
<p>This link expires in 1 hour.</p>
```

### 5. Configure Site URL

1. Go to **Authentication** → **URL Configuration**
2. Set **Site URL** to:
   - Local: `http://localhost:5000`
   - Production: `https://yourdomain.vercel.app`

### 6. SMTP Settings (Optional - Advanced)

By default, Supabase sends emails from their servers (limit: 4 emails/hour on free tier).

For production, you may want to use your own SMTP service:

1. Go to **Project Settings** → **Auth** → **SMTP Settings**
2. Configure your SMTP provider (SendGrid, AWS SES, etc.)
3. This gives you higher email limits and custom branding

**Free tier limits without custom SMTP:**
- Up to 4 password reset emails per hour per user
- Supabase-branded emails
- Sufficient for most applications

---

## 🚀 Testing the Password Reset Flow

### Local Development Test:

1. **Start your development server:**
   ```bash
   npm run dev
   ```

2. **Navigate to login page:**
   ```
   http://localhost:5000/login
   ```

3. **Click "Forgot password?"**

4. **Enter a registered email address**

5. **Check your email inbox** (and spam folder!)
   - You should receive an email from Supabase
   - Subject: "Reset Your Password"

6. **Click the reset link in the email**
   - You'll be redirected to: `http://localhost:5000/reset-password#access_token=...`

7. **Enter your new password** and confirm

8. **Success!** You'll be redirected to login with your new password

### Production Test (Vercel):

Same steps as above, but use your production domain instead of localhost.

---

## 🌐 Environment Variables

Make sure these are set in your `.env` file (local) and Vercel dashboard (production):

```bash
# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key

# Optional: Custom reset password URL
RESET_PASSWORD_URL=https://yourdomain.vercel.app/reset-password
```

If `RESET_PASSWORD_URL` is not set, the app will auto-detect the URL from the request.

---

## 📧 Email Rate Limits (Free Tier)

Supabase free tier has these limits:

- **4 emails per hour** per email address (includes reset + signup confirmation)
- **50,000 monthly active users**
- **Unlimited** total users in database

For higher limits, upgrade to Pro tier or configure custom SMTP.

---

## 🔒 Security Features

The implementation includes:

1. **Secure tokens** - Supabase generates cryptographically secure tokens
2. **Token expiration** - Reset links expire after 1 hour
3. **One-time use** - Tokens can only be used once
4. **Email privacy** - Doesn't reveal if an email exists in the system
5. **Password validation** - Minimum 6 characters enforced
6. **HTTPS enforcement** - In production mode

---

## 🐛 Troubleshooting

### "Invalid reset link" error
- **Cause:** Token expired (>1 hour old) or already used
- **Solution:** Request a new password reset

### Email not received
- **Check spam folder** - Supabase emails may be filtered
- **Wait a few minutes** - Email delivery can be slow
- **Check rate limit** - Max 4 emails/hour per address
- **Verify email** - Make sure the email is registered

### Redirect URL mismatch
- **Error:** "URL not in redirect whitelist"
- **Solution:** Add your domain to Supabase redirect URLs (see step 3 above)

### "Failed to reset password" error
- **Cause:** Token invalid or expired
- **Solution:** Request a new reset link

---

## 📝 User Flow Summary

```
1. User clicks "Forgot password?" on login page
   ↓
2. User enters email address
   ↓
3. Backend calls Supabase API
   ↓
4. Supabase sends email with reset link
   ↓
5. User clicks link in email
   ↓
6. User lands on /reset-password page
   ↓
7. User enters new password
   ↓
8. Backend validates token and updates password
   ↓
9. User redirected to login with new password
```

---

## ✨ Next Steps

1. **Configure Supabase redirect URLs** (required)
2. **Test the flow** in development
3. **Customize email template** (optional)
4. **Deploy to Vercel** and test in production
5. **Configure custom SMTP** for higher limits (optional)

---

## 🎉 You're All Set!

The password reset feature is now fully functional. Users can:
- Request password reset from login page
- Receive reset email instantly
- Set a new password securely
- Log in with their new credentials

If you have any issues, check the troubleshooting section or Supabase logs.
