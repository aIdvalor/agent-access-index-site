/* Deterministic robots.txt classification for the Agent Access Index checker.
   No network, no model, no storage. RFC 9309 longest-match rules. */

export const GROUPS = {
  training: ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended"],
  search: ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"],
  shopping: ["ChatGPT-User", "Claude-User", "Perplexity-User"]
};

export const GROUP_LABELS = {
  training: "Training",
  search: "Search",
  shopping: "Shopping / user"
};

export function parseRobots(text) {
  const groups = [], sitemaps = [];
  let cur = null, lastUA = false;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.split("#", 1)[0].trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === "user-agent") {
      if (!lastUA || !cur) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(v.toLowerCase());
      lastUA = true;
      continue;
    }
    lastUA = false;
    if ((k === "allow" || k === "disallow") && cur) cur.rules.push({ type: k, path: v });
    else if (k === "sitemap") sitemaps.push(v);
  }
  return { groups, sitemaps };
}

function patternMatches(pattern, path) {
  if (pattern === "") return false;
  const anchored = pattern.endsWith("$");
  const p = anchored ? pattern.slice(0, -1) : pattern;
  const re = "^" + p.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : "");
  return new RegExp(re).test(path);
}

export function allowed(rules, path) {
  let best = null;
  for (const r of rules) {
    if (r.type === "disallow" && r.path === "") continue;
    if (!patternMatches(r.path, path)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.type === "allow")) best = { len, type: r.type };
  }
  return !best || best.type === "allow";
}

export function rulesFor(parsed, agent) {
  const a = String(agent).toLowerCase();
  let gs = parsed.groups.filter(g => g.agents.includes(a));
  const named = gs.length > 0;
  if (!named) gs = parsed.groups.filter(g => g.agents.includes("*"));
  return { named, viaStar: !named && gs.length > 0, rules: gs.flatMap(g => g.rules) };
}

/** A Disallow for * with a non-empty path is a published AI-agent rule (Index definition). */
export function starDisallow(parsed) {
  for (const g of parsed.groups) {
    if (!g.agents.includes("*")) continue;
    if (g.rules.some(r => r.type === "disallow" && r.path)) return true;
  }
  return false;
}

function classifyGroup(parsed, agents, kind) {
  const rows = agents.map(agent => {
    const r = rulesFor(parsed, agent);
    const root = allowed(r.rules, "/");
    return { agent, named: r.named, viaStar: r.viaStar, allowed: root };
  });
  const named = rows.filter(r => r.named).length;
  const namedAllowed = rows.filter(r => r.named && r.allowed).length;
  const n = agents.length;
  let status, detail;
  if (kind === "training") {
    if (named === n) {
      status = "pass";
      detail = `All ${n} training crawlers are named with an explicit allow or disallow.`;
    } else if (named > 0) {
      status = "partial";
      detail = `${named} of ${n} training crawlers are named.`;
    } else {
      status = "none";
      detail = "No named rules for training crawlers.";
    }
  } else {
    const label = kind === "search" ? "search" : "shopping/user";
    if (named === n && namedAllowed === n) {
      status = "pass";
      detail = `All ${n} ${label} agents are named and allowed to reach /.`;
    } else if (named > 0) {
      status = "partial";
      detail = `${named} of ${n} ${label} agents are named; ${namedAllowed} of those are allowed at /.`;
    } else if (starDisallow(parsed)) {
      status = "partial";
      detail = `No named ${label} agents; a Disallow for * applies as a catch-all.`;
    } else {
      status = "none";
      detail = `No named rules for ${label} agents.`;
    }
  }
  return { status, named, total: n, allowed: namedAllowed, detail, agents: rows };
}

export function classifyRobots(text) {
  const parsed = parseRobots(text);
  const groups = {
    training: classifyGroup(parsed, GROUPS.training, "training"),
    search: classifyGroup(parsed, GROUPS.search, "search"),
    shopping: classifyGroup(parsed, GROUPS.shopping, "shopping")
  };
  const namedAny = Object.values(groups).some(g => g.named > 0);
  const published = namedAny || starDisallow(parsed);
  const statuses = Object.values(groups).map(g => g.status);
  let overall;
  if (statuses.every(s => s === "pass")) overall = "pass";
  else if (!published && statuses.every(s => s === "none")) overall = "none";
  else overall = "partial";
  return {
    overall,
    published,
    groups,
    definition: "Published AI-agent rules means robots.txt names AI agents or crawlers (allow or disallow), or has a Disallow group for *."
  };
}
