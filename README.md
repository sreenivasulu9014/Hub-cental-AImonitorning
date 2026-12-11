# InfraWatch

InfraWatch is a live website availability and TLS monitoring workspace built with React, TypeScript, Vite, Express, and MySQL. It uses real HTTP/HTTPS probes and stores their results, check history, and incidents in MySQL.

For hosted setup, see [Deploy with TiDB Cloud, Render, and Vercel](DEPLOYMENT.md).

## Run locally with XAMPP

1. Start MySQL in XAMPP. The backend expects `127.0.0.1:3306` and database `growth99_hub`.
2. From `backend`, copy `.env.example` to `.env` if you do not already have a backend environment file. Set the XAMPP root password if applicable, then run:

   ```powershell
   npm ci
   npm run dev
   ```

   The backend listens on `http://localhost:3001`.
3. In the project root, copy `.env.example` to `.env` if needed, then run:

   ```powershell
   npm ci
   npm run dev
   ```

   Open the Local URL printed by Vite. If port 8080 is occupied, Vite selects another local port; the backend allows local development origins.

The backend initializes the MySQL tables at startup. See [MYSQL_GUIDE.md](MYSQL_GUIDE.md) for XAMPP settings and [INFRAWATCH.md](INFRAWATCH.md) for implemented features, API routes, and current integration limits.

## Sign in

Anyone can create a personal InfraWatch workspace using a verified email address. Email sign-in codes are single-use and expire after ten minutes. In local development, the generated code is shown on the sign-in page. Production email sign-in requires SMTP configuration.

Google Sign-In supports verified Google accounts and creates a personal workspace on first sign-in. To enable it:

1. In Google Cloud Console, create an OAuth client with application type **Web application**.
2. Add `http://localhost:8080` to **Authorized JavaScript origins**. Add the exact HTTPS origin of the production website before deploying.
3. Copy the OAuth **Client ID** into `GOOGLE_CLIENT_ID` in `backend/.env`, then restart the backend.
4. In the Google Auth Platform audience settings, keep the app in testing and add tester accounts, or complete publishing/verification for public sign-in as required by Google.

The client ID is public configuration; this implementation verifies Google ID tokens on the backend and does not need the OAuth client secret. Never put a client secret in frontend code or send it in chat. The login page displays Google's official **Sign in with Google** button and account chooser after the client ID is configured. **Start free** opens account creation through the same sign-in flow. Public workspaces are scoped to their own team and uptime monitors; organization-level sharing and other enterprise integrations still need setup.

## Current monitoring coverage

- Live GET/HEAD website checks, configurable intervals/timeouts, HTTP status, latency, history, incidents, and HTTPS certificate validity/issuer/expiry.
- DNS resolution is checked as part of each website probe. DNS failure is recorded as a real failed check.
- Public HTTP(S) targets are validated to reject loopback/private/reserved addresses. Website checks do not follow redirects and only use standard HTTP/HTTPS ports.
- WordPress, server-agent, database, domain RDAP, DNS record history, notification, report scheduling, and public-status integrations are shown as awaiting configuration until their data sources are implemented and connected.

This is a local monitoring MVP, not yet a production multi-tenant SaaS. Review [INFRAWATCH.md](INFRAWATCH.md) before exposing it to a network.
