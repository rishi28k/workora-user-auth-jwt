# Workora — User Authentication & JWT (Node.js 24 edition)

This version is adapted for **Node.js 24 on Windows**. It uses Node's built-in `node:sqlite` module and pure-JavaScript `bcryptjs`, so you do not need `better-sqlite3`, Visual Studio C++ Build Tools, or native SQLite compilation.

## Features

- `POST /api/auth/register` — validate input, hash password with bcryptjs (bcryptjs-compatible), save user, issue JWT.
- `POST /api/auth/login` — verify password with bcryptjs and issue JWT.
- JWT middleware protects `/api/auth/me` and `/api/protected`.
- JWT claims include subject, email, expiry, issuer, and audience.
- Browser authentication uses an HTTP-only cookie. API also returns token for Postman Bearer testing.
- SQLite database persists users in `workora-auth.db`.
- Responsive registration/login/dashboard UI.

## Requirements

- Node.js 24 or newer
- npm

## Windows PowerShell setup

Extract the ZIP and open the project folder in VS Code terminal:

```powershell
# Remove old partial install and lockfile after the previous failed install
Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
Remove-Item package-lock.json -ErrorAction SilentlyContinue

# Install dependencies (no better-sqlite3 dependency)
npm install

# Create environment file if it does not already exist
if (!(Test-Path .env)) { Copy-Item .env.example .env }

# Generate a strong secret
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the generated value into `.env` after `JWT_SECRET=`. Then run:

```powershell
npm start
```

Open **http://localhost:3000**.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Register a user |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current authenticated user |
| GET | `/api/protected` | Example protected route |
| POST | `/api/auth/logout` | Clear login cookie |

### Register JSON

```json
{
  "name": "Alex Student",
  "email": "alex@example.com",
  "password": "StrongPass123"
}
```

### Protected route

For Postman, add header:

```text
Authorization: Bearer YOUR_JWT_TOKEN
```

The browser uses the HTTP-only cookie automatically.

## Test checklist

1. Register a new account.
2. Confirm the dashboard appears.
3. Click **Test protected API route**.
4. Log out and log in with the same account.
5. Try a wrong password.
6. Try registering the same email again.
7. Open `/api/protected` without logging in; it should return HTTP 401.
8. Restart the server and confirm the user remains in SQLite.

## Deployment note

This app uses a local SQLite database file. Deploy to a Node.js host with persistent disk storage if you need account data to survive restarts/redeploys. Configure `JWT_SECRET`, `NODE_ENV=production`, and `COOKIE_SECURE=true` on an HTTPS host. For production, also add rate limiting, CSRF protections appropriate to cookie auth, email verification, password reset, and token revocation/rotation.

## Security notes

- Passwords are stored as bcryptjs-compatible hashes (bcryptjs), not plain text.
- JWT is verified for signature, expiry, issuer, and audience.
- The browser cookie is HttpOnly and SameSite=Lax.
- Logout clears the browser cookie. A copied stateless token remains valid until expiry unless a revocation strategy is added.
