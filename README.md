# ACROSS — Beyond Borders. Closer Together.

ACROSS is a production-oriented, responsive, real-time private messaging web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Supabase** (PostgreSQL, Auth, Realtime, Storage), designed for deployment on **Vercel**.

No local computer needs to stay running. All production services run on managed cloud infrastructure with free-tier-friendly defaults (Singapore region recommended for India and neighboring Asian latency).

---

## 1. Key Features Implemented

- **Authentication & Registration** (`/auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/callback`): unique username validation, email verification, secure SSR cookies, password reset, and account deletion (`/api/account/delete`).
- **User Profiles** (`/profile`): compressed avatar uploads (`across-avatars` bucket), editable username (checked for uniqueness), display name, bio, country, and profile visibility.
- **Discovery & Request-Gated Messaging** (`/discover`, `/requests`): username/name search, optional intro message, **Incoming / Sent / Accepted** sections, atomic `accept_message_request` PostgreSQL RPC preventing cold DMs, duplicate pending requests, and requests between blocked users.
- **Real-Time Messaging** (`/chat`, `/chat/[conversationId]`): Supabase Realtime subscriptions for messages, reactions, and conversation updates; Presence typing indicators & online/last-seen status; pagination (`Load earlier messages`); reply, edit, soft delete, copy, pin, emoji reactions, message search, block & report.
- **Media Messaging & Disappearing Media**: signed upload URLs (`/api/media/sign-upload`) into the **private** `across-media` bucket, client-side image compression, MIME & file-size checks, and **atomic server-side disappearing media consumption** (`/api/media/consume` + `consume_disappearing_media` SQL RPC with `FOR UPDATE` row locking):
  - **View Once** (`max_views = 1`)
  - **Allow Replay** (`max_views = 2`)
  - **Keep in Chat** (unlimited until deleted)
- **Voice Messages**: browser-native `MediaRecorder` with iOS Safari (`audio/mp4`) and Chrome/Firefox (`audio/webm`) MIME detection, timer, cancel, preview playback, and playback speed controls.
- **Notifications** (`/notifications`): real-time in-site Notification Centre + optional Web Push (`/sw.js`, `/api/push/subscribe`, `/api/push/send`). By default, push payloads never expose sensitive message text.
- **Protected Administrator Dashboard** (`/admin`, `/admin/users`, `/admin/messages`, `/admin/reports`, `/admin/audit`, `/admin/system`): server-verified admin role checks in middleware, layout, and API routes; user suspension/reactivation/deletion; conversation moderation viewer; abuse report triage; analytics overview; read-only `admin_audit_logs`; live `/api/health` system monitor.
- **Transparency & Privacy** (`/privacy`): explicit disclosure that v1 is encrypted in transit/at rest but **not end-to-end encrypted** (for admin moderation), screenshot caveats, iOS Safari Web Push requirements, and China network considerations.

---

## 2. Database Setup (Supabase)

1. Create a new Supabase project in **Southeast Asia (Singapore / `ap-southeast-1`)**.
2. Open **SQL Editor** in your Supabase Dashboard and execute the three migrations in order:
   1. `supabase/migrations/001_initial_schema.sql` (14 tables, enums, indexes, constraints)
   2. `supabase/migrations/002_rls_and_storage.sql` (RLS policies, role-escalation trigger, signup trigger, Storage buckets `across-media` [private] and `across-avatars` [public read])
   3. `supabase/migrations/003_functions_and_rpcs.sql` (`accept_message_request`, `consume_disappearing_media`, conversation trigger, Realtime publication)
3. Under **Authentication → URL Configuration**, add:
   - Site URL: `https://YOUR-DOMAIN.vercel.app`
   - Redirect URLs: `https://YOUR-DOMAIN.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`

---

## 3. Creating the First Administrator Account

Non-admin users are **blocked** from changing `profiles.role` via both RLS and the `protect_profile_sensitive_columns` database trigger.

1. Register your own account normally through `/auth/register`.
2. In the **Supabase SQL Editor**, promote your account using:
   ```sql
   UPDATE profiles
   SET role = 'admin'
   WHERE id = (SELECT id FROM auth.users WHERE email = 'your-admin-email@example.com');
   ```
3. Sign out and back in, then open `/admin`.

---

## 4. Environment Variables

Copy `.env.example` to `.env.local` for local testing and add the same variables in **Vercel → Project Settings → Environment Variables**:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (**server-only — never prefix with `NEXT_PUBLIC_`**)
- Optional Web Push VAPID keys (generate with `npx web-push generate-vapid-keys`):
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT`
- Optional FCM keys (may be blocked inside mainland China)

---

## 5. Local Verification & Vercel Deployment

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

To deploy:
1. Push this repository to **GitHub**.
2. Import the repository in **Vercel** (`vercel.json` is preconfigured for the `sin1` Singapore region).
3. Add all environment variables from `.env.example`.
4. Deploy. Update Supabase **Authentication → URL Configuration** with your live Vercel URL.

---

## 6. India & Mainland China Accessibility Notes

- **Initial infrastructure:** Vercel (`sin1`) and Supabase (`ap-southeast-1`) offer strong latency for India and Southeast Asia.
- **Mainland China testing required:** Do **not** assume Vercel, Supabase WebSockets, or Firebase Cloud Messaging (FCM) are consistently reachable from mainland Chinese networks without live field testing on China Mobile / China Unicom / China Telecom.
- **Fallback built in:** ACROSS never hard-depends on FCM—the in-app Notification Centre works whenever the web app is reachable.
- **Future China mirror:** If expanding into mainland China, plan a separate deployment behind an ICP-filed domain using China-accessible cloud infrastructure and evaluate applicable cross-border data compliance requirements.

---

## 7. iPhone Safari Notes

- Configured with `viewportFit: "cover"`, `100dvh` dynamic viewport height, and CSS `env(safe-area-inset-*)` padding.
- Voice recording automatically selects `audio/mp4` when `audio/webm` is unsupported by iOS Safari.
- Web Push on iOS requires **iOS 16.4+** and installing ACROSS to the Home Screen via Safari → Share → **Add to Home Screen**.

---

## 8. Future Roadmap (Schema Ready)

`messages` already includes nullable `translated_text`, `pinyin_text`, and `transcript_text` columns so English–Chinese translation, Mandarin Pinyin, and voice-to-text can be added cleanly without breaking migrations.
