# StudyX — refreshed learning platform

StudyX is a Vite + vanilla JavaScript + Supabase learning workspace. This release preserves the existing authentication and existing StudyX tables, fixes the dashboard's all-or-nothing loading behaviour, and adds the first database-backed Growth modules.

## What's included

- Existing account flows: email/password, Google OAuth, password reset, profile.
- Existing study tools: subjects, notes, tasks, Pomodoro sessions, flashcards, quizzes, learning videos, study music and private file uploads.
- Existing community areas: friends, groups, visual study lounges, private messages, notifications and user reports.
- Refreshed responsive command-centre dashboard with quick launch cards and actual focus-time totals.
- Independent dashboard panel loading: a missing permission on one table no longer hides the whole dashboard.
- New Learning Journey goals and milestones.
- New daily Study Habits and check-ins.
- New Achievement catalogue view (awards must be granted by trusted server-side logic).
- New Resource Marketplace listings. This release does **not** include checkout, payment processing or automatic file delivery.
- Additive Supabase migration with owner-scoped RLS for new modules and known personal tables.

## Important feature boundaries

- **No camera or video calling is included.** Learning videos are embedded as learning content only.
- Study rooms now use wallpaper cards that open a visual lounge scene (no chat-first room layout), with shared room tasks, local music playback, cafeteria break panel, daily coin rewards and secure gift sending after the new migration is run.
- Live microphone/voice rooms are not connected yet. They require WebRTC signalling, TURN infrastructure, moderation controls and explicit microphone permissions. The microphone control is visibly marked unavailable until that backend is deployed.
- The AI Tutor needs a secure server-side AI endpoint configured in Settings. Never place an AI provider secret in browser code.
- Marketplace checkout, payouts, advanced profile matching, realtime room presence, and live voice calling are not complete in this release.matic XP awards, leaderboards and production-grade exam delivery need additional server-side work and provider setup. The visible listing/achievement modules are not payment or award engines.
- The existing database is retained. No table is dropped, truncated, or reset by this update.

## Local run

1. Install Node.js LTS (Node 20 or newer is recommended).
2. Extract this ZIP.
3. Open the extracted `StudyX-main` folder in a terminal.
4. Run `npm install`.
5. Run `npm run dev` and open the local URL printed by Vite (usually `http://localhost:5173`).
6. On first launch, connect the existing Supabase Project URL and **anon/publishable** key. Never use a `service_role` key in the browser.

## Deploy to GitHub + Netlify

1. Back up the current GitHub repository before replacing its files.
2. Upload the contents of this ZIP's `StudyX-main` folder to the repository root (not an extra nested folder).
3. In Netlify, keep the build command `npm run build` and publish directory `dist`.
4. Deploy. Supabase connection can be entered in the app's first-run screen; alternatively set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Netlify environment variables before building.
5. Keep the existing Supabase Auth redirect URLs configured for your deployed domain.

## One-time Supabase database update

Before using Learning Journey, Study Habits, Achievements and Marketplace:

1. Open your existing Supabase project → SQL Editor → New query.
2. Open `supabase/migrations/202612270001_studyx_growth_modules.sql` from this ZIP.
3. Copy the full SQL into the SQL Editor and run it once.
4. The migration is additive and idempotent for its own objects. It does not delete your old tables or user data.
5. Refresh StudyX and sign in again if required.

The migration adds private, owner-scoped RLS policies to selected personal tables only when those tables exist and have a `user_id` column. Review your existing policies before launch; PostgreSQL permissive policies combine with OR, so an older broad policy can still allow more access than intended.

## Security before selling or opening to the public

- Review every existing RLS policy, especially `messages`, `conversation_members`, `study_rooms`, `room_participants`, `profiles`, `user_roles`, `moderation_logs` and Storage buckets.
- Keep private conversations readable only by their members. If administrators can review messages for safety, clearly disclose that access in the product and restrict/log it.
- Never put Supabase `service_role`, database passwords, Google client secrets or AI provider keys in frontend files or GitHub.
- Configure private Storage bucket policies and test with two separate student accounts.
- Configure a trusted server-side function for role assignment, moderation, XP awards, payments and any privileged action. A browser-only role check is not a security boundary.
- Test Google OAuth, sign-up, sign-in, password reset, tasks, notes, files, messaging and mobile layout before public release.

## Project checks

- `npm run build` — production build.
- `node --check src/main.js` — JavaScript syntax check.
