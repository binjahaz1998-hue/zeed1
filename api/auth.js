const crypto = require("node:crypto");
const { getDb, publicUser, hashPassword, verifyPassword, createSession, currentUser,
  clearSession, readCookie, tokenHash, bodyOf, errorResponse } = require("./_shared");

module.exports = async function handler(req, res) {
  try {
    const sql = await getDb();
    const action = String(req.query.action || (req.method === "GET" ? "me" : ""));

    if (req.method === "GET" && action === "me") {
      const user = await currentUser(req, sql);
      return res.status(200).json({ user });
    }

    if (req.method === "GET" && action === "users") {
      const user = await currentUser(req, sql);
      if (!user || user.role !== "admin") return res.status(403).json({ error: "Administrator access required" });
      const users = await sql`SELECT id, email, name, role, education, city, experience, skills FROM users ORDER BY created_at DESC LIMIT 500`;
      return res.status(200).json({ users: users.map(publicUser) });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    if (action === "logout") {
      const token = readCookie(req);
      if (token) await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash(token)}`;
      clearSession(res);
      return res.status(200).json({ ok: true });
    }

    const body = bodyOf(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10 || password.length > 200) {
      return res.status(400).json({ error: "Enter a valid email and a password of at least 10 characters" });
    }

    if (action === "login") {
      const rows = await sql`SELECT * FROM users WHERE email = ${email} LIMIT 1`;
      const userRow = rows[0];
      if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
        return res.status(401).json({ error: "Email or password is incorrect" });
      }
      await createSession(sql, userRow.id, res);
      return res.status(200).json({ user: publicUser(userRow) });
    }

    if (action !== "register") return res.status(400).json({ error: "Unknown authentication action" });

    const name = String(body.name || "").trim().slice(0, 120);
    if (name.length < 2) return res.status(400).json({ error: "Enter your name or company name" });
    const requestedRole = ["employer", "jobseeker"].includes(body.role) ? body.role : "jobseeker";
    let role = requestedRole;
    const bootstrapEmail = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
    const bootstrapPassword = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || "");

    if (bootstrapEmail && email === bootstrapEmail) {
      if (!bootstrapPassword || password !== bootstrapPassword) {
        return res.status(403).json({ error: "This email is reserved for the configured administrator" });
      }
      const admins = await sql`SELECT id FROM users WHERE role = 'admin' LIMIT 1`;
      if (admins.length) return res.status(409).json({ error: "An administrator is already configured" });
      role = "admin";
    }

    const passwordHash = await hashPassword(password);
    const id = crypto.randomUUID();
    let created;
    try {
      created = await sql`INSERT INTO users (id, email, password_hash, name, role)
        VALUES (${id}, ${email}, ${passwordHash}, ${name}, ${role}) RETURNING *`;
    } catch (error) {
      if (error && error.code === "23505") return res.status(409).json({ error: "An account with this email already exists" });
      throw error;
    }
    await createSession(sql, id, res);
    return res.status(201).json({ user: publicUser(created[0]) });
  } catch (error) {
    return errorResponse(res, error);
  }
};
