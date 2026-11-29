// Render the 1600px headline PNG (and a 390px preview) from the hand-made SVGs.
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { createRequire } from "module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require(join(ROOT, "tests/node_modules/playwright-core/index.js"));
} catch {
  pw = await import("playwright-core");
}
const { chromium: cr } = pw.chromium ? pw : { chromium };

const chrome = process.env.CHROME || "/usr/bin/google-chrome";
const b = await (cr || chromium).launch({ executablePath: chrome, args: ["--no-sandbox", "--hide-scrollbars"] });

async function shot(svgPath, outPath, width) {
  const svg = readFileSync(svgPath, "utf8");
  const m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  if (!m) throw new Error("no viewBox in " + svgPath);
  const [, w, h] = m;
  const scale = width / Number(w);
  const pxW = width, pxH = Math.round(Number(h) * scale);
  const html = `<!doctype html><html><head><style>html,body{margin:0;background:#fff}</style></head><body>${svg}</body></html>`;
  const ctx = await b.newContext({ viewport: { width: pxW, height: pxH }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.setContent(html, { waitUntil: "load" });
  await p.locator("svg").waitFor();
  await p.locator("svg").screenshot({ path: outPath, type: "png" });
  await ctx.close();
  console.log(outPath, pxW, "x", pxH);
}

await shot(join(ROOT, "charts/headline.svg"), join(ROOT, "charts/headline.png"), 1600);
await shot(join(ROOT, "charts/headline-narrow.svg"), "/tmp/headline-narrow.png", 390);
await b.close();
