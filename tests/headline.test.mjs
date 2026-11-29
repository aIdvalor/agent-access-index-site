// The headline chart must use the live data.js totals, name no sites, and stay in sync with the page and README.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(ROOT, "data.js"), "utf8").match(/window\.AAI\s*=\s*(\{.*\})\s*;?\s*$/s)[1]);
const T = data.totals;
const pct = (a, b) => Math.round((100 * a) / b);
const someRule = T.robots.disallow_agents + T.robots.disallow_training_only + T.robots.named_allowed;
const notRefused = T.n - T.refused - T.errors;
const noRulesPct = pct(T.no_rules, T.n);
const refusedPct = pct(T.refused, T.n);
const title = `${noRulesPct}% of NRF Top 100 retailers published no AI-agent rules`;

const wide = readFileSync(join(ROOT, "charts/headline.svg"), "utf8");
const narrow = readFileSync(join(ROOT, "charts/headline-narrow.svg"), "utf8");
const index = readFileSync(join(ROOT, "index.html"), "utf8");
const readme = readFileSync(join(ROOT, "README.md"), "utf8");
const decode = s => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const plain = s => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const indexAlts = [...index.matchAll(/id="headline-chart"[\s\S]*?<\/figure>/g)].flatMap(m =>
  [...m[0].matchAll(/\balt="([^"]+)"/g)].map(a => decode(a[1]))
);
const readmeAlt = decode((readme.match(/!\[([\s\S]*?)\]\(charts\/headline\.png\)/) || ["", ""])[1]);

function assertChartClaim(text, label) {
  assert.match(text, new RegExp(`${T.no_rules} of ${T.n}`), label + " 73 of 83");
  assert.match(text, new RegExp(`${noRulesPct}%`));
  assert.match(text, new RegExp(String(someRule)));
  assert.match(text, new RegExp(String(T.robots.named_allowed)));
  assert.match(text, new RegExp(String(T.robots.disallow_training_only)));
  assert.match(text, new RegExp(String(T.robots.disallow_agents)));
  assert.match(text, /Nov 23, 2026/);
  assert.match(text, /NRF Top 100 Retailers 2026/);
  assert.match(text, /no site names/i);
  assert.doesNotMatch(text, new RegExp(`${refusedPct}% refused`));
  assert.doesNotMatch(text, /labeled agent/i);
}

function hosts(text) {
  return text.match(/\b[a-z0-9-]+\.(com|net|org|io|shop|co)\b/gi) || [];
}

test("chart numbers come from the latest data.js snapshot", () => {
  assert.equal(data.run_date, "2026-11-23");
  assert.equal(data.frame, "NRF Top 100 Retailers 2026");
  assert.equal(T.n, 83);
  assert.equal(T.no_rules + someRule, T.n);
  assert.equal(T.refused + T.errors + notRefused, T.n);
  for (const raw of [wide, narrow]) assertChartClaim(plain(raw), "svg");
  assert.equal(indexAlts.length, 2, "wide and narrow alts on the page");
  assert.equal(indexAlts[0], indexAlts[1]);
  assertChartClaim(indexAlts[0], "index alt");
  assertChartClaim(readmeAlt, "readme alt");
  for (const raw of [wide, narrow]) {
    assert.match(raw, new RegExp(`${T.no_rules}  no published rules`));
    assert.match(raw, new RegExp(`${someRule}  some published rule`));
    assert.doesNotMatch(plain(raw), / labeled agent/i);
  }
  // Page and README still state the refusal mix, off the graphic.
  assert.match(index, /24 of 83/);
  assert.match(readme, /24 of 83/);
  assert.match(index, /included in the 83 and excluded from the 24/);
  assert.match(readme, /included in the 83 and excluded from the 24/);
  assert.match(index, /Nov 23, 2026/);
  assert.match(readme, /as of Nov 23, 2026/);
  assert.match(index, /83% → 88%/);
  assert.match(readme, /83% → 88%/);
  assert.doesNotMatch(index, /Series begins Oct 30/);
  assert.match(index, /does not count as a published AI-agent rule/);
});

test("chart, page alt and README alt name no individual sites", () => {
  for (const [name, text] of [["wide", plain(wide)], ["narrow", plain(narrow)], ["index-alt", indexAlts[0]], ["readme-alt", readmeAlt]]) {
    assert.deepEqual(hosts(text), [], `${name} must not contain hostnames`);
    assert.doesNotMatch(text, /\bhttps?:\/\//i);
    assert.doesNotMatch(text, /specialty & electronics|auto, fuel & convenience/i);
  }
});

test("1600px PNG exists and the page wires both SVGs", () => {
  const png = readFileSync(join(ROOT, "charts/headline.png"));
  assert.equal(png.subarray(0, 8).toString("binary"), "\x89PNG\r\n\x1a\n");
  assert.equal(png.readUInt32BE(16), 1600, "PNG width");
  const height = png.readUInt32BE(20);
  assert.ok(height > 200 && height < 700, `PNG height ${height}`);
  assert.ok(existsSync(join(ROOT, "charts/headline.svg")));
  assert.ok(existsSync(join(ROOT, "charts/headline-narrow.svg")));
  assert.match(index, /src="charts\/headline\.svg"/);
  assert.match(index, /src="charts\/headline-narrow\.svg"/);
  assert.match(index, /id="headline-chart"/);
  assert.match(readme, /charts\/headline\.png/);
});
