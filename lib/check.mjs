/* Domain check: validate input, block private IPs and SSRF, fetch ONLY /robots.txt, classify.
   No model, no storage of domains or results. Rate limit is in-memory only. */

import { classifyRobots } from "./robots-classify.mjs";
import { isIP } from "node:net";

const TIMEOUT_MS = 5000;
const MAX_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 8;
const buckets = new Map();

const BLOCKED_HOST_RE = /(?:^|\.)(localhost|local|localdomain|internal|invalid|onion|lan)$/i;
const BLOCKED_EXACT = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google",
  "metadata",
  "kubernetes",
  "ip6-localhost",
  "ip6-loopback"
]);

export function _resetRateLimit() { buckets.clear(); }

function pruneBuckets(now) {
  for (const [k, v] of buckets) if (now - v.start >= RATE_WINDOW_MS) buckets.delete(k);
}

export function rateLimit(ip, now = Date.now()) {
  const key = ip || "unknown";
  pruneBuckets(now);
  let b = buckets.get(key);
  if (!b || now - b.start >= RATE_WINDOW_MS) {
    b = { start: now, count: 0 };
    buckets.set(key, b);
  }
  b.count++;
  return b.count <= RATE_MAX;
}

function ipv4Octets(ip) {
  const m = String(ip).match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return m.slice(1).map(n => Number(n));
}

export function isPrivateAddress(addr) {
  if (!addr) return true;
  const v = isIP(addr);
  if (v === 4) {
    const [a, b] = ipv4Octets(addr) || [0, 0];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / reserved
    if (a === 255) return true;
    return false;
  }
  if (v === 6) {
    const s = addr.toLowerCase();
    if (s === "::1" || s === "::" || s === "0:0:0:0:0:0:0:1") return true;
    if (s.startsWith("fe80:") || s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb")) return true;
    if (s.startsWith("fc") || s.startsWith("fd")) return true;
    if (s.startsWith("::ffff:")) {
      const mapped = s.split("::ffff:")[1];
      if (mapped && isPrivateAddress(mapped)) return true;
    }
    return false;
  }
  return true;
}

export function parseDomain(input) {
  const raw = String(input || "").trim();
  if (!raw) return { ok: false, error: "Enter a domain." };
  if (raw.length > 253) return { ok: false, error: "That domain is too long." };
  if (/[\s\\\\]/.test(raw)) return { ok: false, error: "Enter a domain only, like example.com." };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) {
    return { ok: false, error: "Only http or https domains are allowed." };
  }
  let host, port, protocol;
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
    host = u.hostname;
    port = u.port;
    protocol = u.protocol;
    if (u.username || u.password) return { ok: false, error: "Enter a domain only, like example.com." };
  } catch {
    return { ok: false, error: "Enter a valid domain, like example.com." };
  }
  if (protocol && protocol !== "http:" && protocol !== "https:") {
    return { ok: false, error: "Only http or https domains are allowed." };
  }
  if (port && port !== "80" && port !== "443") {
    return { ok: false, error: "Only default ports are allowed." };
  }
  host = host.replace(/\.$/, "").toLowerCase();
  if (!host) return { ok: false, error: "Enter a valid domain, like example.com." };
  if (host.startsWith("[") || isIP(host)) return { ok: false, error: "IP addresses are not allowed." };
  if (BLOCKED_EXACT.has(host) || BLOCKED_HOST_RE.test(host) || host.split(".").includes("localhost")) {
    return { ok: false, error: "That host is not allowed." };
  }
  if (!host.includes(".")) return { ok: false, error: "Enter a valid domain, like example.com." };
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(host)) {
    // allow punycode xn--
    if (!/^(xn--[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(host) && !/^[a-z0-9.-]+$/.test(host)) {
      return { ok: false, error: "Enter a valid domain, like example.com." };
    }
    if (!/^[a-z0-9.-]+$/i.test(host)) return { ok: false, error: "Enter a valid domain, like example.com." };
  }
  return { ok: true, host };
}

async function resolvePublic(host, lookupFn) {
  const lookup = lookupFn || (await import("node:dns/promises")).default.lookup;
  let records;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw Object.assign(new Error("Could not resolve that domain."), { status: 400, code: "dns" });
  }
  const list = Array.isArray(records) ? records : [records];
  if (!list.length) throw Object.assign(new Error("Could not resolve that domain."), { status: 400, code: "dns" });
  for (const r of list) {
    const addr = r.address || r;
    if (isPrivateAddress(addr)) {
      throw Object.assign(new Error("That host is not allowed."), { status: 400, code: "ssrf" });
    }
  }
  return list;
}

