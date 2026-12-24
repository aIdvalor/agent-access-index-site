# Agent Access Index

**The problem:** AI assistants are already shopping for real people—like a personal shopper walking into America's biggest stores on your behalf. You'd assume top retailers had decided whether they want that business. Our Dec 21, 2026 check of 83 of the largest U.S. retailers tells a drier story: **82% left no written AI policy on the door at all—yet 37% still turned a polite, labeled AI shopper away at the entrance.**

**The analogy:** It's a **main-street flagship with no sign in the window**, where a third of the time a bouncer still stops you on the sidewalk anyway. Nobody knows the house rules until they get shown the door.

**What this is & why it's exciting:** AI commerce is the next real distribution shift in retail, and right now most major brands are flying blind at their own front door. **Agent Access Index** gives executives, investors, and builders an honest scorecard of how big retail actually treats AI visitors—and lets any store check what its own front door says in seconds.

![Replay of one recorded shopping question on the dashboard's Agent Shelf: the answer fills in, and each cited link appears by site type only (review site, brand's own site, store). Product and brand names are replaced with descriptions. A recording; the page calls no model.](assets/try-index-shelf.gif)

**[Watch the replay on the dashboard](https://aidvalor.github.io/agent-access-index-site/)**

A category-level index of how retail and commerce sites treat AI agents. Logged-out weekly check of public policy files. Latest snapshot, Dec 21, 2026: n=83 sites from the NRF Top 100 Retailers 2026 (also checked on 7 earlier dates, Oct 31 to Dec 7, 2026).

**Finding (as of Dec 21, 2026):** 82% of NRF Top 100 retailers (68 of 83) published no AI-agent rules in robots.txt. 37% refused a labeled agent (31 of 83). The 6 timeouts and network errors are included in the 83 and excluded from the 31: they are not refusals. 46 of 83 were not refused. Refused means HTTP 403 or 429, or a bot-challenge page; cause not established. The same 83 sites were also checked on 7 earlier dates (Oct 31 to Dec 7, 2026); latest vs Dec 7, 2026: no-rules 82% → 82%, refusal 34% → 37%.

![68 of 83 sites in the NRF Top 100 Retailers 2026 (82%) had no published AI-agent rules as of Dec 21, 2026. 15 of 83 had some published rule (9 named agents allowed, 4 disallow training crawlers only, 2 disallow agents or *). Source: Agent Access Index · NRF Top 100 Retailers 2026 · n=83 · as of Dec 21, 2026. Logged-out public pages only. Category aggregates; no site names.](charts/headline.png)

The headline chart is drawn from the latest snapshot in `data.js` (run date 2026-12-21) and shows one number, with its denominator. Rebuild with `python3 scripts/headline-chart.py` and `node scripts/render-headline.mjs`.

Dashboard: https://aidvalor.github.io/agent-access-index-site/

**Agent Shelf:** when an AI assistant with web search answered 20 headphone-shopping prompts (Nov 16–18, 2026; 58 of 60 calls), store pages got 18.3% of the cited links (116 of 634) and review and media sites got 57.6%. Stores are shown by type only; brands in aggregate only. The dashboard replays one recorded answer, link by link. It is a recording: the page calls no model and loads nothing from other sites.

Full site-level report: [request access](https://docs.google.com/forms/d/e/1FAIpQLScYukIjtdoUHKAbPR_PF6Rcn-_-QXFUb2s7fFT-fSTxp5CREQ/viewform?usp=header)

Related: [DNR Agent](https://github.com/aIdvalor/dnr-agent) — governed “delivered but not received” resolution agent (synthetic evals). Live demo: https://aidvalor.github.io/dnr-agent/

Tests (local, no network): `cd tests && npm install && npm test` serves the site, drives every control, and fails on any non-local request or CSP violation.
