import assert from "node:assert/strict";
import { classifyRobots, parseRobots, GROUPS } from "../lib/robots-classify.mjs";
import { parseDomain, isPrivateAddress, handleCheck, rateLimit, _resetRateLimit } from "../lib/check.mjs";
import { createServer } from "node:http";

function classifyFixture(text) { return classifyRobots(text); }

// --- parse / classify ---
{
  const none = classifyFixture("User-agent: *\nAllow: /\n");
  assert.equal(none.overall, "none");
  assert.equal(none.published, false);
  assert.equal(none.groups.training.status, "none");
  assert.equal(none.groups.search.status, "none");
  assert.equal(none.groups.shopping.status, "none");
}
{
  const star = classifyFixture("User-agent: *\nDisallow: /\n");
  assert.equal(star.published, true);
  assert.equal(star.overall, "partial");
  assert.equal(star.groups.search.status, "partial");
}
{
  const trainingOnly = classifyFixture(`
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
Disallow: /
`);
  assert.equal(trainingOnly.groups.training.status, "pass");
  assert.equal(trainingOnly.groups.search.status, "none");
  assert.equal(trainingOnly.overall, "partial");
}
{
  const openNamed = classifyFixture(`
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
Allow: /
User-agent: ChatGPT-User
User-agent: Claude-User
User-agent: Perplexity-User
Allow: /
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
Disallow: /
`);
  assert.equal(openNamed.groups.search.status, "pass");
  assert.equal(openNamed.groups.shopping.status, "pass");
  assert.equal(openNamed.groups.training.status, "pass");
  assert.equal(openNamed.overall, "pass");
}
{
  const partialSearch = classifyFixture("User-agent: PerplexityBot\nDisallow: /\n");
  assert.equal(partialSearch.groups.search.status, "partial");
  assert.equal(partialSearch.groups.search.named, 1);
}

