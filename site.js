/* Count-up, method disclosure, and local /api/check client. No third-party requests. */
(function () {
  "use strict";

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anim = document.querySelector(".pct-anim");
  if (!reduce && document.documentElement.classList.contains("will-count") && anim) {
    let started = false;
    const run = () => {
      if (started) return;
      started = true;
      const start = performance.now();
      const dur = 1000;
      const tick = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        anim.textContent = String(Math.round(88 * eased));
        if (t < 1) requestAnimationFrame(tick);
        else anim.textContent = "88";
      };
      anim.textContent = "0";
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(run);
  }

  const btn = document.getElementById("method-chip");
  const panel = document.getElementById("method-panel");
  if (btn && panel) {
    btn.addEventListener("click", () => {
      const open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      if (open) panel.setAttribute("hidden", "");
      else panel.removeAttribute("hidden");
    });
  }

  const ICO = {
    pass: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#3ef0c0"/><path d="M6 10.5 8.8 13.2 14.2 7.2" fill="none" stroke="#08080a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    partial: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1a9 9 0 0 1 0 18Z" fill="#ffc857"/><circle cx="10" cy="10" r="9" fill="none" stroke="#ffc857" stroke-width="2"/></svg>',
    none: '<svg class="st-ico" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="3" fill="none" stroke="#ff8a8a" stroke-width="2"/><path d="M6 10h8" stroke="#ff8a8a" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  const LABEL = { pass: "Pass", partial: "Partial", none: "None" };
  const GROUP = { training: "Training", search: "Search", shopping: "Shopping / user" };

  const form = document.getElementById("check-form");
  const live = document.getElementById("check-live");
  const out = document.getElementById("result");
  const submit = document.getElementById("check-btn");

  function setLive(msg) { if (live) live.textContent = msg || ""; }

  function render(data) {
    if (!out) return;
    out.hidden = false;
    document.getElementById("result-label").textContent = "Result";
    document.getElementById("result-domain").textContent = data.domain || "";
    const overall = data.overall || "none";
    document.getElementById("result-overall").innerHTML = ICO[overall] + " " + LABEL[overall];
    const dl = document.getElementById("result-groups");
    dl.innerHTML = "";
    for (const key of ["training", "search", "shopping"]) {
      const g = (data.groups && data.groups[key]) || { status: "none", detail: "" };
      const row = document.createElement("div");
      row.className = "group";
      row.innerHTML = "<dt>" + ICO[g.status] + " " + GROUP[key] + "</dt><dd>" + LABEL[g.status] + "</dd>" +
        (g.detail ? "<dd class=\"detail\"></dd>" : "");
      if (g.detail) row.querySelector(".detail").textContent = g.detail;
      dl.appendChild(row);
    }
    const set = document.getElementById("result-set");
    const fix = document.getElementById("result-fix");
    if (overall === "pass") {
      set.hidden = false;
      fix.hidden = true;
      fix.open = false;
    } else {
      set.hidden = true;
      fix.hidden = false;
      fix.open = true;
    }
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const domain = (document.getElementById("domain") || {}).value || "";
      if (submit) submit.disabled = true;
      out.hidden = true;
      setLive("Checking robots.txt…");
      try {
        const res = await fetch("/api/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ domain })
        });
        const data = await res.json().catch(() => null);
        if (!data || !data.ok) {
          setLive((data && data.error) || "Could not check that domain.");
          return;
        }
        render(data);
        setLive("Check complete for " + data.domain + ": " + LABEL[data.overall] + ".");
      } catch (err) {
        setLive("Could not reach the checker. If you are on the static preview, use the example result or the manual self-check.");
      } finally {
        if (submit) submit.disabled = false;
      }
    });
  }
})();
