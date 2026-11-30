/* Vercel serverless function: POST { domain } and fetch only that host's /robots.txt.
   No model. No storage of the domain or the result. In-memory rate limit only.
   Deploying this needs an explicit yes. Local testing uses scripts/dev-server.mjs. */
import { handleCheck } from "../lib/check.mjs";

function clientIp(req) {
  const xf = req.headers["x-forwarded-for"] || req.headers["X-Forwarded-For"];
  if (typeof xf === "string" && xf.trim()) return xf.split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

async function readBody(req) {
  if (req.body != null && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body || "{}"); } catch { return null; }
  }
  if (Buffer.isBuffer(req.body)) {
    try { return JSON.parse(req.body.toString("utf8") || "{}"); } catch { return null; }
  }
  if (typeof req[Symbol.asyncIterator] !== "function") return {};
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return null; }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: "POST only." }));
  }
  const body = await readBody(req);
  if (body == null) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: "Send JSON with a domain." }));
  }
  const result = await handleCheck({
    domain: body.domain,
    clientIp: clientIp(req)
  });
  res.statusCode = result.httpStatus;
  res.end(JSON.stringify(result.body));
}

export const config = { api: { bodyParser: true } };
