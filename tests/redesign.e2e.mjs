import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import { start } from "../scripts/dev-server.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const axeSource = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "node_modules/axe-core/axe.min.js"), "utf8");

const { url, close } = await start(0);
const origin = new URL(url).origin;
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const external = [], errors = [], csp = [];
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await ctx.route("**/*", route => {
    const u = route.request().url();
    if (u.startsWith(origin + "/") || u.startsWith("data:") || u.startsWith("blob:")) return route.continue();
    external.push(`${route.request().method()} ${u}`);
    return route.abort("blockedbyclient");
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
  await page.goto(url, { waitUntil: "networkidle" });

  ok(await page.locator("a.skip").count() === 1, "skip link");
  ok(await page.locator("header, main, footer, nav").count() >= 4, "landmarks");
  ok((await page.locator(".pct-final").textContent()).trim() === "88", "88 ships in the HTML");
  ok(/73 of 83/.test(await page.locator(".lede").textContent()), "denominator in hero");
  ok(/24 of 83/.test(await page.locator("#finding-title").textContent()), "finding denominator");
  const name = await page.getAttribute("#method-chip", "aria-label");
  ok(name && /method:\s*how this was measured/i.test(name) && name.includes("Snapshot Nov 23, 2026"), "method button name");

  await page.click("#method-chip");
  ok((await page.getAttribute("#method-chip", "aria-expanded")) === "true", "method expands");
  ok(await page.isVisible("#method-panel"), "method panel visible");

  await page.click("#example-wrap summary");
  ok(await page.locator("#example-wrap .overall").isVisible(), "example result");

  await page.addScriptTag({ content: axeSource });
  const axe = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
    return {
      violations: r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })),
      passes: r.passes.length
    };
  });
  if (axe.violations.length) {
    console.error("axe violations", JSON.stringify(axe.violations, null, 2));
  }
  ok(axe.violations.length === 0, "axe wcag2aa has no violations");

  // 320px overflow
  await page.setViewportSize({ width: 320, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  ok(!overflow, "no horizontal overflow at 320px");

  // 200% zoom on a desktop viewport (WCAG 1.4.4). Reflow at 320px is tested above.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
  const hero = await page.locator(".lede").boundingBox();
  ok(hero && hero.width > 40 && hero.height > 10, "lede remains visible at 200% zoom");
  const clipped = await page.evaluate(() => {
    const el = document.querySelector(".lede");
    const r = el.getBoundingClientRect();
    return r.right > document.documentElement.clientWidth + 4 && el.scrollWidth > el.clientWidth + 4;
  });
  ok(!clipped, "lede is not clipped at 200% zoom");
  await page.evaluate(() => { document.documentElement.style.zoom = ""; });

  // live checker against local fixture via intercepted API? The form posts to same origin /api/check
  // which would try to fetch example.com (server-side). That's fine and not a browser network leak.
  // Check aria-live exists.
  ok(await page.locator("#check-live[aria-live]").count() === 1, "aria-live on checker");

  ok(external.length === 0, "no external browser requests: " + external.join("; "));
  ok(errors.length === 0, "no page errors: " + errors.join("; "));
  ok(csp.length === 0, "no CSP violations: " + csp.join("; "));

  console.log(JSON.stringify({ ok: true, checks, axePasses: axe.passes, axeViolations: axe.violations.length, external: external.length }));
  await ctx.close();
} finally {
  await browser.close();
  close();
}
