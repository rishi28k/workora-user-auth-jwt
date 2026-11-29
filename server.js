require("dotenv").config();

const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { DatabaseSync } = require("node:sqlite");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "2h";
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("JWT_SECRET is missing or too short. Copy .env.example to .env and set a secret of at least 32 characters.");
  process.exit(1);
}

// SQLite is built into Node.js 24: no native SQLite npm package or compiler needed.
const DB_PATH = process.env.DATABASE_PATH ||
  path.join(__dirname, "workora-auth.db");

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

function createToken(user) {
  return jwt.sign(
    { email: user.email },
    JWT_SECRET,
    {
      subject: String(user.id),
      expiresIn: JWT_EXPIRES_IN,
      issuer: "workora-auth",
      audience: "workora-client"
    }
  );
}

function setAuthCookie(res, token) {
  res.cookie("access_token", token, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: "lax",
    maxAge: 2 * 60 * 60 * 1000,
    path: "/"
  });
}

function authMiddleware(req, res, next) {
  const bearer = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : null;
  const token = req.cookies.access_token || bearer;

  if (!token) {
    return res.status(401).json({ success: false, message: "Authentication required. Please log in." });
  }

  try {
    req.auth = jwt.verify(token, JWT_SECRET, {
      issuer: "workora-auth",
      audience: "workora-client"
    });
    next();
  } catch (error) {
    const message = error.name === "TokenExpiredError"
      ? "Your session has expired. Please log in again."
      : "Invalid authentication token.";
    return res.status(401).json({ success: false, message });
  }
}

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email, createdAt: row.created_at };
}

app.get("/api/health", (_req, res) => {
  res.json({ success: true, message: "Workora authentication API is running." });
});

// POST /api/auth/register
app.post("/api/auth/register", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: "Name, email, and password are required." });
    }
    if (name.length > 80) {
      return res.status(400).json({ success: false, message: "Name must be 80 characters or fewer." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ success: false, message: "Please provide a valid email address." });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
    }

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return res.status(409).json({ success: false, message: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = db.prepare(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)"
    ).run(name, email, passwordHash);

    const user = db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?")
      .get(Number(result.lastInsertRowid));
    const token = createToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      user: publicUser(user),
      token
    });
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return res.status(409).json({ success: false, message: "An account with this email already exists." });
    }
    next(error);
  }
});

// POST /api/auth/login
app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) {
      return res.status(400).json({ success: false, message: "Email and password are required." });
    }

    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }

    const token = createToken(user);
    setAuthCookie(res, token);
    return res.json({
      success: true,
      message: "Login successful.",
      user: publicUser(user),
      token
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
  const user = db.prepare(
    "SELECT id, name, email, created_at FROM users WHERE id = ?"
  ).get(Number(req.auth.sub));
  if (!user) return res.status(404).json({ success: false, message: "User account not found." });
  return res.json({ success: true, user: publicUser(user) });
});

app.get("/api/protected", authMiddleware, (req, res) => {
  res.json({
    success: true,
    message: `Protected route accessed successfully for ${req.auth.email}.`,
    claims: {
      sub: req.auth.sub,
      email: req.auth.email,
      issuer: req.auth.iss,
      audience: req.auth.aud
    }
  });
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie("access_token", {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: "lax",
    path: "/"
  });
  res.json({ success: true, message: "Logged out successfully." });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ success: false, message: "API endpoint not found." });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ success: false, message: "Internal server error." });
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Workora Auth app running at http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
