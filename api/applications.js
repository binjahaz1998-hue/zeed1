const crypto = require("node:crypto");
const { getDb, currentUser, bodyOf, errorResponse } = require("./_shared");

module.exports = async function handler(req, res) {
  try {
    const sql = await getDb();
    const user = await currentUser(req, sql);
    if (!user) return res.status(401).json({ error: "Sign in is required" });

    if (req.method === "GET") {
      let rows;
      if (user.role === "admin") {
        rows = await sql`SELECT applications.id, applications.job_id, applications.user_id, applications.status, applications.created_at,
            jobs.title, jobs.company, users.name, users.email
          FROM applications JOIN jobs ON jobs.id = applications.job_id JOIN users ON users.id = applications.user_id
          ORDER BY applications.created_at DESC LIMIT 500`;
      } else if (user.role === "employer") {
        rows = await sql`SELECT applications.id, applications.job_id, applications.user_id, applications.status, applications.created_at,
            jobs.title, jobs.company, users.name, users.email
          FROM applications JOIN jobs ON jobs.id = applications.job_id JOIN users ON users.id = applications.user_id
          WHERE jobs.owner_id = ${user.id} ORDER BY applications.created_at DESC LIMIT 500`;
      } else {
        rows = await sql`SELECT applications.id, applications.job_id, applications.user_id, applications.status, applications.created_at,
            jobs.title, jobs.company, users.name, users.email
          FROM applications JOIN jobs ON jobs.id = applications.job_id JOIN users ON users.id = applications.user_id
          WHERE applications.user_id = ${user.id} ORDER BY applications.created_at DESC LIMIT 500`;
      }
      return res.status(200).json({ applications: rows.map((row) => ({
        id: row.id, jobId: row.job_id, title: row.title, company: row.company,
        name: row.name, email: row.email, status: row.status
      })) });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (user.role !== "jobseeker") return res.status(403).json({ error: "Job seeker access required" });
    const jobId = String(bodyOf(req).jobId || "");
    if (!jobId) return res.status(400).json({ error: "Job id is required" });
    const jobs = await sql`SELECT id FROM jobs WHERE id = ${jobId} AND status = 'published' LIMIT 1`;
    if (!jobs.length) return res.status(404).json({ error: "Job not found" });
    const id = crypto.randomUUID();
    try {
      await sql`INSERT INTO applications (id, job_id, user_id) VALUES (${id}, ${jobId}, ${user.id})`;
    } catch (error) {
      if (error && error.code === "23505") return res.status(409).json({ error: "You have already applied to this job" });
      throw error;
    }
    return res.status(201).json({ ok: true });
  } catch (error) {
    return errorResponse(res, error);
  }
};
