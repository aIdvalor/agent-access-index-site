// Unit tests for scorer.js against synthetic fixtures. Run: node --test scorer.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const S = require("../scorer.js"), R = require("../rubric-v0.1.json");
const fx = n => readFileSync(new URL("fixtures/" + n, import.meta.url), "utf8");
const f = (res, id) => res.findings.find(x => x.id === id);
const agent = (res, a) => res.agents.find(x => x.agent === a);

test("rubric: weights sum to spec and checks match categories", () => {
  const sum = c => R.checks.filter(x => x.cat === c).reduce((s, x) => s + x.max, 0);
  assert.deepEqual(Object.fromEntries(Object.keys(R.categories).map(c => [c, sum(c)])), { access: 40, commerce: 25, usage: 15, docs: 10, bonus: 10 });
  for (const [c, v] of Object.entries(R.categories)) assert.equal(sum(c), v.max);
  assert.equal(R.version, "0.1");
  for (const a of ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "PerplexityBot", "Google-Extended", "Applebot-Extended", "CCBot"])
    assert.ok(R.agents.shopping.concat(R.agents.training).includes(a), a);
});

test("robots.txt is required", () => assert.throws(() => S.score(R, { robots: "  " }), /required/));

test("open fixture: all shopping agents in, training block not penalized", () => {
  const r = S.score(R, { robots: fx("open.robots.txt") });
  assert.equal(f(r, "A1").pts, 24); assert.equal(f(r, "A2").pts, 8); assert.equal(f(r, "A3").pts, 8);
  assert.equal(f(r, "U1").pts, 10); assert.equal(f(r, "U1").label, "Declared");
  assert.equal(agent(r, "GPTBot").root, false); assert.equal(agent(r, "GPTBot").named, true);
  assert.equal(agent(r, "ClaudeBot").viaStar, true);
  assert.equal(f(r, "D1").pts, 4);
  assert.equal(r.scores.policy_access.value, 91); // (40+10)/55
  assert.match(r.headline, /Paste a product page/);
  assert.equal(f(r, "C2").label, "Unknown"); assert.ok(r.unknownPts >= 25);
});

test("blanket fixture: * blocks, named group overrides", () => {
  const r = S.score(R, { robots: fx("blanket.robots.txt") });
  assert.equal(agent(r, "PerplexityBot").root, true);
  assert.equal(agent(r, "ChatGPT-User").root, false);
  assert.equal(f(r, "A1").pts, Math.round(24 / 7)); assert.equal(f(r, "A3").pts, 0);
  assert.equal(r.headline, "Most AI shopping agents are turned away at your robots.txt");
});

test("silent fixture: empty Disallow allows, no AI names", () => {
  const r = S.score(R, { robots: fx("silent.robots.txt") });
  assert.equal(f(r, "A1").pts, 24); assert.equal(f(r, "A2").pts, 0); assert.equal(f(r, "A3").pts, 8);
  assert.equal(f(r, "U1").pts, 0); assert.equal(f(r, "D1").pts, 0);
  assert.equal(r.fixes[0].id, "U1");
});

test("shopping-blocked fixture: case-insensitive tokens, merged groups, Allow /$ wins tie", () => {
  const r = S.score(R, { robots: fx("shopping-blocked.robots.txt") });
  assert.equal(agent(r, "Perplexity-User").root, false);
  assert.equal(agent(r, "ChatGPT-User").root, false);
  assert.equal(agent(r, "Claude-User").root, true); // "/$" (len 2) beats "/" (len 1)
  assert.equal(r.headline, "2 of 7 AI shopping agents are turned away at your robots.txt");
});

test("wildcard fixture: * and $ patterns", () => {
  const p = S.parseRobots(fx("wildcard.robots.txt"));
  const o = S.rulesFor(p, "OAI-SearchBot").rules;
  assert.equal(S.allowed(o, "/"), true);
  assert.equal(S.allowed(o, "/search?q=x"), false);
  assert.equal(S.allowed(o, "/feed.json"), false);
  assert.equal(S.allowed(o, "/feed.jsonl"), true);
  assert.equal(S.allowed(S.rulesFor(p, "ChatGPT-User").rules, "/"), false); // "/*" via *
});

test("product + llms: commerce, docs, usage terms, bonus declared", () => {
  const r = S.score(R, { robots: fx("open.robots.txt"), html: fx("product.html"), llms: fx("llms.txt") });
  for (const id of ["C1", "C2", "C3", "C4", "C5", "C6", "D2", "D3", "D4", "U2"]) assert.equal(f(r, id).status, "pass", id);
  assert.equal(r.categories.commerce.pts, 25);
  assert.equal(f(r, "B1").label, "Declared"); assert.equal(f(r, "B3").pts, 2); assert.equal(f(r, "B4").pts, 0);
  assert.equal(r.scores.policy_access.value, 100);
  assert.equal(r.scores.agent_readiness.value, 100); // 25+10+4 capped
  assert.match(r.headline, /ready for them/);
  assert.equal(r.unknownPts, 0);
});

test("raw JSON-LD input and partial offers", () => {
  const r = S.score(R, { robots: "User-agent: *\nAllow: /", html: '{"@type":"Product","name":"x","offers":{"price":5}}' });
  assert.equal(f(r, "C3").pts, 3); assert.equal(f(r, "C4").pts, 0); assert.equal(f(r, "C6").pts, 1);
  assert.match(r.headline, /tells them little/);
});

test("deterministic, and share link round-trips without inputs", () => {
  const inp = { robots: fx("open.robots.txt"), html: fx("product.html") };
  const a = S.score(R, inp), b = S.score(R, inp);
  assert.deepEqual(a, b);
  const code = S.encode(a);
  assert.ok(!code.includes("Widget") && code.length < 200);
  const d = S.decode(R, code);
  assert.deepEqual(d.scores, a.scores); assert.equal(d.headline, a.headline);
  assert.equal(S.decode(R, code.replace("v0.1", "v9.9")), null);
  assert.equal(S.decode(R, "v0.1~garbage"), null);
  const t = S.decode(R, code.replace(/A1[0-9a-z]+/, "A1zzpo")); assert.equal(t.findings[0].pts, 24); // clamped
});

test("badge SVG shows scores, Self-reported and rubric version, escapes text", () => {
  const svg = S.badgeSVG(S.score(R, { robots: fx("open.robots.txt") }));
  assert.match(svg, /^<svg xmlns/); assert.match(svg, /Self-reported · rubric v0\.1/); assert.match(svg, /Policy 91/);
  assert.doesNotMatch(svg, /<script/);
});
