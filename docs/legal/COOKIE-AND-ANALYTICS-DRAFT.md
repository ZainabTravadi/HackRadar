> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Cookie and analytics disclosure (draft)

Inspected 2026-11-15. The frontend has no configured analytics SDK, ad pixel, marketing tracker, application local/session storage, or mounted cookie-writing sidebar. No analytics events are currently sent, and no cookie banner is justified by the inspected application behavior alone. Hosting and linked providers may process technical request data independently.

The frontend uses system fonts; no Google Fonts request is made by current source. A reusable sidebar component contains code for a `sidebar:state` preference cookie, but the component is not mounted. If mounted, reassess whether the preference cookie is strictly necessary and update disclosure.

No event analytics is implemented. Product metrics could be collected later using aggregate, privacy-preserving counts for search, result opening, detail views, filters, and successful application completion. Do not send search text, form values, email, names, IPs, persistent cross-site IDs, or contribution motivation. Before adding analytics, compare hosting, identifiers, retention, transfer/location, consent requirements, and a self-hosted option; block optional tracking before required consent and provide withdrawal when applicable. No GA4 or banner is added by this audit.

The founder should check applicable Indian and visitor-jurisdiction rules against current official sources before optional trackers are introduced. This code inspection is not a conclusion about provider-side cookies or legal consent requirements.
