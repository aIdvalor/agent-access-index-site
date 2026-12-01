/* Agent Access Index page script: method chip, tooltips, waffle reveal, robots.txt checker client.
   The only network call is the checker POST to CHECK_ENDPOINT. No third-party requests. */
(function () {
  "use strict";

  /* Production checker: separate Vercel project (agent-access-checker), CORS-locked to this site. Local dev uses /api/check via scripts/dev-server.mjs.
     "/api/check" works with scripts/dev-server.mjs. If unreachable, the page falls back to the manual self-check. */
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const CHECK_ENDPOINT = LOCAL ? "/api/check" : "https://agent-access-checker.vercel.app/api/check";
  const CLIENT_TIMEOUT_MS = 15000;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);

  /* ---------- method chip ---------- */
  const btn = $("method-chip");
  const panel = $("method-panel");
  if (btn && panel) {
    btn.addEventListener("click", () => {
      const open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      if (open) panel.setAttribute("hidden", "");
      else panel.removeAttribute("hidden");
    });
  }

  /* ---------- waffle reveal (once, on scroll into view) ---------- */
  const waffles = document.querySelectorAll(".waffle");
  if (waffles.length) {
    if (document.documentElement.classList.contains("js-anim") && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
        });
      }, { threshold: 0.25 });
      waffles.forEach((w) => io.observe(w));
    } else {
      waffles.forEach((w) => w.classList.add("in"));
    }
  }

  /* ---------- tooltips: hover, keyboard focus, tap; Escape closes ---------- */
  let current = null, locked = false, hideTimer = null;
  const tipEl = (t) => $(t.getAttribute("data-tip"));
  function place(trigger, tip) {
    const r = trigger.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    tip.style.left = "0px"; tip.style.top = "0px";
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = r.left + r.width / 2 - tw / 2;
    left = Math.max(16, Math.min(left, vw - tw - 16));
    let top = r.bottom + 8;
    if (top + th > window.innerHeight - 8 && r.top - th - 8 > 8) top = r.top - th - 8;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }
  function show(trigger) {
    clearTimeout(hideTimer);
    if (current && current !== trigger) hide();
    const tip = tipEl(trigger);
    if (!tip) return;
    current = trigger;
    place(trigger, tip);
    tip.classList.add("on");
  }
  function hide() {
    clearTimeout(hideTimer);
    if (!current) return;
    const tip = tipEl(current);
    if (tip) tip.classList.remove("on");
    current = null; locked = false;
  }
  function hideSoon() { clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (!locked) hide(); }, 120); }
  document.querySelectorAll("[data-tip]").forEach((t) => {
    t.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") show(t); });
    t.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hideSoon(); });
    t.addEventListener("focus", () => show(t));
    t.addEventListener("blur", () => hide());
    t.addEventListener("click", () => {
      if (current === t && locked) { hide(); return; }
      show(t); locked = true;
    });
    const tip = tipEl(t);
    if (tip && !tip.__bound) {
      tip.__bound = true;
      tip.addEventListener("pointerenter", () => clearTimeout(hideTimer));
      tip.addEventListener("pointerleave", () => hideSoon());
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  document.addEventListener("pointerdown", (e) => {
    if (!current) return;
    if (e.target.closest("[data-tip]") || e.target.closest(".tip")) return;
    hide();
  });
  window.addEventListener("scroll", () => { if (current) place(current, tipEl(current)); }, { passive: true });
  window.addEventListener("resize", () => hide());

  /* ---------- checker ---------- */
  const ICO = {
    pass: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#3ef0c0"/><path d="M6 10.5 8.8 13.2 14.2 7.2" fill="none" stroke="#08080a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    partial: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1a9 9 0 0 1 0 18Z" fill="#ffc857"/><circle cx="10" cy="10" r="9" fill="none" stroke="#ffc857" stroke-width="2"/></svg>',
    none: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="3" fill="none" stroke="#ff8a8a" stroke-width="2"/><path d="M6 10h8" stroke="#ff8a8a" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  const LABEL = { pass: "Complete", partial: "Partial", none: "Not named" };
  const GROUP = { training: "Training", search: "Search", shopping: "Shopping / user" };
  const NOTE = {
    pass: "Every AI-agent group is named in this robots.txt.",
    partial: "Some AI-agent groups are named, or covered by a blanket block for all bots. Others are not.",
    none: "No AI-agent rules in this robots.txt: no AI bot is named and there is no blanket block."
  };
  const MANUAL = '<a href="test.html">manual self-check</a>';

  const form = $("check-form");
  const input = $("domain");
  const live = $("check-live");
  const out = $("result");
  const submit = $("check-btn");
  const EMPTY_MSG = "Type a domain like example.com and press Enter. A full web address works too.";

  /* Accept a bare domain or a pasted URL: strip scheme, credentials, www., port, path, query. */
  function normalizeDomain(raw) {
    let s = String(raw || "").trim().toLowerCase();
    if (!s) return { error: "empty" };
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    s = s.split(/[\/?#]/)[0];
    s = s.replace(/^[^@]*@/, "").replace(/:\d*$/, "").replace(/\.$/, "").replace(/^www\./, "");
    if (!s || s.length > 253 || /\s/.test(s)) return { error: "invalid" };
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)) return { error: "invalid" };
    if (/^\d+$/.test(s.split(".").pop())) return { error: "invalid" };
    return { host: s };
  }

  function setMsg(state, html) {
    live.setAttribute("data-state", state);
    live.innerHTML = html;
    if (input) {
      if (state === "invalid") input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function render(data) {
    out.hidden = false;
    $("result-label").textContent = "Result";
    $("result-domain").textContent = data.domain || "";
    const overall = LABEL[data.overall] ? data.overall : "none";
    const ov = $("result-overall");
    ov.innerHTML = ICO[overall] + " " + LABEL[overall];
    ov.classList.remove("pulse");
    void ov.offsetWidth;
    if (!reduce) ov.classList.add("pulse");
    $("result-note").textContent = data.missing
      ? "No robots.txt was found on this site, so it has no AI-agent rules. A robots.txt goes at the site root."
      : NOTE[overall];
    const dl = $("result-groups");
    dl.innerHTML = "";
    for (const key of ["training", "search", "shopping"]) {
      const g = (data.groups && data.groups[key]) || { status: "none", detail: "" };
      const st = LABEL[g.status] ? g.status : "none";
      const row = document.createElement("div");
      row.className = "group";
      row.innerHTML = "<dt>" + ICO[st] + " " + GROUP[key] + "</dt><dd>" + LABEL[st] + "</dd>" + (g.detail ? '<dd class="detail"></dd>' : "");
      if (g.detail) row.querySelector(".detail").textContent = g.detail;
      dl.appendChild(row);
    }
    const set = $("result-set"), fix = $("result-fix");
    if (overall === "pass") { set.hidden = false; fix.hidden = true; fix.open = false; }
    else { set.hidden = true; fix.hidden = false; fix.open = true; }
    out.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
    out.focus({ preventScroll: true });
  }

  function failMessage(code, host) {
    const d = "<b>" + esc(host) + "</b>";
    switch (code) {
      case "timeout": return ["timeout", d + " took too long to answer, so we could not read its robots.txt (we waited about 5 seconds). This is not a verdict on the site. Try again, or use the " + MANUAL + "."];
      case "blocked": return ["blocked", d + " did not let our checker read its robots.txt. Some sites block automated requests. This is not a verdict on the site. Paste the file into the " + MANUAL + " instead."];
      case "rate_limited": return ["rate", "That is a lot of checks in a short time. Please wait a minute and try again."];
      case "invalid": return ["invalid", "That does not look like a public website domain. Try something like example.com."];
      case "unreachable": return ["unreachable", "We could not reach " + d + ". Check the spelling or try again later. You can also use the " + MANUAL + "."];
      default: return ["unavailable", "Live check unavailable right now. Try the " + MANUAL + ". It runs in your browser."];
    }
  }

  function reset() {
    out.hidden = true;
    setMsg("empty", EMPTY_MSG);
    if (input) { input.value = ""; input.focus(); }
  }

  if (form && input) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const n = normalizeDomain(input.value);
      if (n.error === "empty") { out.hidden = true; setMsg("invalid", "Enter a domain to check, like example.com."); input.focus(); return; }
      if (n.error) { out.hidden = true; setMsg("invalid", "That does not look like a domain. Try something like example.com."); input.focus(); return; }
      input.value = n.host;
      submit.disabled = true;
      out.hidden = true;
      setMsg("loading", "Reading the public robots.txt for <b>" + esc(n.host) + "</b>. This usually takes a few seconds.");
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), CLIENT_TIMEOUT_MS);
      try {
        const res = await fetch(CHECK_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ domain: n.host }),
          signal: ac.signal
        });
        const data = await res.json().catch(() => null);
        if (data && data.ok) {
          setMsg("done", "Result for <b>" + esc(data.domain) + "</b>: " + (LABEL[data.overall] || "Not named") + ".");
          render(data);
        } else if (data && data.code) {
          const [state, html] = failMessage(data.code, n.host);
          setMsg(state, html);
        } else {
          const [state, html] = failMessage("unavailable", n.host);
          setMsg(state, html);
        }
      } catch (err) {
        const [state, html] = failMessage("unavailable", n.host);
        setMsg(state, html);
      } finally {
        clearTimeout(timer);
        submit.disabled = false;
      }
    });
    input.addEventListener("input", () => {
      if (live.getAttribute("data-state") === "invalid") setMsg("empty", EMPTY_MSG);
    });
  }
  const again = $("check-again");
  if (again) again.addEventListener("click", reset);

  /* Hero CTA: jump to the checker and focus the input. */
  const cta = $("hero-cta");
  if (cta && input) {
    cta.addEventListener("click", (e) => {
      e.preventDefault();
      const sec = $("check");
      sec.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      input.focus({ preventScroll: true });
      history.replaceState(null, "", "#check");
    });
  }
})();
