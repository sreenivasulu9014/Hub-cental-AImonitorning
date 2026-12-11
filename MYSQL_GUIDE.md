# Local XAMPP setup

## MySQL connection

The backend API uses port `3001`. The backend uses the XAMPP MySQL server at
`127.0.0.1:3306` and database `growth99_hub`.
The default XAMPP account is `root` with a blank password. If you configured a password,
put it in `backend/.env` as `DB_PASSWORD`.

Copy `backend/.env.example` to `backend/.env` if the backend environment file is not
already present. Keep `DB_HOST=127.0.0.1` on Windows to avoid `localhost` resolving to
IPv6 while MySQL listens only on IPv4.

## Start the database and initialize the app

In PowerShell:

```powershell
& "C:\Users\gsrte\OneDrive\Videos\Growth99-Ath\xampp\mysql_start.bat"
Set-Location "C:\Users\gsrte\OneDrive\Videos\Growth99-Ath\security\new\growth-hub-central\backend"
npm run setup:db
npm run dev
```

In a second PowerShell window, start the frontend:

```powershell
Set-Location "C:\Users\gsrte\OneDrive\Videos\Growth99-Ath\security\new\growth-hub-central"
npm run dev
```

Open the Local URL shown by Vite (usually <http://localhost:8080>, or 8081 if 8080 is
already in use). The backend health endpoint is <http://localhost:3001/api/health>.
phpMyAdmin, when enabled by XAMPP, is at <http://localhost/phpmyadmin>.

## Local dashboard demo login

- Email: `sreenivasulu.gangarapu@growth99.com`
- One-time code: `597898`

The email is prefilled on the login screen. Choose **Request OTP**, then use the code shown
in the development-only Debug Mode panel (the generated code works too). The account is
inserted by `backend/schema.sql` when the database is initialized. This demo OTP is for
local development only; configure real OTP delivery and remove development bypasses before
exposing the app to a network.

## If MySQL does not connect

Check that XAMPP Control Panel shows MySQL as running and that port 3306 is listening:

```powershell
Get-NetTCPConnection -LocalPort 3306 -State Listen
```

Confirm `backend/.env` has the right host, port, username, password, and database name.
