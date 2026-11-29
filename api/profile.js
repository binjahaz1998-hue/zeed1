const { getDb, publicUser, currentUser, bodyOf, errorResponse } = require("./_shared");

module.exports = async function handler(req, res) {
  if (req.method !== "PATCH") {
    res.setHeader("Allow", "PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const sql = await getDb();
    const user = await currentUser(req, sql);
    if (!user) return res.status(401).json({ error: "Sign in is required" });
    const body = bodyOf(req);
    const rows = await sql`UPDATE users SET
        education = ${String(body.education || "").trim().slice(0, 160)},
        city = ${String(body.city || "").trim().slice(0, 100)},
        experience = ${String(body.experience || "").trim().slice(0, 80)},
        skills = ${String(body.skills || "").trim().slice(0, 500)}
      WHERE id = ${user.id} RETURNING *`;
    return res.status(200).json({ user: publicUser(rows[0]) });
  } catch (error) {
    return errorResponse(res, error);
  }
};
