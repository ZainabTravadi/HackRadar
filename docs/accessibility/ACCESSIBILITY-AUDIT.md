# Accessibility audit

Date: 2026-11-14. This is a source review plus local automated test review; a browser-driven screen reader, axe scan, keyboard-only session, or device viewport session was not available in this environment.

## Findings and implemented changes

- **Images:** `HackathonImage` requires caller-provided alt text; event detail uses the event title. Contributor and leaderboard avatar images use display names. Decorative ambient art uses `aria-hidden`. Social preview is metadata-only and includes a descriptive alt value.
- **Names and labels:** contributor application inputs are associated with visible labels, required name/email fields now use native `required`, `type=email`, and autocomplete. Consent checkbox has an associated full-text label. The application notice links to Privacy Policy. Errors use `role=alert`; loading uses a status region.
- **Keyboard:** navigation uses semantic links/buttons and Radix sheet/dialog components. Filter and contribution choices are native buttons with `aria-pressed`; focus-visible rings exist on shared inputs/buttons. The primary landing action is a real link. The fake JavaScript-only hackathon submission success flow was replaced with a real GitHub repository route. The roadmap’s `alert()` button now links to the contributor form.
- **Semantics:** layout uses header/nav/main/footer landmarks, route pages use one primary heading, FAQ questions have heading hierarchy. The custom static 404 has `lang`, main content, useful links, visible focus styling, and `noindex`.
- **Contrast token spot-check:** HSL tokens in `frontend/src/index.css` were calculated against the light background: body text 16.70:1, muted text 5.39:1, primary links 5.83:1, white text on primary 6.20:1. These are token-level values only; translucency, gradients, imagery, and every rendered component were not automatically scanned.
- **Responsive code review:** layouts use responsive Tailwind breakpoints, flexible card grids, and a mobile sheet nav. No real device/browser checks at 320–430 px or tablet/desktop widths were available.

## Remaining validation

Run axe or Lighthouse Accessibility on deployed pages, keyboard-only navigation across all filters and sheet menus, a screen-reader pass on forms and error recovery, and physical mobile viewport checks after preview deployment. A source-level review does not certify WCAG conformance. See `docs/FINAL-LAUNCH-AUDIT.md` for per-item verification state.