// --- Index definition: blanket "* / Disallow: /" is a rule; a partial Disallow for * is not ---
{
  const blanket = classifyFixture("User-agent: *\nDisallow: /\n");
  assert.equal(blanket.published, true);
  assert.equal(blanket.overall, "partial");
  for (const g of ["training", "search", "shopping"]) assert.equal(blanket.groups[g].status, "partial");
  const partialStar = classifyFixture("User-agent: *\nDisallow: /cart\nDisallow: /checkout\n");
  assert.equal(partialStar.published, false);
  assert.equal(partialStar.overall, "none");
}
// --- neutral grading: complete = all named, regardless of allow or disallow ---
{
  const allBlocked = classifyFixture(`
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
User-agent: ChatGPT-User
User-agent: Claude-User
User-agent: Perplexity-User
Disallow: /
`);
  assert.equal(allBlocked.overall, "pass");
  assert.match(allBlocked.groups.shopping.detail, /named, with a rule for \//);
  assert.doesNotMatch(JSON.stringify(allBlocked), /allowed to reach/);
  const namedNoRoot = classifyFixture("User-agent: ChatGPT-User\nUser-agent: Claude-User\nUser-agent: Perplexity-User\nDisallow: /private\n");
  assert.equal(namedNoRoot.groups.shopping.status, "pass");
  assert.doesNotMatch(namedNoRoot.groups.shopping.detail, /rule for \//);
}

// --- validation / SSRF ---
assert.equal(parseDomain("").ok, false);
assert.equal(parseDomain("example.com").ok, true);
assert.equal(parseDomain("example.com").host, "example.com");
assert.equal(parseDomain("https://Example.COM/path?q=1").host, "example.com");
assert.equal(parseDomain("http://user:pass@example.com").ok, false);
assert.equal(parseDomain("file://example.com").ok, false);
assert.equal(parseDomain("127.0.0.1").ok, false);
assert.equal(parseDomain("localhost").ok, false);
assert.equal(parseDomain("localhost.localdomain").ok, false);
assert.equal(parseDomain("foo.local").ok, false);
assert.equal(parseDomain("metadata.google.internal").ok, false);
assert.equal(parseDomain("example.com:8080").ok, false);
assert.equal(parseDomain("[::1]").ok, false);
assert.ok(isPrivateAddress("127.0.0.1"));
assert.ok(isPrivateAddress("10.0.0.5"));
assert.ok(isPrivateAddress("192.168.1.1"));
assert.ok(isPrivateAddress("172.16.9.1"));
assert.ok(isPrivateAddress("169.254.169.254"));
assert.ok(isPrivateAddress("::1"));
assert.ok(isPrivateAddress("fc00::1"));
assert.ok(isPrivateAddress("fe80::1"));
assert.equal(isPrivateAddress("1.1.1.1"), false);
assert.equal(isPrivateAddress("8.8.8.8"), false);

// lookup to a private IP must be rejected without fetching
{
  let fetched = false;
  const r = await handleCheck({
    domain: "example.com",
    clientIp: "test-ssrf",
    lookupFn: async () => [{ address: "127.0.0.1", family: 4 }],
    fetchFn: async () => { fetched = true; return new Response("User-agent: *\nAllow: /"); }
  });
  assert.equal(r.httpStatus, 400);
  assert.equal(r.body.ok, false);
  assert.equal(fetched, false);
}

// happy path with mock DNS + fetch
{
  const robots = `User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /\n`;
  const r = await handleCheck({
    domain: "example.com",
    clientIp: "test-ok",
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async (url, opts) => {
      assert.equal(new URL(url).pathname, "/robots.txt");
      assert.equal(opts.redirect, "manual");
      return new Response(robots, { status: 200, headers: { "content-type": "text/plain" } });
    }
  });
  assert.equal(r.httpStatus, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.domain, "example.com");
  assert.equal(r.body.groups.training.status, "partial");
  assert.equal(r.body.groups.search.status, "none");
}

// redirect to private host is blocked
{
  const r = await handleCheck({
    domain: "example.com",
    clientIp: "test-redir",
    lookupFn: async (host) => {
      if (host === "example.com") return [{ address: "93.184.216.34", family: 4 }];
      return [{ address: "127.0.0.1", family: 4 }];
    },
    fetchFn: async (url) => {
      if (new URL(url).hostname === "example.com") {
        return new Response("", { status: 302, headers: { location: "https://localhost/robots.txt" } });
      }
      throw new Error("should not fetch localhost");
    }
  });
  assert.equal(r.body.ok, false);
}

// 404 → none
{
  const r = await handleCheck({
    domain: "example.com",
    clientIp: "test-404",
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async () => new Response("not found", { status: 404 })
  });
  assert.equal(r.httpStatus, 200);
  assert.equal(r.body.overall, "none");
  assert.equal(r.body.missing, true);
}

// rate limit
{
  _resetRateLimit();
  let last;
  for (let i = 0; i < 9; i++) {
    last = await handleCheck({
      domain: "not a domain!!!",
      clientIp: "rate-ip",
      now: 1_000
    });
  }
  assert.equal(last.httpStatus, 429);
}


// error codes the front end maps to plain copy
{
  _resetRateLimit();
  const lk = async () => [{ address: "93.184.216.34", family: 4 }];
  const bad = await handleCheck({ domain: "127.0.0.1", clientIp: "c1" });
  assert.equal(bad.body.code, "invalid");
  const blocked = await handleCheck({ domain: "example.com", clientIp: "c2", lookupFn: lk, fetchFn: async () => new Response("no", { status: 403 }) });
  assert.equal(blocked.body.code, "blocked");
  const priv = await handleCheck({ domain: "example.com", clientIp: "c3", lookupFn: async () => [{ address: "10.0.0.5", family: 4 }], fetchFn: async () => new Response("x") });
  assert.equal(priv.body.code, "invalid");
  const slow = await handleCheck({ domain: "example.com", clientIp: "c4", lookupFn: lk, timeoutMs: 30,
    fetchFn: (u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(Object.assign(new Error("a"), { name: "AbortError" })))) });
  assert.equal(slow.body.code, "timeout");
  _resetRateLimit();
  let rl;
  for (let i = 0; i < 9; i++) rl = await handleCheck({ domain: "x", clientIp: "c5", now: 5_000 });
  assert.equal(rl.body.code, "rate_limited");
  _resetRateLimit();
  const noPort = await handleCheck({ domain: "example.com:8080", clientIp: "c6" });
  assert.equal(noPort.body.code, "invalid");
}

// handler: CORS allow-list and POST-only
{
  const { default: handler } = await import("../api/check.js");
  const mk = (method, origin, body) => {
    const headers = {};
    const res = { statusCode: 200, setHeader(k, v) { headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } };
    const req = { method, headers: origin ? { origin } : {}, body, socket: { remoteAddress: "9.9.9.9" } };
    return { req, res, headers };
  };
  _resetRateLimit();
  let t = mk("OPTIONS", "https://aidvalor.github.io"); await handler(t.req, t.res);
  assert.equal(t.res.statusCode, 204);
  assert.equal(t.headers["access-control-allow-origin"], "https://aidvalor.github.io");
  t = mk("OPTIONS", "http://localhost:4173"); await handler(t.req, t.res);
  assert.equal(t.headers["access-control-allow-origin"], "http://localhost:4173");
  t = mk("POST", "https://evil.example", { domain: "example.com" }); await handler(t.req, t.res);
  assert.equal(t.res.statusCode, 403);
  assert.equal(t.headers["access-control-allow-origin"], undefined);
  t = mk("GET", "https://aidvalor.github.io"); await handler(t.req, t.res);
  assert.equal(t.res.statusCode, 405);
  t = mk("POST", "https://aidvalor.github.io", { domain: "127.0.0.1" }); await handler(t.req, t.res);
  assert.equal(t.res.statusCode, 400);
  assert.equal(JSON.parse(t.res.body).code, "invalid");
}

// groups lists stay as documented
assert.deepEqual(GROUPS.training, ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended"]);
assert.ok(parseRobots("User-agent: *\nDisallow: /\n").groups.length === 1);

console.log("api-check.test.mjs: ok");
