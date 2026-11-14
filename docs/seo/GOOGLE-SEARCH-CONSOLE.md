# Google Search Console setup

Use the current production origin: <https://hackradar-nine.vercel.app/>. This repo change does not create an account, verify ownership, submit a sitemap, request indexing, or assert indexed pages.

## Add and verify the site

1. Sign in at [Google Search Console](https://search.google.com/search-console/) with the Google account that should own the property.
2. Choose **URL prefix** and enter `https://hackradar-nine.vercel.app/`. The project does not control DNS for `vercel.app`, so it cannot add a TXT record at that shared platform domain. Google domain properties require DNS ownership verification; use one only after a project-owned domain is configured. Google lists URL-prefix verification methods such as an HTML file or HTML tag in its [property setup guide](https://support.google.com/webmasters/answer/34592).
3. If URL-prefix verification requests an HTML file, place the exact supplied file under `frontend/public/` and redeploy. If it requests a meta tag, add the exact supplied tag to `frontend/index.html`, rebuild, deploy, then leave the tag in place. Do not invent or share a verification token.
4. Once verified, open **Sitemaps** and submit `https://hackradar-nine.vercel.app/sitemap.xml`. Confirm Google reports a successful fetch and XML processing. Sitemap submission is a discovery hint and does not guarantee crawling or indexing ([Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)).

## Inspect and monitor

5. Use URL Inspection on the homepage, `/hackathons`, `/hackathons/ai`, `/faq`, `/privacy`, and `/terms`. Run **Test live URL** and inspect rendered HTML, HTTP response, robots state, canonical selected by Google, and any mobile or structured-data warnings. The tool can show rendered HTML and request indexing ([URL Inspection guide](https://support.google.com/webmasters/answer/9012289)).
6. Request indexing only for important updated public pages after verifying the deployment. Requests are limited and are not a guarantee that a page will be indexed.
7. Check **Page indexing** and the Sitemaps report weekly during the first month, then monthly. Investigate excluded pages, duplicate canonicals, fetch errors, and sudden drops.
8. Monitor **Core Web Vitals** and HTTPS reports after enough real-user data exists. Search Console reports may initially be empty; do not infer a performance score from an empty report.

## Before submission

- Verify the live sitemap returns `application/xml` or `application/xml; charset=utf-8`, parses as XML, and lists only canonical public HTTPS URLs.
- Verify robots.txt is plain text, allows required assets, and references the sitemap.
- Confirm the canonical domain in Vercel project configuration is the origin the owner intends to keep. A future custom domain requires coordinated redirects, canonical changes, DNS, TLS, sitemap, and Search Console property migration.
- No Search Console verification or indexing has been performed by this code change.
