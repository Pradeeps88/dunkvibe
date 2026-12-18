# DUNK VIBES — Clothing E‑commerce Platform

Full-stack TypeScript platform with two separate portals: **Customer** and **Admin**.

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router), React 18, Tailwind CSS |
| Backend API | NestJS 10 (modular, DI), class-validator DTOs |
| Database | Prisma ORM — SQLite for dev, PostgreSQL for production |
| Security | JWT auth, bcrypt (cost 12), role-based guards, Helmet, rate limiting, CORS, audit log |

## Run locally
```bash
# 1. API  (http://localhost:4100/api)
cd backend
npm install
npm run setup      # creates DB + seeds demo data
npm run dev

# 2. Web  (http://localhost:3000)  — in a second terminal
cd frontend
npm install
npm run dev
```

## Demo accounts
| Portal | URL | Login |
|---|---|---|
| Customer | /login | user@dunkvibe.com / User@123 |
| Admin | /admin/login | admin@dunkvibe.com / Admin@123 |

Each portal only accepts its own role (a customer account cannot sign in to the admin portal).

## Roles & permissions
- **Customer**: browse/search/filter, cart, checkout (COD/prepaid), order history, cancel before shipping.
- **Admin**: dashboard KPIs, process orders (PLACED → CONFIRMED → SHIPPED → DELIVERED / cancel), manage stock per size, upload product & website images, create/edit/archive products & categories, create admin users, change roles, disable accounts, audit log.

## Production checklist
1. In `backend/prisma/schema.prisma` set `provider = "postgresql"` and point `DATABASE_URL` to Postgres; use `prisma migrate deploy`.
2. Set a long random `JWT_SECRET`, `CORS_ORIGIN` to your domain, change all demo passwords.
3. Integrate a payment gateway (e.g. Razorpay) at the `PREPAID` checkout path, and image upload storage (S3/Cloudinary) for `imageUrl`.
4. Consider moving the JWT to an httpOnly cookie, adding refresh tokens, email/OTP verification, and Redis caching.
5. `npm run build` in both apps; run API with `npm run start:prod`, web with `npm start` behind a reverse proxy (Nginx) with HTTPS.

## Email OTP (sign-up & forgot password)
New customers verify their email with a 6-digit code before the account is created; forgot-password also uses an emailed code.
Codes expire in 5 minutes, are stored hashed, allow 5 wrong attempts, can be resent after 30 s (max 5 per hour).

Configure in `backend/.env`:
| Setting | Gmail (free, ~500/day) | Brevo (free, ~300/day) |
|---|---|---|
| `MAIL_PROVIDER` | `smtp` | `smtp` |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `465` | `smtp-relay.brevo.com` / `587` |
| `SMTP_USER` | your Gmail address | Brevo SMTP login |
| `SMTP_PASS` | a Google **App password** (needs 2-Step Verification) | Brevo SMTP key |
| `MAIL_FROM` | `DUNK VIBES <you@gmail.com>` | `DUNK VIBES <no-reply@yourdomain.com>` |

With `MAIL_PROVIDER="console"` (default) no email is sent: the code is printed in the API log and shown on the page (development only; never returned when `NODE_ENV=production`).

## Deploy (free tiers to start)
| Part | Service | Notes |
|---|---|---|
| Database | [Neon](https://neon.tech) Postgres | Copy the connection string (`postgresql://…?sslmode=require`) |
| Images | [Cloudinary](https://cloudinary.com) | Copy the "API environment variable" (`cloudinary://…`) |
| Backend API | [Render](https://render.com) | **New → Blueprint →** this repo. Uses `render.yaml` (root dir `backend`). |
| Website | [Vercel](https://vercel.com) | **Root Directory = `frontend`**, env `NEXT_PUBLIC_API_URL=https://<render-app>.onrender.com/api` |

The backend picks PostgreSQL automatically when `DATABASE_URL` starts with `postgres`, creates tables and seeds the
catalogue on first start (`npm run start:render`). After Vercel gives you a URL, set `CORS_ORIGIN` on Render to it.
Render's free plan sleeps after inactivity (first request can take ~50 s); Vercel Hobby is for non-commercial use.

## Opt-in AI recovery calls
Customers can optionally consent at checkout or in account settings to one automated follow-up call in Hindi/Hinglish
for an unpurchased cart (scheduled one day after the last cart change) or a failed/unfinished online payment (scheduled
10 minutes after failure or checkout). Cart changes reschedule an abandoned-cart call; payment success, order
cancellation, or withdrawing consent cancels pending calls. The AI does not place orders or request OTPs, passwords,
card details, or UPI PINs.

The feature uses Exotel AgentStream for calls and OpenAI Realtime for the live voice assistant. Configure
`EXOTEL_ACCOUNT_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`, `EXOTEL_CALLER_ID`, `EXOTEL_STREAM_URL`,
`RECOVERY_STREAM_SECRET`, and `OPENAI_API_KEY` in the Render dashboard; never commit live credentials. Enable
AgentStream/Connect Voice AI for the Exotel account and set `EXOTEL_STREAM_URL` to
`wss://<render-api-host>/agentstream`. `RECOVERY_CALLS_ENABLED` gates the scheduler; it is false in the local
environment template.

Render's current free web-service plan can sleep between requests, so due calls may be delayed until the service wakes.
Use an always-on worker/service if the 10-minute and one-day timings must be reliable.

## Photoreal AI try-on (optional)

The fit page can dress the shopper's own scan pictures in the chosen tee and jeans with [FASHN](https://fashn.ai), as a spin of up to eight angles. It stays hidden until `FASHN_API_KEY` is set on the **website** project in Vercel (Settings → Environment Variables), then redeploy.

- Cost: 2 FASHN credits per angle (tee, then jeans): about $0.15 for the front view, $1.20 for a full 360°. Results are kept on the shopper's device, so switching back to an outfit costs nothing.
- Privacy: nothing is sent until the shopper ticks the consent box. Pictures go as data, FASHN deletes them after processing, returns the result directly (not hosted) and doesn't train on it. Scan pictures and results stay on the device for 30 days, with a delete button.
- Abuse brake: about 60 requests an hour per visitor, same-site requests only, garments only from our catalogue. Set a spending limit in the FASHN dashboard too.
