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
  ok(/73 of the 83 NRF Top 100 retailers we checked have no AI-agent rules in their robots\.txt/.test(await page.locator(".lede").textContent()), "denominator in hero");
  ok(/24 of 83/.test(await page.locator("#finding-title").textContent()), "finding denominator");
  const chipText = (await page.locator("#method-chip").textContent()).replace(/\s+/g, " ").trim();
  ok(chipText.replace(/\s*·\s*/g, " · ") === "Nov 23, 2026 snapshot · 83 retailers · How we measured", "chip label: " + chipText);
  ok((await page.getAttribute("#method-chip", "aria-controls")) === "method-panel", "chip aria-controls");
  ok(!/well-known|llms|n=|UCP/i.test(await page.locator(".hero").textContent()), "no jargon in hero");
  ok((await page.locator("#main .scroll-cue svg").evaluate(e => getComputedStyle(e).animationIterationCount)) !== "infinite", "chevron stops");
  ok((await page.locator("nav[aria-label=Page] a:nth-child(2)").textContent()).trim() === "Check site", "nav label");
  ok(/AI-agent rules: a robots\.txt entry that names an AI bot \(like GPTBot\) or blocks all bots/.test(await page.locator("#tip-rules").textContent()), "rules tooltip");
  ok(/403 or 429 or a bot-check page/.test(await page.locator("#tip-refused").textContent()), "refused tooltip");
  ok(await page.locator("button.term[aria-describedby]").count() >= 3, "tooltip triggers are buttons with aria-describedby");
  ok(await page.locator("#tips .tip[role=tooltip]").count() >= 5 && await page.locator("[id^=tip-step]").count() === 0, "step tooltips removed");
  ok(!/dropping off the menu|storefront/.test(await page.locator("main").textContent()), "unsupported context claim gone");
  ok(/We don.t save or publish your domain or result\. Our hosting provider may keep standard request logs\./.test(await page.locator(".check-sub").textContent()), "privacy line");
  ok(!/Brand names identify/.test(await page.locator("main").textContent()), "brand line removed");
  ok(!/\b(82%|68 of 83|34%|28 of 83)\b/.test(await page.content()), "no held Nov 30 figures");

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

  // tooltips at 360px never clip
  await page.setViewportSize({ width: 360, height: 800 });
  for (const sel of ["button.term[data-tip=tip-rules]", "button.term[data-tip=tip-refused]", "button.info"]) {
    await page.locator(sel).first().scrollIntoViewIfNeeded();
    await page.locator(sel).first().click();
    const r = await page.evaluate((t) => { const el = document.getElementById(document.querySelector(t).dataset.tip); const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, on: el.classList.contains("on") }; }, sel);
    ok(r.on && r.l >= 0 && r.r <= 360, "tooltip within viewport " + sel + " " + JSON.stringify(r));
    await page.keyboard.press("Escape");
    ok(!(await page.evaluate(() => !!document.querySelector(".tip.on"))), "Escape closes " + sel);
  }
  const navw = await page.$$eval("nav[aria-label=Page] a", as => as.map(a => { const r = a.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  ok(navw.every(([w, h]) => w >= 44 && h >= 44), "nav targets >= 44px at 360: " + JSON.stringify(navw));
  await page.click("#hero-cta");
  await page.waitForTimeout(200);
  const ib = await page.evaluate(() => { const r = document.getElementById("domain").getBoundingClientRect(); return { t: r.top, b: r.bottom, h: innerHeight, focused: document.activeElement.id }; });
  ok(ib.focused === "domain" && ib.t >= 72 && ib.b <= ib.h, "input fully visible after CTA " + JSON.stringify(ib));
  ok(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) >= 72), "scroll-padding-top >= 72");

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
  ok(await page.locator("#check-live[role=status]").count() === 1, "aria-live on checker");

  ok(external.length === 0, "no external browser requests: " + external.join("; "));
  ok(errors.length === 0, "no page errors: " + errors.join("; "));
  ok(csp.length === 0, "no CSP violations: " + csp.join("; "));

  console.log(JSON.stringify({ ok: true, checks, axePasses: axe.passes, axeViolations: axe.violations.length, external: external.length }));
  await ctx.close();
} finally {
  await browser.close();
  close();
}
