> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Crawler rights assessment

**Review date:** 2026-11-15. Code and selected source-published legal materials only; this is not a legal opinion, and no production schedule/source state was inspected.

## Findings and decision

No source is GREEN. Current adapters make automated HTTP/API-like requests; they identify as `HackRadarBot/1.0`. Source defaults and the database column now default to disabled. Runtime execution additionally requires a nonempty `CRAWLER_APPROVED_SOURCES` allowlist entry and is blocked by `CRAWLER_DISABLED_SOURCES`; therefore an existing database `enabled=true` row cannot run unless explicitly allowlisted. No source is approved in repository configuration. Production environment/configuration was not changed, and actual persisted source rows remain unverified. The crawler exposes normalized factual fields, descriptions and remote image URLs via the public API, but normalized new writes now set `hackathons.raw_data` to NULL after parsing/quality checks. The `raw_crawls` store also omits response bodies and headers for new rows. Existing raw/listing data is not deleted. It has no demonstrated consistent robots.txt enforcement or common per-source request budget. The source inventory records observed adapter styles and code intervals.

Technical mitigation prevents **new** `raw_crawls` inserts from retaining page HTML/JSON or response headers; it keeps source URL, status, response time and timestamp. This does not remove old raw rows or alter listings. Crawlers still copy descriptions and remote image URLs into normalized listing records. New requests use an honest `HackRadarBot/1.0` User-Agent pointing to the About page. `CRAWLER_APPROVED_SOURCES` is an empty-by-default allowlist; all defaults are disabled, and `CRAWLER_DISABLED_SOURCES` remains a denylist. Production env values were not changed.

### Source decisions

- **RED pending permitted access:** Devpost, Reddit, Discord, LinkedIn, X, Facebook, and Google Search. Devpost's current Terms of Service explicitly say users must not use automated software, scripts, robots or other means to access/scrape/crawl/spider the site or its User Content/data. [Official Devpost Terms, last updated Dec. 5, 2025](https://info.devpost.com/legal/devpost/terms-of-service). Reddit's Data API terms require a permitted Data API use case, registration, limits and deletion/use restrictions; no app registration or authorization is evidenced. [Official Reddit Data API Terms](https://redditinc.com/policies/data-api-terms). LinkedIn, X, Facebook and Discord adapters lack evidence of approved API access; don't infer a permission from public visibility. Google Search is not an approved API path in the repository; use a documented licensed API if approved.
- **AMBER:** MLH, Devfolio, Unstop, DoraHacks, TAIKAI, HackerEarth, Hack2Skill, Reskilll, lablab.ai, ETHGlobal, AngelHack, Hack Club, Cornell/university pages, Eventbrite, Meetup, Luma, Telegram and manual intake. The code and available public-facing source terms/API information do not establish a right to this collection and republication model. Obtain a written source-specific decision, permission or approved API pathway and limit output to facts/short factual summary plus source link/attribution. Manual rows need provenance and submitter authority.
- **GREEN:** none. Public availability, robots allowance, a response from an API-like endpoint, or the absence of a login wall is not a permission grant.

The linked source register lists each code adapter/default, official host, collection/display model, source terms pointer and missing evidence. It is a working review register, not a source approval list. Source terms are mutable; capture dated copies/URLs and permission evidence in a review ticket before enabling any source.

## Technical and operational controls

1. Use an official API only after registration and permitted use are documented. Record credentials' owner and scopes without placing secret values in docs.
2. Replace browser impersonation with a truthful `HackRadarBot` User-Agent containing a contact or project page before future crawling; implement only after a real monitored contact path is chosen.
3. Source-level code/schema defaults are now disabled, and runtime also requires explicit `CRAWLER_APPROVED_SOURCES` membership; an empty allowlist blocks all sources even if an existing DB row says enabled. The hard denylist remains an additional stop. Production environment values and persisted rows remain unverified and unchanged.
4. Parse only needed factual fields, short summaries, dates and canonical source links. Do not persist source-page HTML/JSON/headers going forward. Do not fetch or copy logos/images unless permission supports it; currently public listings can render remote `image_url` values.
5. Implement per-source request rate limits, conditional requests where allowed, robots policy as one input (not a legal permission), transparent error logs and an administrative disable procedure.
6. Keep crawler sources disabled until a source owner provides permission or the founder documents a source-specific basis for access and display; no source is enabled by this documentation change. No production source was disabled or activated during this sprint.

## Source-specific review still required

For each AMBER/RED source, review terms version/date and how they are incorporated, official API agreement and requested permission, robots directives for the exact endpoints, copyrighted text amount, database/contract rights, marks/images, attribution, rate limits, retention/deletion requirements, and any personal data in posts/profile fields. For each RED source, specifically obtain an approved API/product permission or written authorization; otherwise retain inactive at next authorized configuration change. A takedown workflow must stop future fetches, review cached rows and backups, and document deletion/attribution response.

## Founder-managed legal questions

1. Under Indian copyright/contract/database protection principles and each source's governing terms, may HackRadar make these requests and publicly display factual event metadata, short summaries, source titles/marks, image URLs, and descriptions?
2. Does Devpost's explicit automated-access prohibition require immediate pause/disable at the next authorized production operation, and is any API or written permission available?
3. What are the consequences of the User-Agent impersonation and collection of full text/raw HTML; what remediation and historical-data process is required?
4. Which source terms govern API-like endpoints, and what attribution, field, refresh, rate-limit and deletion conditions must be implemented?
5. Which crawler-derived personal data (such as authors of social posts) must be excluded, and what notice/rights handling is required?

**Status:** New raw-page body persistence stopped in code. Source rights are not established; source-by-source review/permission and founder approval for production state changes remain blockers.
