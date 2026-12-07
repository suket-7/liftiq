# LiftIQ

All-in-one, science-based lifting app for Indian lifters: workouts with progressive overload,
Indian food logging with macros and micros, barcode scanning, steps, sleep, a daily readiness
score, weight trend with adaptive TDEE, and an AI coach.

```
liftiq/
  server/   Node + Express + MongoDB API (TypeScript)
  app/      React Native app (Expo SDK 58, Expo Router, TypeScript)
```

## First-time setup (after cloning)

Requires Node.js 20+.

```sh
cd server
npm install
cp .env.example .env     # Windows PowerShell: copy .env.example .env
cd ../app
npm install
```

In `server/.env`, set `JWT_SECRET` to any long random string. `.env` is never committed.

## Run it (computer + phone)

You need two terminals. Your computer and phone must be on the **same Wi-Fi**.

**1. Start the server**

```sh
cd server
npm run dev
```

Wait for `LiftIQ API on http://localhost:4000`. On Windows, if the firewall asks, click **Allow** (private networks).

**2. Start the app**

```sh
cd app
npx expo start
```

Install **Expo Go** (App Store or Play Store), then scan the QR code (iPhone: camera app; Android: Expo Go).
The app finds the server automatically (same PC, port 4000).

To stop either one, press `Ctrl+C` in its terminal.

## Database

`server/.env` has `MONGODB_URI` empty, so the server runs its own local MongoDB and stores data
in `server/.data` (no install needed). To use something else, set `MONGODB_URI`:

- MongoDB installed locally: `MONGODB_URI=mongodb://127.0.0.1:27017/liftiq`
- MongoDB Atlas (free cloud): paste your `mongodb+srv://...` connection string

## AI coach

`COACH_PROVIDER=mock` gives rule-based answers from the user's data, at no cost. To turn on Claude:

```
COACH_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
COACH_MODEL=claude-opus-5-5
COACH_DAILY_LIMIT=30        # messages per user per 24 hours
```

Restart the server after changing `.env`. The key stays on the server and never ships in the app.

## Going live (App Store / Play Store)

**Server.** Host `server/` on any Node host (Render, Railway, Fly.io) with start command `npm start` and these settings:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | random string, 32+ characters |
| `RESEND_API_KEY`, `EMAIL_FROM` | for verification and password-reset emails ([resend.com](https://resend.com)), or instead: |
| `SMTP_USER`, `SMTP_PASS` | a Gmail address and its [app password](https://myaccount.google.com/apppasswords) |
| `SUPPORT_EMAIL` | contact address shown on the privacy policy and terms |
| `OPERATOR_NAME` | who runs LiftIQ (your name or company), named in the privacy policy and terms |

In production the server refuses to start if any of these are missing. Set the host's health check path to `/health`
(it reports an error when the database is unreachable).

The server also serves the privacy policy at `/privacy` and the terms at `/terms` (`server/src/services/legal.ts`).
They describe what the server actually does and adjust to the coach and photo settings. Have them reviewed before launch.

**App.** In `app/eas.json`, replace the `REPLACE-WITH-...` values with your server URL (ending in `/api`),
`https://<your-server>/privacy`, `https://<your-server>/terms` and your support email. Then build and submit:

```sh
cd app
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform all
```

New users confirm their email with a code before their first login. Give store reviewers an account you have already verified,
since they can't receive its email.

Store review needs these, and the app now has them: in-app account deletion (Progress → Delete account),
password reset, a health notice accepted during onboarding, and consent before the AI coach sends data to Anthropic.

## Where the science lives

| Feature | File |
|---|---|
| Calorie/macro/micro targets (Mifflin-St Jeor, ICMR-NIN 2020 RDAs) | `server/src/services/targets.ts` |
| Weight trend + adaptive TDEE | `server/src/services/weight.ts` |
| Readiness score + muscle recovery | `server/src/services/readiness.ts` |
| Progressive overload, e1RM, weekly volume | `server/src/services/training.ts` |
| Insights (protein gaps, low micros, stalls, rate of loss) | `server/src/services/insights.ts` |
| AI coach (mock + Claude) | `server/src/services/coach.ts` |
| Indian food database (83 foods) | `server/src/data/foods.ts` |
| Exercises and programs | `server/src/data/exercises.ts`, `programs.ts` |

Food values are estimates from IFCT 2017 and USDA. Verify against the official IFCT tables before launch.

## Known limits (MVP)

- **Steps:** automatic on iPhone (last 7 days from the motion sensor). Android requires manual entry
  until a development build adds Health Connect.
- **Apple Health / Health Connect, App Store builds:** need an EAS development build and an Apple
  Developer account.
- **Not built yet:** form-check video analysis, Hindi UI, payments.
