# Deploy NEXWATCH

Vercel serves the React app. The browser calls the Express API on Render over HTTPS. Render runs the monitoring scheduler and connects to TiDB Cloud over MySQL with verified TLS.

## TiDB Cloud

1. Create a MySQL-compatible TiDB Cloud Starter instance. Use the AWS Singapore region if available for this deployment.
2. Open the SQL Editor and run:

   ```sql
   CREATE DATABASE IF NOT EXISTS growth99_hub CHARACTER SET utf8mb4;
   ```

3. Use the connection dialog to get the public endpoint and full username, including the TiDB instance prefix. Give the application database account access to `growth99_hub`, including table creation and schema migrations. Use the Render service's outbound IP ranges if your TiDB configuration supports an IP allowlist.

See the [TiDB Starter connection guide](https://docs.pingcap.com/tidbcloud/connect-to-tidb-cluster-serverless/?plan=starter).

## Render

1. Create a Blueprint from [the GitHub repository](https://github.com/sreenivasulu9014/Hub-cental-AImonitorning) on `main`. The root `render.yaml` configures an Express web service from `backend` with `npm ci --omit=dev`, `npm start`, and `/api/health`.
2. Enter `DB_HOST`, `DB_USER`, and `DB_PASSWORD` in Render. The Blueprint sets `DB_PORT=4000`, `DB_NAME=growth99_hub`, and `DB_TLS=true`. Render generates the JWT signing secret. On first startup the API creates its tables in the existing database.
3. Once deployed, open `https://<render-service>.onrender.com/api/health`. A successful response reports `"database":"connected"` after a live database query.

The Blueprint uses Render Free for a preview. Render Free spins down when idle, so scheduled checks pause during that time. It also blocks outbound SMTP on the common mail ports. An always-on Render instance is needed for continuous scheduled monitoring. [Render Free limits](https://render.com/docs/free)

## Vercel

1. Import the same GitHub repository from `main`. Keep the root directory at the repository root. `vercel.json` configures the Vite build, `dist` output, and rewrites for routes such as `/login`.
2. In the Production environment, set `VITE_API_URL=https://<render-service>.onrender.com/api` before building. This URL is public. Store database and provider credentials only on Render.
3. After Vercel assigns the production domain, set `CORS_ORIGIN=https://<vercel-project>.vercel.app` in Render without a trailing slash and redeploy the API. Use the exact browser origin if you add a custom domain.

See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite).

## Hosted sign-in and verification

- For Google sign-in, set `GOOGLE_CLIENT_ID` on Render and authorize the exact Vercel origin in the Google OAuth client. For email codes, configure a reachable SMTP service using `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Either method can create a personal workspace on first sign-in.
- Open the Vercel home page and load `/login` directly. Sign in using a configured method, add an HTTPS monitor, then check its status and history. Hosted mode skips local sample accounts and keeps development sign-in codes out of API responses.

## Production security settings

- Set a randomly generated `JWT_SECRET` of at least 32 characters, keep `DB_TLS=true`, and enter the database credentials only in Render. Use a database account scoped to `growth99_hub` with the privileges needed for startup migrations.
- Keep `CORS_ORIGIN` set to the exact frontend origin. The Vercel content security policy allows the Render API at `https://nexwatch-api.onrender.com` and Google Identity Services. Update the CSP if the API moves to another host.
- Google sign-in uses the public web client ID. Use an authorized JavaScript origin for each frontend domain and keep OAuth client secrets out of NEXWATCH.
- Application rate limits are per API instance. For multiple backend instances, configure a shared rate-limit store. Browser sessions currently use bearer tokens, and privileged access should also be protected with MFA at the identity provider.

## Incident emails and checkout

- Verify a sending domain in Resend and store a sending-only `RESEND_API_KEY` and `INCIDENT_EMAIL_FROM` on Render. Set `APP_PUBLIC_URL` to the canonical Vercel origin if it differs from `CORS_ORIGIN`. Use an authorized test monitor to verify an outage and recovery in the intended inbox. Alerts go to the active account that created the monitor within its workspace. Render Free pauses scheduled checks and queued delivery while asleep.
- Set the applicable public `VITE_CHECKOUT_*` hosted checkout URLs and `VITE_BILLING_EMAIL` on Vercel and redeploy. Set the amount, currency, and interval on the payment provider before publishing a link. Verify checkout in the provider's test mode first. The supplied UPI QR is for invoice payments with manual confirmation. Checkout does not automatically upgrade an account or enforce a limit.
