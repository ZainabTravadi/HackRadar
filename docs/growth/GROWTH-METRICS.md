# Growth metrics and weekly review

## Current measurement state

GA4/product analytics is not configured. No registration/account system exists. Search Console and Vercel/Heroku telemetry require owner configuration. Do not report unique users, retention, attribution, or conversion rates until a privacy-reviewed measurement method exists.

## Minimal weekly dashboard

| Metric | Definition | Source now / future |
| --- | --- | --- |
| Visitors/sessions | Use the selected privacy-reviewed analytics definition; do not call visits users | GA4 only after consent/legal configuration; otherwise no product number |
| Organic search clicks | Search clicks to canonical pages | Search Console after owner verification |
| Referral visits | Sessions grouped by coarse source tag | Search Console/referrer or analytics after privacy review |
| Activated sessions | Search/filter success plus at least one event detail/original link opened | Proposed consented events or moderated task observation |
| Activation rate | Activated sessions divided by eligible sessions, with denominator documented | Only after instrumentation has enough data |
| Returning sessions | Same consented browser returns within 7/30 days; not a unique human count | Analytics only after applicable consent and privacy review |
| Listing interaction | detail opened and organizer link followed | Proposed events with source category only |
| Contributor applications | backend successful submissions; restrict access to real personal data | Database operational metric, aggregate only |
| Feedback themes | grouped qualitative issue counts | owner-maintained feedback log; no names unless needed |

Do not send email, free text, profile usernames, application IDs, full URLs, or raw search terms to analytics. Review outcomes by channel and activated sessions, not impressions alone. Current event plan: [analytics events](../analytics/EVENTS.md).
