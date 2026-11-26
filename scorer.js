/* Agent Access self-check scorer. Pure, deterministic, no network, no model.
   Browser: window.AAIScore. Node: module.exports. Rubric is passed in (rubric-v0.1.json). */
(function (root) {
  "use strict";

  // ---- robots.txt (RFC 9309) ----
  function parseRobots(text) {
    const groups = [], sitemaps = [], signals = [];
    let cur = null, lastUA = false;
    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.split("#", 1)[0].trim();
      const i = line.indexOf(":");
      if (i < 0) continue;
      const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
      if (k === "user-agent") {
        if (!lastUA || !cur) { cur = { agents: [], rules: [] }; groups.push(cur); }
        cur.agents.push(v.toLowerCase()); lastUA = true; continue;
      }
      lastUA = false;
      if ((k === "allow" || k === "disallow") && cur) cur.rules.push({ type: k, path: v });
      else if (k === "sitemap") sitemaps.push(v);
      else if (k === "content-signal") signals.push({ value: v, agents: cur ? cur.agents.slice() : ["*"] });
    }
    return { groups, sitemaps, signals };
  }

  function rulesFor(parsed, agent) {
    const a = agent.toLowerCase();
    let gs = parsed.groups.filter(g => g.agents.includes(a));
    const named = gs.length > 0;
    if (!named) gs = parsed.groups.filter(g => g.agents.includes("*"));
    return { named, viaStar: !named && gs.length > 0, rules: gs.flatMap(g => g.rules) };
  }

  function patternMatches(pattern, path) {
    if (pattern === "") return false;
    let anchored = pattern.endsWith("$"), p = anchored ? pattern.slice(0, -1) : pattern;
    const re = "^" + p.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : "");
    return new RegExp(re).test(path);
  }

  function allowed(rules, path) {
    let best = null;
    for (const r of rules) {
      if (r.type === "disallow" && r.path === "") continue;
      if (!patternMatches(r.path, path)) continue;
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.type === "allow")) best = { len, type: r.type };
    }
    return !best || best.type === "allow";
  }

  // ---- JSON-LD ----
  function jsonldBlocks(input) {
    const s = String(input || "").trim(), out = [], errors = [];
    if (!s) return { present: false, blocks: out, errors };
    const texts = /^[\[{]/.test(s) ? [s] : [...s.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
    for (const t of texts) { try { out.push(JSON.parse(t)); } catch (e) { errors.push(e.message); } }
    return { present: true, found: texts.length, blocks: out, errors };
  }
  function flatten(node, acc) {
    if (Array.isArray(node)) { node.forEach(n => flatten(n, acc)); return acc; }
    if (node && typeof node === "object") {
      acc.push(node);
      if (node["@graph"]) flatten(node["@graph"], acc);
      for (const k of ["mainEntity", "itemListElement", "item", "hasVariant"]) if (node[k]) flatten(node[k], acc);
    }
    return acc;
  }
  const types = n => [].concat(n["@type"] || []).map(t => String(t).replace(/^.*[/:]/, ""));
  const arr = v => v == null ? [] : [].concat(v);

  // ---- scoring ----
  function score(rubric, input) {
    input = input || {};
    const robotsText = String(input.robots || ""), html = String(input.html || ""), llms = String(input.llms || "");
    if (!robotsText.trim()) throw new Error("robots.txt is required");
    const R = parseRobots(robotsText), C = Object.fromEntries(rubric.checks.map(c => [c.id, c]));
    const F = [];
    const add = (id, pts, label, detail, status) => {
      const max = C[id].max; pts = Math.max(0, Math.min(max, pts));
      F.push({ id, cat: C[id].cat, pts, max, label, detail, status: status || (label === "Unknown" ? "unknown" : pts === max ? "pass" : pts > 0 ? "partial" : "fail") });
    };

    // Access
    const agentRows = [];
    for (const [kind, list] of [["shopping", rubric.agents.shopping], ["training", rubric.agents.training]])
      for (const a of list) { const r = rulesFor(R, a); agentRows.push({ agent: a, kind, named: r.named, viaStar: r.viaStar, root: allowed(r.rules, rubric.robots.probe_path), disallows: r.rules.filter(x => x.type === "disallow" && x.path).length }); }
    const shop = agentRows.filter(r => r.kind === "shopping"), ok = shop.filter(r => r.root).length;
    add("A1", Math.round(24 * ok / shop.length), "Observed", `${ok} of ${shop.length} shopping/search agents can reach /.`);
    const allAI = rubric.agents.shopping.concat(rubric.agents.training).map(a => a.toLowerCase());
    const namedAI = R.groups.flatMap(g => g.agents).filter(a => allAI.includes(a));
    add("A2", namedAI.length ? 8 : 0, "Observed", namedAI.length ? `Names ${new Set(namedAI).size} AI agent${new Set(namedAI).size > 1 ? "s" : ""}.` : "No AI agent is named; all inherit the * group.");
    const star = R.groups.filter(g => g.agents.includes("*")).flatMap(g => g.rules);
    const blanket = star.length > 0 && !allowed(star, "/");
    add("A3", blanket ? 0 : 8, "Observed", blanket ? "The * group disallows /." : "No blanket Disallow: / for *.");

    // Usage
    const sig = R.signals.map(s => ({ ...s, prefs: Object.fromEntries(s.value.split(",").map(p => p.split("=").map(x => x.trim().toLowerCase())).filter(p => p.length === 2 && p[0])) })).filter(s => Object.keys(s.prefs).length);
    add("U1", sig.length ? 10 : 0, sig.length ? "Declared" : "Observed", sig.length ? "Content-Signal: " + Object.entries(sig[0].prefs).map(([k, v]) => `${k}=${v}`).join(", ") : "No Content-Signal line in robots.txt.");
    const termsRe = /ai\.txt|tdm-reservation|tdm-policy|<meta[^>]+name=["']?(robots|[a-z-]*bot)["']?[^>]+noai/i;
    const termsHit = [robotsText, html, llms].some(t => termsRe.test(t));
    if (termsHit) add("U2", 5, "Declared", "Usage terms referenced (ai.txt / TDM / noai).");
    else if (!html.trim()) add("U2", 0, "Unknown", "Paste a product page to check page-level usage terms.");
    else add("U2", 0, "Observed", "No ai.txt, TDM reservation or noai meta found.");

    // Commerce
    const J = jsonldBlocks(html);
    if (!J.present) for (const id of ["C1", "C2", "C3", "C4", "C5", "C6"]) add(id, 0, "Unknown", "No product page pasted.");
    else {
      add("C1", J.blocks.length ? 5 : 0, "Observed", J.blocks.length ? `${J.blocks.length} JSON-LD block${J.blocks.length > 1 ? "s" : ""} parsed.` : J.found ? "JSON-LD found but did not parse." : "No JSON-LD block found.");
      const nodes = flatten(J.blocks, []), prods = nodes.filter(n => types(n).some(t => t === "Product" || t === "ProductGroup"));
      const p = prods[0];
      add("C2", p ? 6 : 0, "Observed", p ? `${prods.length} Product node${prods.length > 1 ? "s" : ""}.` : "No Product node.");
      const offers = prods.flatMap(x => arr(x.offers)).flatMap(o => [o].concat(arr(o && o.offers))).filter(o => o && typeof o === "object");
      const hasPrice = offers.some(o => o.price != null || o.lowPrice != null || (o.priceSpecification && arr(o.priceSpecification).some(s => s.price != null)));
      const hasCur = offers.some(o => o.priceCurrency || (o.priceSpecification && arr(o.priceSpecification).some(s => s.priceCurrency)));
      add("C3", hasPrice && hasCur ? 6 : hasPrice || hasCur ? 3 : 0, "Observed", !offers.length ? "No offers." : `Price ${hasPrice ? "yes" : "no"}, currency ${hasCur ? "yes" : "no"}.`);
      const avail = offers.find(o => o.availability);
      add("C4", avail ? 4 : 0, "Observed", avail ? "Availability: " + String(avail.availability).replace(/^.*\//, "") : "No availability.");
      const idKeys = ["gtin", "gtin8", "gtin12", "gtin13", "gtin14", "sku", "mpn"];
      const idk = prods.flatMap(x => idKeys.filter(k => x[k])).concat(offers.flatMap(o => idKeys.filter(k => o[k])));
      add("C5", idk.length ? 2 : 0, "Observed", idk.length ? "Identifier: " + [...new Set(idk)].join(", ") : "No GTIN, SKU or MPN.");
      const have = p ? ["name", "image", "brand"].filter(k => p[k]) : [];
      add("C6", have.length === 3 ? 2 : have.length ? 1 : 0, "Observed", p ? `Has ${have.length ? have.join(", ") : "none of name, image, brand"}.` : "No Product node.");
    }

    // Docs
    add("D1", R.sitemaps.length ? 4 : 0, "Observed", R.sitemaps.length ? `${R.sitemaps.length} Sitemap line${R.sitemaps.length > 1 ? "s" : ""}.` : "No Sitemap line.");
    if (!llms.trim()) { add("D2", 0, "Unknown", "No llms.txt pasted."); add("D3", 0, "Unknown", "No llms.txt pasted."); }
    else {
      const first = llms.split(/\r?\n/).find(l => l.trim());
      add("D2", /^#\s+\S/.test(first || "") ? 2 : 0, "Observed", /^#\s+\S/.test(first || "") ? "Title line found." : "First line is not a # title.");
      const links = (llms.match(/\[[^\]]+\]\([^)\s]+\)/g) || []).length;
      add("D3", links ? 2 : 0, "Observed", links ? `${links} markdown link${links > 1 ? "s" : ""}.` : "No markdown links.");
    }
    if (!html.trim()) add("D4", 0, "Unknown", "No product page pasted.");
    else {
      const canon = /<link[^>]+rel=["']?canonical/i.test(html) || flatten(J.blocks, []).some(n => types(n).includes("Product") && n.url);
      add("D4", canon ? 2 : 0, "Observed", canon ? "Canonical URL found." : "No canonical URL.");
    }

    // Bonus (Declared only)
    const all = [robotsText, html, llms].join("\n");
    for (const c of rubric.checks.filter(c => c.cat === "bonus")) {
      const hit = new RegExp(c.pattern, "i").test(all);
      add(c.id, hit ? c.max : 0, hit ? "Declared" : "Observed", hit ? "Referenced in your files (not fetched or verified)." : "Not referenced.", hit ? "pass" : "none");
    }

    return finalize(rubric, F, agentRows);
  }

  function finalize(rubric, F, agentRows) {
    const cats = {};
    for (const [k, c] of Object.entries(rubric.categories)) cats[k] = { label: c.label, max: c.max, pts: Math.min(c.max, F.filter(f => f.cat === k).reduce((s, f) => s + f.pts, 0)) };
    const sc = {};
    for (const [k, s] of Object.entries(rubric.scores)) {
      const pts = s.categories.reduce((t, c) => t + cats[c].pts, 0);
      sc[k] = { label: s.label, points: pts, max: s.max, value: Math.min(s.cap || s.scale, Math.round(s.scale * pts / s.max)) };
    }
    const unknownPts = F.filter(f => f.status === "unknown").reduce((s, f) => s + f.max, 0);
    const a1 = F.find(f => f.id === "A1"), nShop = rubric.agents.shopping.length;
    const reach = a1 ? Math.round(a1.pts / 24 * nShop) : nShop;
    const commerceUnknown = F.filter(f => f.cat === "commerce").every(f => f.status === "unknown");
    let headline;
    if (reach < nShop / 2) headline = "Most AI shopping agents are turned away at your robots.txt";
    else if (reach < nShop) headline = `${nShop - reach} of ${nShop} AI shopping agents ${nShop - reach === 1 ? "is" : "are"} turned away at your robots.txt`;
    else if (commerceUnknown) headline = "AI shopping agents can get in. Paste a product page to see what they can read";
    else if (sc.agent_readiness.value >= 60) headline = "AI shopping agents can get in, and your product data is ready for them";
    else headline = "AI shopping agents can get in, but your product data tells them little";
    const fixes = F.filter(f => f.cat !== "bonus" && (f.status === "fail" || f.status === "partial")).sort((a, b) => (b.max - b.pts) - (a.max - a.pts) || a.id.localeCompare(b.id));
    return { version: rubric.version, scores: sc, categories: cats, findings: F, agents: agentRows || null, unknownPts, headline, fixes };
  }

  // ---- share encoding (results only, never the pasted inputs) ----
  const ST = { pass: "p", partial: "h", fail: "f", unknown: "u", none: "n" }, TS = Object.fromEntries(Object.entries(ST).map(([k, v]) => [v, k]));
  const LB = { Observed: "o", Declared: "d", Unknown: "u" }, BL = { o: "Observed", d: "Declared", u: "Unknown" };
  function encode(res) { return "v" + res.version + "~" + res.findings.map(f => f.id + f.pts.toString(36) + ST[f.status] + LB[f.label]).join("."); }
  function decode(rubric, s) {
    const m = /^v([\d.]+)~(.+)$/.exec(String(s || ""));
    if (!m || m[1] !== rubric.version) return null;
    const C = Object.fromEntries(rubric.checks.map(c => [c.id, c])), F = [];
    for (const tok of m[2].split(".")) {
      const t = /^([A-Z]\d)([0-9a-z]+)([phfun])([odu])$/.exec(tok);
      if (!t || !C[t[1]]) return null;
      const c = C[t[1]];
      F.push({ id: c.id, cat: c.cat, pts: Math.max(0, Math.min(c.max, parseInt(t[2], 36))), max: c.max, label: BL[t[4]], status: TS[t[3]], detail: "" });
    }
    if (F.length !== rubric.checks.length) return null;
    return finalize(rubric, F, null);
  }

  // ---- badge ----
  function badgeSVG(res) {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const left = "Agent Access", mid = `Policy ${res.scores.policy_access.value} · Ready ${res.scores.agent_readiness.value}`, right = `Self-reported · rubric v${res.version}`;
    const w = s => Math.round(s.length * 6.6 + 16), wl = w(left), wm = w(mid), wr = w(right), W = wl + wm + wr;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="22" role="img" aria-label="${esc(left + ": " + mid + ", " + right)}"><title>${esc(left + ": " + mid + ", " + right)}</title>` +
      `<rect width="${W}" height="22" rx="4" fill="#111"/><rect x="${wl}" width="${wm}" height="22" fill="#4338ca"/><rect x="${wl + wm}" width="${wr}" height="22" rx="4" fill="#e5e5e5"/><rect x="${wl + wm}" width="6" height="22" fill="#e5e5e5"/>` +
      `<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle"><text x="${wl / 2}" y="15" fill="#fff">${esc(left)}</text><text x="${wl + wm / 2}" y="15" fill="#fff" font-weight="bold">${esc(mid)}</text><text x="${wl + wm + wr / 2}" y="15" fill="#111">${esc(right)}</text></g></svg>`;
  }

  const api = { parseRobots, rulesFor, allowed, score, finalize, encode, decode, badgeSVG };
  if (typeof module === "object" && module.exports) module.exports = api; else root.AAIScore = api;
})(typeof self !== "undefined" ? self : this);
