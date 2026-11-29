const crypto = require("node:crypto");
const { getDb, publicJob, currentUser, bodyOf, errorResponse } = require("./_shared");

module.exports = async function handler(req, res) {
  try {
    const sql = await getDb();
    const user = await currentUser(req, sql);
    const id = String(req.query.id || "");

    if (req.method === "GET") {
      if (req.query.all === "1") {
        if (!user || user.role !== "admin") return res.status(403).json({ error: "Administrator access required" });
        const rows = await sql`SELECT jobs.*, users.email AS owner_email FROM jobs JOIN users ON users.id = jobs.owner_id ORDER BY jobs.created_at DESC`;
        return res.status(200).json({ jobs: rows.map(publicJob) });
      }
      if (req.query.mine === "1") {
        if (!user || user.role !== "employer") return res.status(403).json({ error: "Employer access required" });
        const rows = await sql`SELECT jobs.*, users.email AS owner_email FROM jobs JOIN users ON users.id = jobs.owner_id WHERE jobs.owner_id = ${user.id} ORDER BY jobs.created_at DESC`;
        return res.status(200).json({ jobs: rows.map(publicJob) });
      }
      const rows = await sql`SELECT jobs.*, users.email AS owner_email FROM jobs JOIN users ON users.id = jobs.owner_id WHERE jobs.status = 'published' ORDER BY jobs.created_at DESC LIMIT 100`;
      return res.status(200).json({ jobs: rows.map(publicJob) });
    }

    if (req.method === "POST") {
      if (!user || user.role !== "employer") return res.status(403).json({ error: "Employer access required" });
      const body = bodyOf(req);
      const title = String(body.title || "").trim().slice(0, 160);
      const company = String(body.company || user.name).trim().slice(0, 160);
      const city = String(body.city || "").trim().slice(0, 100);
      const category = String(body.category || "أخرى").trim().slice(0, 100);
      const salary = String(body.salary || "").trim().slice(0, 120);
      const employmentType = String(body.type || "دوام كامل").trim().slice(0, 80);
      const skills = Array.isArray(body.skills) ? body.skills.map((skill) => String(skill).trim().slice(0, 60)).filter(Boolean).slice(0, 20) : [];
      if (title.length < 2 || company.length < 2 || city.length < 2) return res.status(400).json({ error: "Complete the job title, company, and city" });
      const id = crypto.randomUUID();
      const rows = await sql`INSERT INTO jobs (id, title, company, city, category, salary, employment_type, skills_json, owner_id)
        VALUES (${id}, ${title}, ${company}, ${city}, ${category}, ${salary}, ${employmentType}, ${JSON.stringify(skills)}, ${user.id})
        RETURNING *`;
      return res.status(201).json({ job: publicJob({ ...rows[0], owner_email: user.email }) });
    }

    if (!id) return res.status(400).json({ error: "Job id is required" });

    if (req.method === "DELETE") {
      if (!user) return res.status(401).json({ error: "Sign in is required" });
      const removed = user.role === "admin"
        ? await sql`DELETE FROM jobs WHERE id = ${id} RETURNING id`
        : await sql`DELETE FROM jobs WHERE id = ${id} AND owner_id = ${user.id} RETURNING id`;
      if (!removed.length) return res.status(404).json({ error: "Job not found" });
      return res.status(200).json({ ok: true });
    }

    if (req.method === "PATCH") {
      if (!user || user.role !== "admin") return res.status(403).json({ error: "Administrator access required" });
      const status = bodyOf(req).status === "منشورة" || bodyOf(req).status === "published" ? "published" : "hidden";
      const rows = await sql`UPDATE jobs SET status = ${status} WHERE id = ${id} RETURNING *`;
      if (!rows.length) return res.status(404).json({ error: "Job not found" });
      return res.status(200).json({ job: publicJob(rows[0]) });
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return errorResponse(res, error);
  }
};
