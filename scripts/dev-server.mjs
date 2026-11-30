/* Local preview: static files plus POST /api/check. Do not use this to deploy. */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import handler from "../api/check.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mp4": "video/mp4"
};

function nodeRes(res) {
  return {
    statusCode: 200,
    headers: {},
    setHeader(k, v) { res.setHeader(k, v); this.headers[k] = v; },
    end(body) { res.statusCode = this.statusCode; res.end(body); }
  };
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/check") {
      const wrapped = nodeRes(res);
      try {
        await handler(req, wrapped);
      } catch (err) {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, error: "Server error." }));
        }
      }
      return;
    }
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(normalize(ROOT))) { res.writeHead(403); return res.end(); }
    try {
      const b = await readFile(f);
      res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
      res.end(b);
    } catch {
      res.writeHead(404); res.end("not found");
    }
  });
}

export function start(port = Number(process.env.PORT) || 4173, host = "127.0.0.1") {
  const srv = createServer();
  return new Promise((ok) => srv.listen(port, host, () => {
    const addr = srv.address();
    ok({ url: `http://${addr.address}:${addr.port}/`, close: () => srv.close(), port: addr.port });
  }));
}

const isCli = process.argv[1] && process.argv[1].endsWith("dev-server.mjs");
if (isCli) {
  start().then(({ url }) => {
    console.log(`AAI redesign-v2 local preview: ${url}`);
    console.log("POST /api/check is available. Nothing is deployed.");
  });
}
