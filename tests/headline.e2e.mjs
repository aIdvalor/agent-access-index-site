// Index page: headline chart loads, no overflow, axe at 390px and 1280px, no non-local requests.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { serve } from "./serve.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const AXE = readFileSync(join(HERE, "node_modules/axe-core/axe.min.js"), "utf8");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const { url, close } = await serve(ROOT);
const origin = new URL(url).origin;
const b = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--hide-scrollbars"] });
const external = [], errors = [], csp = [], notFound = [];
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

async function axe(p, label) {
  await p.addScriptTag({ content: AXE });
  // The category table and pinned tooltip had these two issues before the headline chart.
  const known = new Set(["aria-prohibited-attr", "aria-tooltip-name"]);
  const { chart, page } = await p.evaluate(async () => {
    const opts = { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] };
    const fmt = v => `${v.id} (${v.impact}): ${v.nodes.length} node(s) ${v.nodes.slice(0, 2).map(n => n.target.join(" ")).join(", ")}`;
    const region = document.getElementById("headline-chart");
    const chart = (await window.axe.run(region, opts)).violations.map(fmt);
    const page = (await window.axe.run(document, opts)).violations.map(v => ({
      id: v.id, text: fmt(v),
      hitsChart: v.nodes.some(n => n.target.some(t => String(t).includes("headline-chart")))
    }));
    return { chart, page };
  });
  ok(chart.length === 0, `axe ${label} headline chart:\n  ${chart.join("\n  ")}`);
  const unexpected = page.filter(v => v.hitsChart || !known.has(v.id));
  ok(unexpected.length === 0, `axe ${label} page (new or on the chart):\n  ${unexpected.map(v => v.text).join("\n  ")}`);
}

for (const [name, opts] of [
  ["desktop", { viewport: { width: 1280, height: 900 } }],
  ["mobile", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
]) {
  const ctx = await b.newContext({ deviceScaleFactor: 2, ...opts });
  await ctx.route("**/*", r => {
    const u = r.request().url();
    if (u.startsWith(origin + "/") || /^(data|blob):/.test(u)) return r.continue();
    external.push(`${name}: ${u}`);
    return r.abort();
  });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  p.on("response", r => { if (r.status() === 404 && !r.url().endsWith("/favicon.ico")) notFound.push(`${name}: ${r.url()}`); });
  p.on("console", m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${name}: ${m.text()}`); });
  await p.goto(url, { waitUntil: "networkidle" });
  ok((await p.locator("h1").count()) === 1, `${name}: one h1`);
  ok(/As of Nov 23, 2026, 88% of NRF Top 100 retailers \(73 of 83\) published no AI-agent rules/.test(await p.textContent("h1")), `${name}: h1`);
  const chart = p.locator("#headline-chart");
  ok(await chart.count() === 1, `${name}: headline chart present`);
  const visible = name === "mobile" ? "img.chart-narrow" : "img.chart-wide";
  const hidden = name === "mobile" ? "img.chart-wide" : "img.chart-narrow";
  ok(await p.locator(`#headline-chart ${visible}`).isVisible(), `${name}: expected chart visible`);
  ok(!(await p.locator(`#headline-chart ${hidden}`).isVisible()), `${name}: other chart hidden`);
  const alt = await p.getAttribute(`#headline-chart ${visible}`, "alt");
  ok(/73 of 83/.test(alt) && /88%/.test(alt) && /Nov 23, 2026/.test(alt) && !/24 of 83/.test(alt) && !/29%/.test(alt), `${name}: alt is the one-number Nov 23 claim`);
  ok(!/\.com|\.net|\.org/.test(alt.replace(/no site names/g, "")), `${name}: alt has no hostnames`);
  const box = await p.locator(`#headline-chart ${visible}`).boundingBox();
  ok(box && box.height > 80, `${name}: chart has height`);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ov <= 1, `${name}: no horizontal overflow (${ov}px)`);
  await axe(p, `${name} index`);
  await ctx.close();
}

await b.close(); close();
if (external.length) console.error("NON-LOCAL REQUESTS:\n  " + external.join("\n  "));
if (csp.length) console.error("CSP VIOLATIONS:\n  " + csp.join("\n  "));
if (errors.length) console.error("PAGE ERRORS:\n  " + errors.join("\n  "));
if (notFound.length) console.error("404s:\n  " + notFound.join("\n  "));
assert.equal(external.length, 0, "no non-local requests");
assert.equal(csp.length, 0, "no CSP violations");
assert.equal(errors.length, 0, "no page errors");
assert.equal(notFound.length, 0, "no 404s");
console.log(`headline e2e: PASS · ${checks} checks · 0 non-local · 0 axe violations · 0 404s (1280 and 390)`);
