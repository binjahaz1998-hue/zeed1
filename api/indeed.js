const API_HOST = "indeed12.p.rapidapi.com";
const API_URL = "https://" + API_HOST + "/jobs/search";

function findJobs(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object" || depth > 3) return [];
  for (const key of ["jobs", "results", "job_results", "jobResults", "hits", "data", "items"]) {
    const found = findJobs(value[key], depth + 1);
    if (found.length) return found;
  }
  return [];
}

function normalize(job) {
  return {
    id: job.id || job.job_id || job.jobkey || job.jobKey || null,
    title: job.title || job.job_title || job.jobTitle || job.position || "",
    company: job.company || job.company_name || job.companyName || job.employer || "",
    location: job.location || job.formatted_location || job.location_name || job.city || "",
    salary: job.salary || job.salary_text || job.salary_range || "",
    description: job.description || job.job_description || job.summary || job.snippet || "",
    url: job.url || job.link || job.job_url || job.job_link || job.apply_url || "",
    date: job.date || job.posted_at || job.posted || job.formatted_date || ""
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) return res.status(503).json({ error: "Indeed API key is not configured" });

  const query = String(req.query.query || "").trim().slice(0, 100);
  const location = String(req.query.location || "Saudi Arabia").trim().slice(0, 80);
  if (!query) return res.status(400).json({ error: "Search query is required" });

  const params = new URLSearchParams({ query, location, page_id: "1", fromage: "14", radius: "50", locality: "sa" });
  try {
    const upstream = await fetch(API_URL + "?" + params.toString(), {
      headers: { "X-RapidAPI-Key": apiKey, "X-RapidAPI-Host": API_HOST, Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    if (!upstream.ok) {
      const status = upstream.status === 429 ? 429 : 502;
      return res.status(status).json({ error: status === 429 ? "Indeed search limit reached" : "Indeed search is temporarily unavailable" });
    }
    const payload = await upstream.json();
    const jobs = findJobs(payload).slice(0, 30).map(normalize);
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({ jobs });
  } catch {
    return res.status(502).json({ error: "Indeed search is temporarily unavailable" });
  }
};
