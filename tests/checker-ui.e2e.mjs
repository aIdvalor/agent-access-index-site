/* Front-end checker states, tooltips and mobile layout. Mocks /api/check in the browser; no live fetches. */
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { start } from "../scripts/dev-server.mjs";

const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const { url, close } = await start(0);
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

const groups = (t, s, h) => ({
  training: { status: t, detail: "Training detail." },
  search: { status: s, detail: "Search detail." },
  shopping: { status: h, detail: "Shopping detail." }
});
const MOCK = {
  pass: { status: 200, body: { ok: true, domain: "example.com", overall: "pass", groups: groups("pass", "pass", "pass") } },
  partial: { status: 200, body: { ok: true, domain: "example.com", overall: "partial", groups: groups("none", "partial", "pass") } },
  none: { status: 200, body: { ok: true, domain: "example.com", overall: "none", groups: groups("none", "none", "none") } },
  norobots: { status: 200, body: { ok: true, domain: "example.com", overall: "none", missing: true, groups: groups("none", "none", "none") } },
  timeout: { status: 504, body: { ok: false, code: "timeout", error: "x" } },
  blocked: { status: 502, body: { ok: false, code: "blocked", error: "x" } },
  rate: { status: 429, body: { ok: false, code: "rate_limited", error: "x" } },
  unreachable: { status: 502, body: { ok: false, code: "unreachable", error: "x" } },
  unavailable: { status: 404, body: "<html>not found</html>", raw: true }
};

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  let lastBody = null, lastUrl = null;
  let mode = "pass";
  await page.route("**/api/check", async (route) => {
    lastUrl = route.request().url(); lastBody = route.request().postData();
    if (mode === "abort") return route.abort();
    const m = MOCK[mode];
    await route.fulfill({ status: m.status, contentType: m.raw ? "text/html" : "application/json", body: m.raw ? m.body : JSON.stringify(m.body) });
  });
  await page.goto(url, { waitUntil: "networkidle" });

  ok((await page.locator(".pct").innerText()).replace(/\s/g, "") === "88%", "hero ships 88% in HTML");
  const html = await (await page.request.get(url)).text();
  ok(!/Dec 2|35%.*69|niches under/.test(html.replace(/refusal rate moved from 35% to 29%/, "")), "no stale copy");
  ok(/December 2026/.test(html), "December 2026 present");

  // hero CTA focuses input
  await page.click("#hero-cta");
  ok(await page.evaluate(() => document.activeElement.id) === "domain", "CTA focuses input");

  const submitWith = async (v, m) => { mode = m; await page.fill("#domain", v); await page.press("#domain", "Enter"); };
  // invalid + empty
  await page.fill("#domain", ""); await page.press("#domain", "Enter");
  ok(/Enter a domain/.test(await page.textContent("#check-live")), "empty submit message");
  await submitWith("not a domain", "pass");
  ok((await page.getAttribute("#domain", "aria-invalid")) === "true" && /does not look like a domain/.test(await page.textContent("#check-live")), "inline invalid");
  ok(!(await page.isVisible("#result")), "no result on invalid");

  // normalization + POST body (domain not in the URL)
  await submitWith("https://www.Example.com/shop?x=1", "pass");
  await page.waitForSelector("#result:not([hidden])");
  ok(JSON.parse(lastBody).domain === "example.com", "normalized bare domain in POST body");
  ok(!/example/.test(lastUrl), "domain not in the request URL");
  ok(/Complete/.test(await page.textContent("#result-overall")), "pass verdict");
  ok(!(await page.isVisible("#result-fix")) && await page.isVisible("#result-set"), "pass shows set line");
  for (const m of ["partial", "none", "norobots"]) {
    await submitWith("example.com", m);
    await page.waitForFunction((x) => document.querySelector("#result-note").textContent.includes(x), { partial: "Some AI-agent groups are named", none: "No AI-agent rules in this robots.txt", norobots: "No robots.txt was found" }[m]);
    ok(await page.isVisible("#result-fix"), m + " shows fix");
  }
  ok(/No robots.txt was found/.test(await page.textContent("#result-note")), "no robots.txt copy");

  // Check another
  await page.click("#check-again");
  ok(!(await page.isVisible("#result")) && (await page.inputValue("#domain")) === "" && await page.evaluate(() => document.activeElement.id) === "domain", "check another resets and focuses");

  const expect = { timeout: /took too long/, blocked: /did not let our checker/, rate: /wait a minute/, unreachable: /could not reach/, unavailable: /Live check unavailable/, abort: /Live check unavailable/ };
  for (const [m, re] of Object.entries(expect)) {
    await submitWith("example.com", m);
    await page.waitForFunction(() => document.querySelector("#check-live").getAttribute("data-state") !== "loading");
    ok(re.test(await page.textContent("#check-live")), "state " + m);
    ok(!(await page.isVisible("#result")), "no result for " + m);
  }
  ok(!/exception|error code|fatal|failed/i.test(await page.textContent("#check-live")), "no scary words");

  // tooltips: hover, focus, Escape, aria
  await page.evaluate(() => window.scrollTo(0, 0));
  const term = page.locator("#finding-title .term").first();
  await term.scrollIntoViewIfNeeded();
  await term.hover();
  await page.waitForTimeout(250);
  ok(await page.locator("#tip-refused.on").count() === 1, "hover opens tip");
  ok((await term.getAttribute("aria-describedby")) === "tip-refused", "aria-describedby");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  ok(await page.locator("#tip-refused.on").count() === 0, "Escape closes");
  await page.mouse.move(5, 5);
  await page.keyboard.press("Tab");
  await page.locator("#finding-title .term").first().focus();
  ok(await page.locator("#tip-refused.on").count() === 1, "focus opens tip");
  await page.locator(".seg-refused").focus();
  ok(await page.locator("#tip-seg-refused.on").count() === 1, "waffle segment focus opens count tooltip");
  ok(await page.locator("#tip-refused.on").count() === 0, "only one tip at a time");

  // waffle squares: same size
  const sizes = await page.evaluate(() => {
    const a = document.querySelector(".waffle:not(.waffle-err) rect").getBoundingClientRect().width;
    const b = document.querySelector(".waffle-err rect").getBoundingClientRect().width;
    return [a, b];
  });
  ok(Math.abs(sizes[0] - sizes[1]) < 0.5, "error squares match main squares: " + sizes);
  ok(await page.locator(".waffle:not(.waffle-err) rect").count() === 69 && await page.locator(".waffle-err rect").count() === 14, "24+45+14 squares");

  // mobile layout
  for (const w of [360, 375]) {
    const m = await browser.newContext({ viewport: { width: w, height: 800 }, hasTouch: true, isMobile: true });
    const p = await m.newPage();
    await p.goto(url, { waitUntil: "networkidle" });
    const r = await p.evaluate(() => {
      const bar = document.querySelector(".bar").getBoundingClientRect();
      const nav = document.querySelectorAll("nav a");
      const tops = new Set([...nav].map(a => Math.round(a.getBoundingClientRect().top)));
      const chip = document.querySelector(".method-btn").getBoundingClientRect();
      const chipRight = chip.right;
      const small = [...document.querySelectorAll("nav a, button, .info, summary, input, .cta")].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5 && !e.classList.contains("term")).map(e => e.className || e.tagName);
      return { barH: bar.height, rows: tops.size, chipRight, vw: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth + 1, small, pos: getComputedStyle(document.querySelector(".bar")).position };
    });
    ok(r.rows === 1 && r.pos === "sticky" && r.barH <= 60, `nav one row sticky at ${w}: ${JSON.stringify(r)}`);
    ok(!r.overflow && r.chipRight <= r.vw - 8, `chip fits at ${w}`);
    ok(r.small.length === 0, `tap targets >=44 at ${w}: ${r.small}`);
    const f = await p.evaluate(() => { const i = document.querySelector("#domain").getBoundingClientRect(), b = document.querySelector("#check-btn").getBoundingClientRect(); return b.top >= i.bottom - 1 && Math.abs(b.width - i.width) < 2; });
    ok(f, `input and button stack at ${w}`);
    await m.close();
  }
  console.log(JSON.stringify({ ok: true, checks }));
} finally { await browser.close(); close(); }
