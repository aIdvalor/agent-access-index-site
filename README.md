# Agent Access Index

A category-level index of how retail and commerce sites treat AI agents. Logged-out weekly check of public policy files. Latest snapshot, Nov 23, 2026: n=83 sites from the NRF Top 100 Retailers 2026 (also checked on four earlier dates, Oct 31–Nov 16).

**Finding (as of Nov 23, 2026):** 88% of NRF Top 100 retailers (73 of 83) published no AI-agent rules in robots.txt. 29% refused a labeled agent (24 of 83). The 14 timeouts and network errors are included in the 83 and excluded from the 24: they are not refusals. 45 of 83 were not refused. Refused means HTTP 403 or 429, or a bot-challenge page; cause not established. The same 83 sites were also checked on four earlier dates (Oct 31–Nov 16); those rates moved (no-rules 83% → 88%, refusal 35% → 29%).

![73 of 83 sites in the NRF Top 100 Retailers 2026 (88%) had no published AI-agent rules as of Nov 23, 2026. 10 of 83 had some published rule (6 named agents allowed, 2 disallow training crawlers only, 2 disallow agents or *). Source: Agent Access Index · NRF Top 100 Retailers 2026 · n=83 · as of Nov 23, 2026. Logged-out public pages only. Category aggregates; no site names.](charts/headline.png)

The headline chart is drawn from the latest snapshot in `data.js` (run date 2026-11-23) and shows one number, with its denominator. Rebuild with `python3 scripts/headline-chart.py` and `node scripts/render-headline.mjs`.

Dashboard: https://aidvalor.github.io/agent-access-index-site/

**Agent Shelf:** when an AI assistant with web search answered 20 headphone-shopping prompts (Nov 16–18, 2026; 58 of 60 calls), store pages got 18.3% of the cited links (116 of 634) and review and media sites got 57.6%. Stores are shown by type only; brands in aggregate only. The dashboard replays one recorded answer, link by link. It is a recording: the page calls no model and loads nothing from other sites.

Full site-level report: [request access](https://docs.google.com/forms/d/e/1FAIpQLScYukIjtdoUHKAbPR_PF6Rcn-_-QXFUb2s7fFT-fSTxp5CREQ/viewform?usp=header)

Related: [DNR Agent](https://github.com/aIdvalor/dnr-agent) — governed “delivered but not received” resolution agent (synthetic evals). Live demo: https://aidvalor.github.io/dnr-agent/demo/

Tests (local, no network): `cd tests && npm install && npm test` serves the site, drives every control, and fails on any non-local request or CSP violation.
