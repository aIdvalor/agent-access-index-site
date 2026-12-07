# Agent Access Index

A category-level index of how retail and commerce sites treat AI agents. Logged-out weekly check of public policy files. Latest snapshot, Dec 7, 2026: n=83 sites from the NRF Top 100 Retailers 2026 (also checked on six earlier dates, Oct 31–Dec 6).

**Finding (as of Dec 7, 2026):** 82% of NRF Top 100 retailers (68 of 83) publish no AI-agent rules in robots.txt. 34% refused a labeled agent (28 of 83). The 6 timeouts and network errors are included in the 83 and excluded from the 28: they are not refusals. 49 of 83 were not refused. Refused means HTTP 403 or 429, or a bot-challenge page; cause not established. Versus Nov 23, this is a snapshot comparison 14 days apart: one run on one network, not a trend. On the 47 retail sites readable both times, the no-rules count is unchanged (37 of 47). Five sites started refusing; all five had been errors on Nov 23. One site left the refused set because it was unreadable on Dec 7.

![68 of 83 sites in the NRF Top 100 Retailers 2026 (82%) had no published AI-agent rules as of Dec 7, 2026. 15 of 83 had some published rule (9 named agents allowed, 4 disallow training crawlers only, 2 disallow agents or *). Source: Agent Access Index · NRF Top 100 Retailers 2026 · n=83 · as of Dec 7, 2026. Logged-out public pages only. Category aggregates; no site names.](charts/headline.png)

The headline chart is drawn from the latest snapshot in `data.js` (run date 2026-12-07) and shows one number, with its denominator. Rebuild with `python3 scripts/headline-chart.py` and `node scripts/render-headline.mjs`.

Dashboard: https://aidvalor.github.io/agent-access-index-site/

**Agent Shelf:** when an AI assistant with web search answered 20 headphone-shopping prompts (Nov 16–18, 2026; 58 of 60 calls), store pages got 18.3% of the cited links (116 of 634) and review and media sites got 57.6%. Stores are shown by type only; brands in aggregate only. The dashboard replays one recorded answer, link by link. It is a recording: the page calls no model and loads nothing from other sites.

Full site-level report: [request access](https://docs.google.com/forms/d/e/1FAIpQLScYukIjtdoUHKAbPR_PF6Rcn-_-QXFUb2s7fFT-fSTxp5CREQ/viewform?usp=header)

Related: [DNR Agent](https://github.com/aIdvalor/dnr-agent) — governed “delivered but not received” resolution agent (synthetic evals). Live demo: https://aidvalor.github.io/dnr-agent/demo/

Tests (local, no network): `cd tests && npm install && npm test` serves the site, drives every control, and fails on any non-local request or CSP violation.
