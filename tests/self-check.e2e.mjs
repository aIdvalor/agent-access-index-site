// Self-check page: no-network guard, axe accessibility scan, mobile/desktop layout and screenshots.
// Run: node self-check.e2e.mjs   (OUT defaults to /workspace/portfolio/screenshots-aai)
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const OUT = process.env.OUT || "/workspace/portfolio/screenshots-aai"; mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(join(HERE, "node_modules/axe-core/axe.min.js"), "utf8");
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"] });
const external = [], errors = [], csp = [], notFound = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

async function axe(p, label) {
  await p.addScriptTag({ content: AXE });
  const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations.map(v => `${v.id} (${v.impact}): ${v.nodes.length} node(s) ${v.nodes.slice(0, 2).map(n => n.target.join(" ")).join(", ")}`));
  ok(r.length === 0, `axe ${label}:\n  ${r.join("\n  ")}`);
}

for (const [name, opts] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["mobile", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, acceptDownloads: true, ...opts });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await ctx.route("**/*", r => { const u = r.request().url(); if (u.startsWith(origin + "/") || /^(data|blob):/.test(u)) return r.continue(); external.push(`${name}: ${u}`); return r.abort(); });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  p.on("response", r => { if (r.status() === 404 && !r.url().endsWith("/favicon.ico")) notFound.push(r.url()); });
  p.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await p.goto(url + "test.html", { waitUntil: "networkidle" });
  ok((await p.locator("h1").count()) === 1, "one h1");
  ok(/Free for the first 3 sites\./.test(await p.textContent("#h-fb + section")), "audit copy says first 3 sites");
  await axe(p, `${name} empty`);
  await p.screenshot({ path: `${OUT}/self-check-${name}-empty.png`, fullPage: name === "desktop" });

  // validation
  await p.click("#go");
  ok(/Paste your robots.txt/.test(await p.textContent("#err")), "required robots error");
  ok(await p.evaluate(() => document.activeElement.id === "in-robots"), "focus to robots field");

  // example run
  await p.click("#ex"); await p.waitForSelector("#results:not([hidden])");
  const h1 = await p.textContent("#h1");
  ok(/AI shopping agent/.test(h1), "result headline");
  ok(await p.evaluate(() => document.activeElement.id === "h1"), "focus moves to result headline");
  ok(!(await p.isHidden("#badge-self")), "Self-reported marker visible");
  ok(/Self-reported/.test(decodeURIComponent(await p.getAttribute("#badge", "src"))), "badge says Self-reported");
  ok(/rubric v0\.1/.test(await p.getAttribute("#badge", "alt")), "badge alt has version");
  ok(/^#r=v0\.1~/.test(await p.evaluate(() => location.hash)), "result in hash");
  ok(!(await p.evaluate(() => location.hash)).includes("example-store"), "hash carries no pasted content");
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ov <= 0, `${name}: no horizontal overflow (${ov}px)`);
  await axe(p, `${name} results`);
  await p.screenshot({ path: `${OUT}/self-check-${name}-result.png`, fullPage: name === "desktop" });
  if (name === "mobile") { await p.locator("#h-fix").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/self-check-mobile-fixes.png` }); }

  // disclosure + share
  await p.click("#d-ag summary"); ok((await p.locator("table.ag tbody tr").count()) === 18, "agent table has 18 agents");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#dl")]);
  ok(dl.suggestedFilename() === "agent-access-badge.svg", "badge download");
  await p.click("#cp-embed"); await p.waitForFunction(() => /copied/.test(document.getElementById("cp-msg").textContent), null, { timeout: 3000 }).catch(() => {}); ok(/copied/.test(await p.textContent("#cp-msg")), "embed copy");
  if (name === "desktop") {
    await p.locator("#h-sh").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/self-check-desktop-share.png` });
    // shared link opens result view without inputs
    const hash = await p.evaluate(() => location.hash);
    const q = await ctx.newPage(); q.on("pageerror", e => errors.push(`shared: ${e.message}`));
    await q.goto(url + "test.html" + hash, { waitUntil: "networkidle" });
    ok((await q.textContent("#h1")) === h1, "shared link shows same headline");
    ok(await q.isHidden("#edit"), "shared view hides edit");
    await q.goto(url + "test.html?bad#r=v9.9~x", { waitUntil: "networkidle" });
    ok(/different rubric version/.test(await q.textContent("#err")), "bad link handled");
    // start over
    await p.click("#new"); ok(!(await p.isHidden("#input")) && (await p.inputValue("#in-robots")) === "", "start over clears");
    // index links to self-check
    await p.goto(url, { waitUntil: "networkidle" });
    ok((await p.locator('.inav a[href="test.html"]').count()) === 1, "index nav links to test.html");
  }
  await ctx.close();
}
await b.close(); close();
ok(external.length === 0, "external requests:\n" + external.join("\n"));
ok(csp.length === 0, "CSP violations:\n" + csp.join("\n"));
ok(errors.length === 0, "page errors:\n" + errors.join("\n"));
ok(notFound.length === 0, "404s:\n" + notFound.join("\n"));
console.log(`self-check e2e: ${checks} checks passed. Screenshots in ${OUT}`);