async function fetchRobots(host, { fetchFn, lookupFn, timeoutMs }) {
  const fetchImpl = fetchFn || fetch;
  let url = `https://${host}/robots.txt`;
  let redirects = 0;
  const deadline = Date.now() + (timeoutMs || TIMEOUT_MS);

  while (true) {
    const left = deadline - Date.now();
    if (left <= 0) throw Object.assign(new Error("The request timed out."), { status: 504, code: "timeout" });
    await resolvePublic(new URL(url).hostname, lookupFn);
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), left);
    let res;
    try {
      res = await fetchImpl(url, {
        method: "GET",
        redirect: "manual",
        signal: ac.signal,
        headers: {
          "User-Agent": "AgentAccessIndex-Checker/1.0 (+https://aidvalor.github.io/agent-access-index-site/; robots.txt only)",
          "Accept": "text/plain,*/*;q=0.1"
        }
      });
    } catch (err) {
      if (err && (err.name === "AbortError" || err.code === "timeout")) {
        throw Object.assign(new Error("The request timed out."), { status: 504, code: "timeout" });
      }
      // HTTPS failed? try HTTP once at the start only
      if (url.startsWith("https://") && redirects === 0 && !String(err && err.code).includes("ssrf")) {
        url = `http://${host}/robots.txt`;
        continue;
      }
      throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "fetch" });
    } finally {
      clearTimeout(t);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || redirects >= MAX_REDIRECTS) {
        throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "redirect" });
      }
      let next;
      try { next = new URL(loc, url); } catch {
        throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "redirect" });
      }
      if (next.protocol !== "https:" && next.protocol !== "http:") {
        throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "redirect" });
      }
      if (next.username || next.password) {
        throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "redirect" });
      }
      const path = next.pathname || "/";
      if (!(path === "/robots.txt" || path.endsWith("/robots.txt"))) {
        throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "redirect" });
      }
      if (next.port && next.port !== "80" && next.port !== "443" && next.port !== "") {
        throw Object.assign(new Error("That host is not allowed."), { status: 400, code: "ssrf" });
      }
      url = next.href;
      redirects++;
      continue;
    }

    if (res.status === 404) {
      return { status: 404, text: "", missing: true };
    }
    if (res.status < 200 || res.status >= 300) {
      throw Object.assign(new Error("Could not fetch robots.txt."), { status: 502, code: "http", httpStatus: res.status });
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      throw Object.assign(new Error("robots.txt was too large."), { status: 502, code: "size" });
    }
    return { status: res.status, text: buf.toString("utf8"), missing: false };
  }
}

export async function handleCheck({ domain, clientIp, fetchFn, lookupFn, now, timeoutMs } = {}) {
  if (!rateLimit(clientIp, now)) {
    return { httpStatus: 429, body: { ok: false, code: "rate_limited", error: "Too many checks. Try again in a minute." } };
  }
  const parsed = parseDomain(domain);
  if (!parsed.ok) return { httpStatus: 400, body: { ok: false, code: "invalid", error: parsed.error } };

  try {
    const fetched = await fetchRobots(parsed.host, { fetchFn, lookupFn, timeoutMs });
    if (fetched.missing) {
      return {
        httpStatus: 200,
        body: {
          ok: true,
          domain: parsed.host,
          overall: "none",
          published: false,
          missing: true,
          groups: {
            training: { status: "none", named: 0, total: 4, detail: "No robots.txt was found." },
            search: { status: "none", named: 0, total: 3, detail: "No robots.txt was found." },
            shopping: { status: "none", named: 0, total: 3, detail: "No robots.txt was found." }
          },
          message: "No robots.txt was found, so there are no published AI-agent rules."
        }
      };
    }
    const result = classifyRobots(fetched.text);
    return {
      httpStatus: 200,
      body: {
        ok: true,
        domain: parsed.host,
        overall: result.overall,
        published: result.published,
        missing: false,
        groups: {
          training: { status: result.groups.training.status, named: result.groups.training.named, total: result.groups.training.total, detail: result.groups.training.detail },
          search: { status: result.groups.search.status, named: result.groups.search.named, total: result.groups.search.total, detail: result.groups.search.detail },
          shopping: { status: result.groups.shopping.status, named: result.groups.shopping.named, total: result.groups.shopping.total, detail: result.groups.shopping.detail }
        }
      }
    };
  } catch (err) {
    const status = err && err.status ? err.status : 502;
    const msg = (err && err.message) || "Could not fetch robots.txt.";
    let code = "unreachable";
    if (err && err.code === "timeout") code = "timeout";
    else if (err && err.code === "http" && [401, 403, 429].includes(err.httpStatus)) code = "blocked";
    else if (err && (err.code === "ssrf" || err.code === "dns")) code = "invalid";
    return { httpStatus: status, body: { ok: false, code, error: msg } };
  }
}
