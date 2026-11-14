# HackRadar Product Hunt launch kit

## Product name and tagline

**HackRadar** — Find hackathons before they close.

## Short description

HackRadar brings hackathons from multiple event platforms into one searchable directory, with deadlines, formats, themes, and organizer details in one place.

## Detailed description

Finding a hackathon often means checking several event sites and comparing deadlines by hand. HackRadar aggregates listed opportunities into a single directory. Browse upcoming events, search by keyword, filter by platform, format, status, country, or theme, sort by deadline or recent update, and open an event's original listing to register. HackRadar also publishes community, contributor, transparency, and project information pages.

## Problem statement

Hackathon listings are spread across event platforms, making it easy to miss opportunities or discover them after registration closes. HackRadar gives participants one place to discover and compare events.

## Target audience

- Students and developers looking for online or in-person hackathons.
- Organizers who want participants to discover their public event listings.
- Contributors interested in the public HackRadar project.

## Key features

- Searchable hackathon directory with filters and deadline sorting.
- Event detail pages that link to the original listing.
- Deadline/status and format information where source data provides it.
- Community, contributor, leaderboard, transparency, and organizer pages.
- Public contributor application form with engineering, design, data, documentation, testing, and community paths.
- Public FAQ, privacy draft, and terms draft pages.

## Launch announcement

Meet HackRadar: one place to find hackathons before registration closes. Search events across multiple platforms, filter by what matters to you, and follow the original event link to take part. We're developing HackRadar publicly and would love feedback on which sources and discovery tools would help you most.

## Maker's first comment

Hi Product Hunt! I built HackRadar to make it easier to find hackathons without checking several event platforms one by one. The directory brings event listings together and lets you search, filter, and sort by deadlines. I'd especially appreciate feedback on data quality, the filters you rely on, and event sources we should prioritize. Thanks for taking a look!

## FAQ

**Does HackRadar host hackathons?** No. It helps people discover event listings and links to the organizer's original page.

**How current is the directory?** HackRadar runs server-side collection and status updates, but freshness depends on source availability. Confirm dates and eligibility on the organizer's page.

**Can organizers submit an event?** The current `/submit` page links to the HackRadar GitHub repository. It does not store event submissions in the application.

**Is HackRadar free?** The public directory is available without an account.

**Which platforms are included?** The backend has adapters for multiple sources; coverage and successful ingestion vary. Avoid promising specific completeness or update intervals.

## Screenshot checklist

- Homepage at desktop width with the value proposition and primary discovery action visible.
- Hackathon directory showing search, filters, deadline sort, and populated cards.
- Mobile directory view showing readable filters and cards.
- Hackathon detail page with event dates and original event link.
- Empty/error state demonstrating a clear recovery action.
- Community page only if its live data and links are current.

## Demo video storyboard (45–60 seconds)

1. (0–7s) Show the problem: several event sites and deadlines to track.
2. (7–16s) Open HackRadar and explain the directory in one sentence.
3. (16–30s) Search for a topic, filter by mode/platform, and sort by closing deadline.
4. (30–42s) Open an event detail and follow the original listing link.
5. (42–52s) Show mobile layout and a community page.
6. (52–60s) Invite users to try it and share feedback; do not imply unavailable integrations.

## Launch-day technical checklist

- Confirm Vercel production build uses the intended custom domain and backend URL.
- Confirm the Heroku app has production database, frontend origin, and secret config vars.
- Confirm the trusted recurring crawl job has run successfully and listings are current.
- Check `/health`, `/api/hackathons`, homepage, directory filters, details, and contributor application form.
- Confirm `/privacy` and `/terms` have final operator contact details and founder-managed review against current official sources; they are drafts with placeholders in this repository.
- Confirm mobile layouts, HTTPS, canonical tags, robots.txt, and sitemap.xml.
- Watch Vercel function/build logs, Heroku logs, database availability, and email delivery.
- Have a rollback deployment ready; do not publish a claim about live data freshness without checking it.
