# DUNK VIBES web (Angular)

The shop at www.dunkvibes.com: Angular 22 (standalone components, signals, zoneless), Tailwind, three.js and MediaPipe for the fitting room and fit scan. It talks to the store API over the same `/api/...` endpoints the previous Next.js site used.

## Pages

| Area | Routes |
| --- | --- |
| Shop | `/`, `/shop`, `/product/:slug`, `/wishlist` |
| Fit | `/try-on` (3D fitting room, see `FITTING-ROOM.md`), `/fit` (size scan) |
| Sign-in | `/login`, `/register`, `/forgot-password`, `/admin/login` |
| Buying | `/cart`, `/checkout` (Razorpay; a test payment window when the API runs with `PAYMENT_DEMO=true`) |
| My account | `/account` (orders, follow-up calls), `/account/profile`, `/account/addresses`, `/account/payments`, `/account/settings` |
| Admin | `/admin` (dashboard), `/admin/orders`, `/admin/products`, `/admin/products/new`, `/admin/masters/:type`, `/admin/website`, `/admin/users`, `/admin/audit` |

## Develop

```bash
npm install
DV_API_URL=http://localhost:4100/api npm start   # Nest API; leave DV_API_URL out for the Java API on 4101
```

## Build and deploy

`npm run build` does three things: `scripts/env.mjs` writes the API address into the app, `ng build` builds it, and `scripts/seo.mjs` writes each public page's own head into the output (title, description, link preview, product price and stock data), plus `sitemap.xml` and `robots.txt`. The page body is still drawn in the browser.

Build settings (environment variables):

| Name | Use | Default |
| --- | --- | --- |
| `DV_API_URL` or `NEXT_PUBLIC_API_URL` | Store API | on Vercel `https://dunkvibe-api.vercel.app/api`, locally `http://localhost:4101/api` |
| `SITE_URL` or `NEXT_PUBLIC_SITE_URL` | Public address for canonical links and the sitemap | `https://www.dunkvibes.com` |
| `NEXT_PUBLIC_GA_ID` | Google Analytics 4 | `G-5Q9DVTCM9Q` |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` | Search Console / Bing verification tags | none |

The Vercel project "dunkvibe" builds from the `frontend/` folder. `frontend/vercel.json` tells it to install and build this folder instead and serve the result: real files first, `/x` → `x.html`, everything else → `app.html` (the app shell). The build runs `frontend/vercel-build.sh`, which uses a Node version Angular accepts (downloading one if the build machine's is too old). To go back to the Next.js site, delete `frontend/vercel.json` and push.

Products are read from the API at build time for their pages and the sitemap. A product added later still works (it falls back to the app shell) and gets its own page head at the next deploy.
