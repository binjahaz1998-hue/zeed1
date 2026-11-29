const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { Pool } = require("pg");

const scrypt = promisify(crypto.scrypt);
const COOKIE = "waz_session";
const SESSION_DAYS = 30;
let connection;
let schemaPromise;

// Keep a tiny tagged-template adapter so the API handlers can use safe,
// parameterized SQL with either Neon or Supabase PostgreSQL URLs.
async function sql(strings, ...values) {
  let text = strings[0];
  for (let index = 0; index < values.length; index += 1) {
    text += `$${index + 1}${strings[index + 1]}`;
  }
  const result = await connection.query(text, values);
  return result.rows;
}

async function getDb() {
  if (!process.env.DATABASE_URL) {
    const error = new Error("Database is not configured");
    error.code = "DATABASE_NOT_CONFIGURED";
    throw error;
  }
  if (!connection) {
    connection = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 1,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000
    });
  }
  if (!schemaPromise) {
    schemaPromise = initializeSchema(sql).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
  return sql;
}

async function initializeSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY, email text NOT NULL UNIQUE, password_hash text NOT NULL,
    name text NOT NULL, role text NOT NULL CHECK (role IN ('jobseeker', 'employer', 'admin')),
    education text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '',
    experience text NOT NULL DEFAULT '', skills text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS jobs (
    id text PRIMARY KEY, title text NOT NULL, company text NOT NULL, city text NOT NULL,
    category text NOT NULL, salary text NOT NULL DEFAULT '',
    employment_type text NOT NULL DEFAULT 'دوام كامل', skills_json text NOT NULL DEFAULT '[]',
    status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
    owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS applications (
    id text PRIMARY KEY, job_id text NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'تم استلام الطلب', created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (job_id, user_id)
  )`;
  await sql`CREATE INDEX IF NOT EXISTS jobs_status_created_idx ON jobs(status, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS jobs_owner_idx ON jobs(owner_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS applications_user_idx ON applications(user_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at)`;
}

function publicUser(row) {
  if (!row) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role,
    education: row.education || "", city: row.city || "",
    experience: row.experience || "", skills: row.skills || "" };
}

function publicJob(row) {
  let skills = [];
  try { skills = JSON.parse(row.skills_json || "[]"); } catch { skills = []; }
  return { id: row.id, title: row.title, company: row.company, city: row.city,
    category: row.category, salary: row.salary || "", type: row.employment_type || "دوام كامل",
    skills: Array.isArray(skills) ? skills : [], status: row.status === "published" ? "منشورة" : "مخفية",
    owner: row.owner_email || "" };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt}$${key.toString("hex")}`;
}

async function verifyPassword(password, encoded) {
  const parts = String(encoded || "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, salt, expectedHex] = parts;
  try {
    const expected = Buffer.from(expectedHex, "hex");
    const actual = await scrypt(password, salt, expected.length, { N: Number(n), r: Number(r), p: Number(p) });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch { return false; }
}

function tokenHash(token) { return crypto.createHash("sha256").update(token).digest("hex"); }

function secureCookie() { return process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL); }

async function createSession(sql, userId, res) {
  const token = crypto.randomBytes(32).toString("base64url");
  const maxAge = SESSION_DAYS * 86400;
  const expiresAt = new Date(Date.now() + maxAge * 1000);
  await sql`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash(token)}, ${userId}, ${expiresAt.toISOString()})`;
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie() ? "; Secure" : ""}`);
}

function readCookie(req) {
  const header = String(req.headers.cookie || "");
  const pair = header.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${COOKIE}=`));
  return pair ? decodeURIComponent(pair.slice(COOKIE.length + 1)) : "";
}

async function currentUser(req, sql) {
  const token = readCookie(req);
  if (!token) return null;
  const rows = await sql`SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ${tokenHash(token)} AND sessions.expires_at > now() LIMIT 1`;
  return rows[0] ? publicUser(rows[0]) : null;
}

function clearSession(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie() ? "; Secure" : ""}`);
}

function bodyOf(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch { return {}; }
}

function errorResponse(res, error) {
  const notConfigured = error && error.code === "DATABASE_NOT_CONFIGURED";
  return res.status(notConfigured ? 503 : 500)
    .json({ error: notConfigured ? "Database is not configured" : "The request could not be completed" });
}

module.exports = { getDb, publicUser, publicJob, hashPassword, verifyPassword,
  createSession, currentUser, clearSession, readCookie, tokenHash, bodyOf, errorResponse };
