> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Children's data assessment

**Reviewed:** 2026-11-15. Repository and current frontend/backend paths only; no production telemetry, data rows, provider dashboards or account data inspected. This is not legal advice.

## Actual collection and likely child flows

The broad public directory is intended for students. Under-18 visitors can browse public hackathon listings, use search/filter inputs, and may submit a contribution application. The application currently asks for required email, optional GitHub username, selected contribution areas, experience, availability, contribution types, free-text motivation, and privacy acknowledgement. It does not ask age, date of birth, phone, school, college, or upload files. It no longer asks name, LinkedIn URL, or personal website. Email and free text can identify a child; GitHub username/profile can identify or link to a child. Motivation may mention another person or school despite the notice asking users not to include those details. No age field is not evidence that child data is absent.

Application email and fields persist in `initiative_applications` and, when SMTP is configured, the same application data is sent to the configured recipient. GitHub username can be linked to contribution records and displayed publicly in Fellowship contributor/leaderboard APIs. Public event listings are third-party event facts, not intentionally child submissions, but source listing pages may name individual organizers. Rate limiting stores keyed IP hashes; Vercel/Heroku/database/mail/source services may process request metadata. No analytics SDK, advertising, behavioral profile, or ad tracking was found in frontend code. System fonts are now used, with no remote Google Fonts request. Repository evidence does not establish production analytics settings.

## Safe minimisation applied

The join form and validator no longer solicit or accept name, LinkedIn URL, or website URL for new applications. Existing legacy values are preserved by migration; they are not backfilled into new submissions. Email remains necessary for reply, and contribution selections/motivation support routing and review. GitHub username remains optional and should be supplied only when useful for contribution identity; public linkage requires a clear notice and founder-managed review. Form guidance says not to include age, school, another person's information, or sensitive details. We did not add an age gate, date-of-birth field, parental checkbox, parent contact collection, behavioral tracking, or profile inference. These changes reduce collection but do not resolve the legal basis for child applications.

## Indian law and timing

The DPDP Act defines a child as a person under 18 and section 9, when effective, requires verifiable parental consent before processing a child's personal data, bars processing likely to cause detrimental effect, and restricts tracking/behavioral monitoring and targeted advertising for children, subject to prescribed exemptions. The commencement notification dated 13 November 2025 schedules section 9 with sections 3–5, sections 6(1)–(8),(10), sections 7–17 and related provisions for 13 May 2027. It is enacted but not yet commenced on this review date. No current DPDP child-consent duty under section 9 is asserted here. The final DPDP Rules were published 13 November 2025: Rules 3 and 5–16 (including Rule 10) are scheduled for 13 May 2027; Rules 1,2,17–21 commenced on publication; Rule 4 is scheduled 13 November 2026. Rule 10 then requires appropriate technical/organizational measures for verifiable parental consent and due diligence on parent adulthood/identity. The Act permits exemptions by prescribed classes/purposes/conditions; no evidence establishes HackRadar qualifies. Rule 11 concerns guardians for persons with disabilities and is not a general child exemption.

Rules 12 and the Fourth Schedule exempt only specified classes/purposes from sections 9(1) and 9(3), subject to conditions (including certain healthcare, education/safety, childcare, legal-function, child-benefit and email-only account purposes). They do not create a general small-project or student-service exemption, and do not exempt section 9(2)'s detrimental-effect prohibition. HackRadar is not shown to be an educational institution, and the contribution form is not an email-only user account; no exemption is presumed. Section 9(3) and any applicable government notification require a documented founder assessment of current official text. Do not assume that a nonprofit, student audience, small project, or public-interest directory is exempt. No behavioral advertising or analytics is intentionally implemented, but absence in repository does not establish third-party account settings.

Official sources (accessed 2026-11-15): [DPDP Act, 2023, India Code](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf); [G.S.R. 843(E), commencement notification](https://egazette.gov.in/WriteReadData/2025/267647.pdf); [DPDP Rules 2025, G.S.R. 846(E), official MeitY Gazette PDF](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf); [G.S.R. 892(E) corrigendum](https://egazette.gov.in/WriteReadData/2025/268455.pdf). The phasing is stated in the Act/Rules themselves. The corrigendum corrects text; confirm its exact corrections with founder-managed review.

## Safeguard proposal

- Keep browsing/search free of account creation and age collection; do not infer age from school, username, or behavior.
- Keep the contribution form minimal, explain purposes and recipients in age-appropriate plain language, and make GitHub identity optional with explicit public-link consequences.
- If founder-managed review confirms applications from children may be accepted once section 9 applies, design and test a genuine verifiable parental consent workflow before processing any child's application. Rule 10 anticipates reliable identity/age details already held, voluntarily provided details, or authorized tokens/Digital Locker flows. Do not use a checkbox as verification; do not collect parent documents/contact until founder-managed review and product necessity justify a specific method.
- The current GitHub-first onboarding flow does not collect contributor application fields. Preserve that design and assess any future collection of self-identifying minor data before adding it; this assessment does not add an arbitrary 18+ age gate.
- Keep advertising, behavioral profiling, cross-site tracking, and child-targeted recommendations disabled. Re-audit deployed analytics, pixels, embeds, email and hosting settings.
- Provide privacy-request handling with a child/parent authority verification method proportional to the request and no routine ID upload.
- Configure reviewed retention, deletion from email/primary DB, and backup replay; suppress public contributor linkage where lawful and justified.
- Limit access to applications; don't expose form or mail data through logs, analytics, API responses, or support tools.

## Feature gate pending documented founder review

No fake parental-consent UI is implemented. Before 13 May 2027, do not turn on any feature specifically targeting, profiling, advertising to, monitoring or collecting additional data from children. Before accepting child applications after the relevant rules commence, document the founder's source-based decision on scope/exemption and either implement a legally supported Rule 10 process or choose a conservative, clearly disclosed alternative. Keep intake changes and any consent workflow blocked until that decision and required safeguards are documented. Recheck for later commencement changes before that date.

## Founder-managed legal questions

1. Does the Act/Rule 10 apply to a public hackathon directory and its optional private contribution application when a user may be under 18, and when exactly must safeguards be operational?
2. Does any statutory exemption cover this operator/product or any processing purpose? Identify the exact notification/rule and conditions; do not rely on a broad “student/community” label.
3. What verifiable-consent mechanism is acceptable for a low-volume one-off application, especially where HackRadar has no parent account or existing reliable age/identity data?
4. Can the public browsing service remain available to children while applications use a distinct consent flow? What constitutes personal data processing in the browser/API path?
5. What lawful basis, notice, deletion, public GitHub attribution, and data processor arrangements apply to a child application and linked public Fellowship entry?
6. Which third-party analytics, logs, email, hosting or font requests create child-data/tracking concerns; what restrictions should be placed contractually and technically?

**Status:** Technical minimisation implemented; child-application legal decision and future consent safeguards require founder action. No compliance claim is made.
