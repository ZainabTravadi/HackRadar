> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Crawler and third-party listing source inventory

Repository metadata and adapter registrations reviewed 2026-11-15. Source adapter code exists for the sources below. This checkout does not reveal production `source_intervals.enabled` values, actual run schedules, source account settings, or whether a specific adapter completed a successful live crawl. No source's current terms, robots directives, API conditions, or republication rights were confirmed during this audit. Treat the legal status as **unreviewed**, even where code metadata says production-ready.

All source rows represent third-party pages or APIs; crawlers run server-side and normalized event listings are public. Exact fields stored are listed in `DATA-INVENTORY.md`. Public-source access does not itself grant republication rights.

| Source / adapter | Code classification | Method and display scope in current code | Review status / action |
|---|---|---|---|
| Devpost | Primary; production-ready metadata | Platform adapter; event details normalized and linked to source | Review terms, robots, rate limits, text/images, attribution. |
| MLH | Primary; production-ready metadata | Platform adapter; event details normalized and linked | Same source-specific review. |
| Devfolio | Primary; production-ready metadata | Platform adapter | Same. |
| Unstop | Primary; production-ready metadata | Platform adapter | Same. |
| DoraHacks | Primary; production-ready metadata | Platform adapter | Same. |
| TAIKAI | Primary; production-ready metadata | Platform adapter | Same. |
| HackerEarth | Primary; production-ready metadata | Platform adapter | Same. |
| Hack2Skill | Primary; production-ready metadata | Platform adapter | Same. |
| Reskilll | Primary; production-ready metadata | Platform adapter | Same. |
| lablab.ai | Primary; production-ready metadata | Adapter may use browser automation; event details normalized | Review terms, robots, automation restrictions, image/text use, and Chromium behavior. |
| ETHGlobal | Primary; production-ready metadata | Platform adapter | Same. |
| AngelHack | Primary; production-ready metadata | Platform adapter | Same. |
| Hack Club | Aggregator; limited metadata | Public listings | Review collection method, source terms, minimal display, attribution. |
| University Hackathons | Aggregator; limited metadata | Public university listings | Source is not one organization; inventory each concrete university domain before enabling. |
| Eventbrite | Aggregator; limited metadata | Public event listing scope; metadata marks no detail-page support | Review API/terms and any event-data restrictions. |
| Meetup | Aggregator; limited metadata | Public event listing scope | Review API/terms and restrictions. |
| Luma | Aggregator; limited metadata | Public event listing scope | Review API/terms and restrictions. |
| GitHub Events | Discovery-only | Discover public announcements and enqueue canonical event URLs | Review GitHub API/terms; only follow public URLs; no broad reposting. |
| Reddit | Discovery-only | Discover announcements and enqueue URLs | Review platform API/terms and community-specific rules before enabling. |
| Discord | Discovery-only | Discover public announcements/URLs | Confirm collection is limited to genuinely public content and platform terms; no private servers/access bypass. |
| Telegram | Discovery-only | Discover public announcements/URLs | Confirm public-channel scope and terms; no private group access. |
| LinkedIn | Discovery-only | Discover public URLs | High contractual/access-control risk; keep disabled unless lawful documented method and terms review. |
| X (Twitter) | Discovery-only | Discover public URLs | Review API/terms and rate limits; do not bypass controls. |
| Facebook | Discovery-only | Discover public URLs | Review platform access, terms and privacy; keep disabled absent authorized method. |
| Google Events | Discovery-only | Search/discovery source | Identify actual API/method and applicable terms; keep disabled until confirmed. |

The source list is derived from `sourceEnum`, `SOURCE_METADATA`, and adapter registration, not a live scheduler/database snapshot. The table intentionally does not mark any source as legally approved. A source-by-source founder assessment and runtime enabled-state export are pre-launch tasks. Unresolved sources remain inactive; the assessment is not a legal approval.
