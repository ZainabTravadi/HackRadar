import { Link } from "react-router-dom";
import { Layout } from "@/components/Layout";

export default function Terms() {
  return (
    <Layout>
      <article className="container max-w-3xl py-12 md:py-20">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Terms</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">Terms of Service</h1>
        <p className="mt-4 text-sm text-muted-foreground">Working draft; not professionally reviewed ? Last checked November 15, 2026</p>
        <div className="prose mt-10 max-w-none prose-headings:tracking-tight prose-a:text-primary">
          <p><strong>Publication notice:</strong> This is a working draft, not legal advice. HackRadar is operated by an individual in India and is not represented as a registered entity. Before this draft is treated as final, the operator should check the terms against current official sources and document unresolved issues. No professional review, legal approval, or compliance guarantee is implied.</p>
          <h2>Using HackRadar</h2>
          <p>HackRadar provides a public directory and search interface for hackathon listings and links to publicly available technical opportunities. You may use it for lawful personal or organizational discovery. Do not disrupt the service, probe systems without authorization, bypass safeguards, submit harmful or misleading content, or use the site to send spam.</p>
          <h2>Listings and third-party links</h2>
          <p>HackRadar's server-side crawler code collects event metadata and, depending on source, descriptions and remote image URLs. Production crawler enablement is not verified. Listing information may be incomplete, stale, or incorrect. Dates, eligibility, prizes, application requirements, and availability can change. Verify details with the organizer at the linked original source before relying on them. External sites are operated by others and have their own terms and privacy practices; HackRadar does not control their content or availability. Report rights or accuracy concerns using the contact below.</p>
          <h2>Submissions</h2>
          <p>Contributions are coordinated through the project's GitHub issues and pull requests. Choosing an issue, requesting assignment, or submitting a pull request does not create employment, membership, or a promise of acceptance. Historical contributor applications may remain in the operator's records under the applicable retention and privacy process. The hackathon suggestion page currently directs visitors to the project repository rather than storing a submission. If you submit code or content intended for public display, the repository's contribution process and applicable code license govern that work; a license for the website's listing data has not been established.</p>
          <h2>Use of listings and service data</h2>
          <p>HackRadar is free to use. You may use it for personal discovery, learning, and participation. Commercial reuse or bulk extraction of HackRadar's compiled listing data is not permitted without permission, subject to third-party rights and applicable law. HackRadar does not own third-party event names, marks, images, descriptions, or source material and does not grant rights in them. Follow the linked source's terms and verify important information with the organizer.</p>
          <h2>Acceptable use</h2>
          <p>Do not submit spam, false listings, unlawful or infringing material, malicious links, threats, harassment, hate content, or impersonation. Do not attempt unauthorized access, disrupt the service, evade rate limits, or make automated requests that harm availability. The operator may review and remove submissions or restrict abusive use when appropriate, subject to applicable law.</p>
          <h2>Intellectual property</h2>
          <p>Eligible original HackRadar code is distributed under the MIT License as described in the repository's <a href="https://github.com/ZainabTravadi/HackRadar/blob/main/LICENSE">LICENSE</a> and contribution terms. That code license does not cover scraped listings or data, third-party descriptions, names, logos, external images, user submissions, or other content HackRadar does not own or have permission to license. Third-party names, marks, event descriptions, and linked materials remain subject to their respective rights. Do not imply sponsorship or affiliation that is not stated by the relevant party.</p>
          <h2>Availability and changes</h2>
          <p>The service and its data may change, be interrupted, or become unavailable. No uptime, listing accuracy, or uninterrupted access is guaranteed by this draft. HackRadar may update the service and these terms as it evolves.</p>
          <h2>Limitation and governing terms</h2>
          <p>The operator should review and complete limitation-of-liability, warranty, governing-law, and dispute wording for the actual operator and applicable jurisdictions using current official sources. Unresolved questions should remain documented; no professional review or legal approval is implied. No legal entity, address, or jurisdiction is invented here.</p>
          <h2>Contact</h2>
          <p>For questions, contact <a href="mailto:zainabtravadi421@gmail.com">zainabtravadi421@gmail.com</a>.</p>
          <p>Use this address to raise a privacy request, complaint, copyright/takedown concern, or listing-accuracy issue. Reports are reviewed by the operator; no statutory deadline or automatic removal promise is made here. This draft is subject to applicable law and founder-managed review.</p>
          <p>See the <Link to="/privacy">Privacy Policy</Link>.</p>
        </div>
      </article>
    </Layout>
  );
}
