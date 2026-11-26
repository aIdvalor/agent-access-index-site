# Self-check rubric changelog

The self-check scorer is deterministic: the same pasted inputs always give the same scores under a given rubric version. Each version is a separate file (`rubric-vX.Y.json`); shared result links and badges carry the version they were scored with.

## v0.1 (2026-11-26)

- First version. Two scores: **Policy Access** (access 40 + usage signals 15, scaled to 100) and **Agent Readiness** (commerce/structured data 25 + docs 10 + up to 10 bonus, scaled to 100, capped at 100).
- robots.txt evaluated per agent group under RFC 9309 (longest match, Allow wins ties, `*` and `$`). Seven shopping/search agents are scored; eleven training crawlers are reported but never scored.
- Every finding is labeled Observed, Declared or Unknown. Unknown scores 0 and is listed as unchecked points.
- llms.txt carries low weight (4 of 100 points).
- Bonus for declared MCP, ACP, UCP, A2A and NLWeb references (2 each). Declared only: endpoints are not fetched.
- Not yet scored: WebMCP, AP2, microdata/RDFa product markup, live fetch status. Candidates for v0.2.
