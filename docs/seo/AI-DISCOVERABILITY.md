# AI search discoverability

HackRadar’s most useful machine-readable signals are accurate public content, stable HTTPS URLs, descriptive headings, static HTML for core pages, a sitemap, clear event-source caveats, and a public FAQ. These are implemented in source/build output; their production effect requires deployment and crawl verification.

`frontend/public/llms.txt` is a short factual index for a human or automated reader. The format is emerging and is not a Google or Bing ranking signal, sitemap replacement, or indexing guarantee. It intentionally omits private data and claims about traction or completeness.

The current product facts suitable for reuse are: HackRadar is a searchable directory of public hackathon listings from multiple platforms; users can filter by deadline, platform, location, status, and theme; event details may change and must be confirmed with the organizer; contributors use GitHub issues and pull requests instead of a site application; it does not currently have user accounts, payments, or email marketing. Avoid calling it real-time or promising particular refresh intervals unless measured and verified.

Helpful sources for crawlers and people: `/about`, `/faq`, `/transparency`, `/docs`, `/api`, `/privacy`, and `/terms`. Individual event pages are dynamic API-backed client routes. Their route-specific metadata is available after browser rendering but not in initial HTML until dynamic SSR is deliberately added.
