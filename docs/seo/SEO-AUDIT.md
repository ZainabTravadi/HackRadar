# HackRadar SEO audit

Audit date: 2026-11-14. Official site URL supplied by the project owner: <https://hackradar-nine.vercel.app/>.

## Findings and changes

- A live GET to the homepage returned HTTP 200, but its HTML pointed canonical metadata at `hackradar.dev`, made unverified freshness/platform claims, had no social image, and contained an empty React root. The live `/sitemap.xml` returned the app shell with `text/html`; the live robots file had no sitemap declaration. HTTP on the site hostname returned a Vercel 308 toward HTTPS. An unknown live path returned HTTP 200 because the deployed configuration had a catch-all SPA rewrite.
- The checkout now uses the supplied Vercel origin for the canonical base, sitemap, robots directive, social previews, JSON-LD `WebSite` URL, and `.env.example`.
- The Vite build now prerenders stable public routes into static HTML with route-specific titles, descriptions, canonicals, Open Graph metadata, Twitter cards, and page body content. This directly addresses the observed empty app-shell HTML and improves compatibility with social preview bots. Hackathon detail pages are data-dependent and remain client-rendered.
- Vercel routing is explicit for the application routes; static assets and prerendered files take filesystem precedence. `public/404.html` is supplied for unknown paths. Verify deployed status behavior on a Vercel preview before promoting.
- `sitemap.xml` contains only absolute HTTPS URLs on the supplied origin and the curated public routes. It excludes unknown/detail IDs. `robots.txt` allows crawlable public pages and points at that sitemap. There are no authenticated browser routes in the inspected app; contributor applications are public content and not a private account area.
- A factual `llms.txt` page describes product scope and links to public pages. This is optional machine-readable context, not a search submission or ranking mechanism.
- Structured data is limited to the truthful `WebSite` entity. `SoftwareApplication`/`Organization`/`FAQPage` markup is not added: the current legal operator is not established, FAQs are not a supported Google FAQ rich-result target for this general service, and no ratings, reviews, price, or download claims exist.

## Route coverage

Stable routes prerendered by `frontend/scripts/prerender.mjs`: `/`, `/hackathons`, five supported filter pages (`ai`, `web3`, `online`, `india`, `closing-soon`), `/about`, `/organizers`, `/transparency`, `/impact`, `/roadmap`, `/governance`, `/docs`, `/join`, `/contributors`, `/leaderboard`, `/submit`, `/api`, `/faq`, `/privacy`, and `/terms`.

Detail routes `/h/:slug` use event data loaded from the API and cannot be prerendered from the repository without a build-time production database dependency. Their route metadata is updated after JavaScript runs. Social crawlers that only read initial HTML will see the generic app-shell metadata on these detail URLs until a dynamic server render is added. Unknown filter values are client routes but are not in the sitemap.

## Current status

Local source/build: static HTML generation is implemented and verified by build output. Live production: not updated or redeployed by this audit. The current deployed sitemap, canonical, page metadata, Open Graph image, and 404 behavior remain the older versions observed above until a deployment is authorized and completed. No Google/Bing indexing or ranking is claimed.

Google recommends unique page titles, self-consistent canonicals, crawlable links, and sitemaps as hints rather than guarantees ([JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)). `robots.txt` controls crawling; it does not reliably remove a URL from search ([robots guidance](https://developers.google.com/search/docs/crawling-indexing/robots/intro)).

## Remaining work

1. Deploy only after approval, then verify `/robots.txt`, `/sitemap.xml` content type/XML, all sitemap URLs, route-specific raw HTML, image URL, and unknown URL 404 status on the deployment.
2. Add and verify the exact Vercel URL-prefix property in Google Search Console and Bing Webmaster Tools. A domain property needs DNS control; the project currently uses a Vercel-owned subdomain.
3. Use each search engine’s live URL inspection to check rendered page HTML, robots decisions, canonical selection, and indexing state.
4. Consider dynamic server rendering for event details only if indexing those rapidly changing detail records is an explicit product goal and a safe API data source is available at render time.
