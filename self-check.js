/* Self-check page controller. Everything runs locally; the only request is same-origin rubric-v0.1.json. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), S = window.AAIScore;
  const BASE = "https://aidvalor.github.io/agent-access-index-site/test.html";
  const EXAMPLE = {
    robots: "# Made-up example store (synthetic)\nUser-agent: *\nAllow: /\nDisallow: /cart\nDisallow: /checkout\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n\nSitemap: https://example-store.test/sitemap.xml\n",
    html: '<link rel="canonical" href="https://example-store.test/p/trail-shoe">\n<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Trail shoe","image":"https://example-store.test/shoe.jpg","offers":{"@type":"Offer","price":"89.00","priceCurrency":"USD"}}</script>',
    llms: ""
  };
  const ST = { pass: "Pass", partial: "Partial", fail: "Missing", unknown: "Unknown", none: "Not found" };
  let R = null, cur = null;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const C = id => R.checks.find(c => c.id === id);

  function li(f, withFix) {
    const c = C(f.id);
    return `<li><span class="st ${f.status}">${ST[f.status]}</span><span class="t">${esc(c.label)}<span class="lab">${f.label}</span></span><span class="pts">${f.pts}/${f.max}</span>` +
      (f.detail ? `<span class="d">${esc(f.detail)}</span>` : "") + (withFix && f.status !== "pass" ? `<span class="fix"><b>Fix:</b> ${esc(c.fix)}</span>` : "") + `</li>`;
  }

  function render(res, shared) {
    cur = res;
    $("h1").textContent = res.headline;
    const pa = res.scores.policy_access, ar = res.scores.agent_readiness;
    $("hsub").textContent = shared ? "A shared self-check result. Scores and findings only; the pasted files are not included." :
      `Policy Access ${pa.value} of 100, Agent Readiness ${ar.value} of 100.` + (res.unknownPts ? ` ${res.unknownPts} points were not checked; add more files to score them.` : "");
    $("badge-self").hidden = false;
    $("scores").innerHTML = [pa, ar].map(s => `<div class="sc"><div class="l n">${s.label}</div><div class="v">${s.value}<small> / 100</small></div><div class="l">${s.points} of ${s.max} points</div></div>`).join("");
    $("scores").hidden = false; $("input").hidden = true; $("again").hidden = false; $("edit").hidden = !!shared;
    const top = res.fixes.slice(0, 3);
    $("fixes").innerHTML = top.length ? top.map(f => li(f, true)).join("") : `<li><span class="st pass">Pass</span><span class="t">No missing items in the checks you could run.</span></li>`;
    const unk = res.findings.filter(f => f.status === "unknown");
    $("unk").textContent = unk.length ? `Unchecked: ${unk.map(f => C(f.id).label.toLowerCase()).join("; ")} (${res.unknownPts} points). Shown as Unknown, scored 0.` : "Every check ran on the files provided.";
    $("cbars").innerHTML = `<div class="crow" role="row" style="border-top:0;font-size:12px;color:var(--mut)"><span role="columnheader">Category</span><span role="columnheader">Points earned</span><span role="columnheader" class="pct" style="font-weight:400">Points</span></div>` +
      Object.values(res.categories).map(c => `<div class="crow" role="row"><span role="rowheader">${esc(c.label)}</span><div class="cbar" role="cell" aria-label="${c.pts} of ${c.max}"><span style="width:${(100 * c.pts / c.max).toFixed(1)}%"></span></div><span class="pct" role="cell">${c.pts}<small>/${c.max}</small></span></div>`).join("");
    $("nall").textContent = res.findings.length;
    $("all").innerHTML = res.findings.map(f => li(f, true)).join("");
    $("d-ag").hidden = !res.agents;
    if (res.agents) $("agents").innerHTML = `<table class="ag"><caption class="sr">Effective robots.txt rule for / by agent</caption><thead><tr><th scope="col">Agent</th><th scope="col">Type</th><th scope="col">Homepage</th><th scope="col">Rule from</th></tr></thead><tbody>` +
      res.agents.map(a => `<tr><td>${esc(a.agent)}</td><td>${a.kind === "shopping" ? "Shopping / search (scored)" : "Training (not scored)"}</td><td>${a.root ? "Allowed" : "<b>Blocked</b>"}</td><td>${a.named ? "Its own group" : a.viaStar ? "* group" : "No rule (allowed)"}</td></tr>`).join("") + `</tbody></table>`;
    const code = S.encode(res), url = BASE + "#r=" + code;
    if (!shared) history.replaceState(null, "", "#r=" + code);
    const svg = S.badgeSVG(res);
    $("badge").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    $("badge").alt = `Agent Access self-check badge: Policy ${pa.value}, Ready ${ar.value}. Self-reported, rubric v${res.version}`;
    $("embed").value = `<a href="${url}"><img src="/agent-access-badge.svg" height="22" alt="${$("badge").alt}"></a>`;
    $("results").hidden = false;
    $("live").textContent = res.headline;
    $("h1").focus();
  }

  function run() {
    const robots = $("in-robots").value;
    if (!robots.trim()) { $("err").textContent = "Paste your robots.txt first. It's at your-site/robots.txt."; $("in-robots").setAttribute("aria-invalid", "true"); $("in-robots").focus(); return; }
    $("err").textContent = ""; $("in-robots").removeAttribute("aria-invalid");
    render(S.score(R, { robots, html: $("in-html").value, llms: $("in-llms").value }), false);
  }

  function reset(keep) {
    $("h1").textContent = "What can an AI shopping agent see on your site?";
    $("hsub").textContent = "Paste your robots.txt to get two scores and the fixes that matter most. Nothing you paste leaves this page: no uploads, no network calls, no AI model.";
    for (const id of ["scores", "results", "again", "badge-self"]) $(id).hidden = true;
    $("input").hidden = false;
    if (!keep) for (const id of ["in-robots", "in-html", "in-llms"]) $(id).value = "";
    history.replaceState(null, "", location.pathname);
    $("in-robots").focus();
  }

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = $("embed"), v = t.value; t.value = text; t.select(); document.execCommand("copy"); t.value = v; }
    $("cp-msg").textContent = msg;
  }

  function boot(rubric) {
    R = rubric; $("rv").textContent = "v" + R.version;
    $("go").addEventListener("click", run);
    $("ex").addEventListener("click", () => { $("in-robots").value = EXAMPLE.robots; $("in-html").value = EXAMPLE.html; $("d-html").open = true; run(); });
    $("edit").addEventListener("click", () => reset(true));
    $("new").addEventListener("click", () => reset(false));
    $("cp-link").addEventListener("click", () => copy(BASE + "#r=" + S.encode(cur), "Link copied."));
    $("cp-embed").addEventListener("click", () => copy($("embed").value, "Embed code copied."));
    $("dl").addEventListener("click", () => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([S.badgeSVG(cur)], { type: "image/svg+xml" }));
      a.download = "agent-access-badge.svg"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      $("cp-msg").textContent = "Badge downloaded.";
    });
    $("in-robots").addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) run(); });
    const m = /^#r=(.+)$/.exec(location.hash);
    if (m) { const res = S.decode(R, decodeURIComponent(m[1])); if (res) render(res, true); else $("err").textContent = "That shared link is from a different rubric version or is damaged. Paste your files to score again."; }
  }

  fetch("rubric-v0.1.json").then(r => r.json()).then(boot).catch(() => { $("err").textContent = "Could not load the scoring rubric. Reload the page."; });
})();
