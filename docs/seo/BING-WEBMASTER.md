# Bing Webmaster Tools setup

The sitemap is standard XML and is intended to be usable by Bing at `https://hackradar-nine.vercel.app/sitemap.xml`. The live deployment observed during the audit served HTML at this path, so live compatibility remains **pending deployment and recheck**.

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters/).
2. Add `https://hackradar-nine.vercel.app/` as the site. Importing the property from Search Console may be available after Google verification; otherwise add it manually.
3. Complete an offered ownership method (DNS/CNAME when you control the domain, or the exact HTML file/meta tag Bing provides for this Vercel subdomain). Do not guess a verification value. Follow Bing’s [add and verify guide](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b).
4. Submit `https://hackradar-nine.vercel.app/sitemap.xml` in Sitemaps. Check the submitted sitemap and fetch/parse errors.
5. Use URL Inspection / Live URL on the homepage, hackathon directory, FAQ, and legal pages; check crawl status, returned HTML, canonical and SEO notices. Bing describes inspection and indexing actions in its [URL Inspection documentation](https://www.bing.com/webmasters/help/url-inspection-55a30305).
6. Review Site Explorer, crawl errors, SEO reports, and indexing status weekly during initial rollout. Bing reports only after site verification and crawl processing; no Bing indexing is claimed here.

No Bing verification code, account, or production setting was changed in this audit.
