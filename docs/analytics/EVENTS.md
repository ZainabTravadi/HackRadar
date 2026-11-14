# Analytics event plan

## Current implementation

No GA4, tag manager, advertising pixel, or product analytics SDK was found in the frontend dependency list, source, or HTML. No measurement ID is configured. No page-view or interaction events are currently sent. Do not add a measurement ID until the operator selects a property, decides applicable consent requirements, and completes the privacy notice. No PII should be passed to analytics.

No analytics consent banner is active or needed for the current frontend because no optional analytics script runs. The source contains a sidebar component that can write a functional cookie, but it is not mounted. If an analytics SDK or other non-essential tracker is added, reassess applicable law and implement consent before loading it where required; consent must default off, be reversible, and not block the app if the third party fails.

## Proposed events tied to current product behavior

| Event | Trigger | Safe properties | Exclusions |
| --- | --- | --- | --- |
| `page_view` | Route change after navigation | route template, referrer category | no query text or full referrer URL |
| `search_performed` | User submits/commits a non-empty directory search | result-count band | no raw search string |
| `filter_applied` | User changes/commits a directory filter | filter name, option category | no user-entered text |
| `hackathon_viewed` | A detail page resolves to a listing | platform category | no user identifier |
| `external_listing_clicked` | User follows organizer listing link | platform category | no query parameters or copied URL |
| `profile_viewed` | User opens a public contributor profile, if the route is exposed | profile-page event only | no GitHub username |
| `application_started` | User begins the contributor form | none | no form values |
| `application_submitted` | Backend returns success | success boolean | no email, name, application ID, or motivation |

There is no user registration, in-product application submission for hackathons, or payment. Do not emit `sign_up`, `application_started/submitted` for hackathon entry, or `return_visit` until real corresponding functionality exists. A consent-aware router integration must avoid duplicate first-page and history page views.

## Measurement and dashboard

Acquisition: sessions by referrer category, search console impressions/clicks, Product Hunt/community referral tags. Activation: a visitor completes a search and opens at least one event detail/original listing. Engagement: searches, filter use, and external listing clicks per consenting session. Retention: return sessions at 7/30 days only if the chosen consented analytics system can measure this lawfully; there is no account ID today. Conversion: visitor-to-activated-session and contributor form completion, never equate page views with users.

Start with Search Console, Vercel/Heroku operational dashboards, and a weekly spreadsheet. Separate unique visitors, consenting browser sessions, activated sessions, applications, and return sessions. Do not build a dashboard from fabricated numbers. Use this dashboard template: week, source, sessions, Search Console clicks, activated sessions, activated/session rate, return sessions (if measured), searches, listing clicks, application starts/submissions, qualitative feedback, decision.

Third-party blockers/network failures must not affect application behavior. Review any GA4 configuration and the [Google Analytics policy on personally identifiable information](https://support.google.com/analytics/answer/6366371) before activation.
