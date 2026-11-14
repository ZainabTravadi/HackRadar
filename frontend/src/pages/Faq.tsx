import { Link } from "react-router-dom";
import { Layout } from "@/components/Layout";

const questions = [
  ["What is HackRadar?", "HackRadar is a searchable public directory that brings hackathon listings from multiple platforms together and normalizes key details."],
  ["How do I find an opportunity?", "Open Discover Hackathons, then search and use the available deadline, platform, location, status, and theme filters."],
  ["Are dates and eligibility guaranteed?", "No. Listings can change or become stale. Confirm dates, eligibility, and requirements on the organizer’s original page before applying."],
  ["Where do listings come from?", "HackRadar discovers public event listings from external platforms and sources. Its Transparency page describes the data collection and normalization approach."],
  ["Can I contribute to HackRadar?", "Yes. The Contribute page has an application form for people interested in engineering, design, data, documentation, testing, and community work."],
  ["Can I submit a missing hackathon?", "The current Submit page links to the HackRadar project repository. It does not save a listing submission in the application."],
  ["Does HackRadar require an account?", "No account is required for the public discovery pages. The contributor application asks for contact details so the project can follow up."],
];

export default function Faq() {
  return (
    <Layout>
      <article className="container max-w-3xl py-12 md:py-20">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Help</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">HackRadar FAQ</h1>
        <p className="mt-4 text-lg leading-8 text-muted-foreground">How the public hackathon directory works and what to check before you apply.</p>
        <div className="mt-10 divide-y divide-border rounded-2xl border border-border px-6">
          {questions.map(([question, answer]) => (
            <section key={question} className="py-6">
              <h2 className="text-lg font-semibold">{question}</h2>
              <p className="mt-2 leading-7 text-muted-foreground">{answer}</p>
            </section>
          ))}
        </div>
        <p className="mt-8 text-sm text-muted-foreground">Read the <Link className="text-primary underline" to="/transparency">Transparency page</Link> or <Link className="text-primary underline" to="/hackathons">browse current listings</Link>.</p>
      </article>
    </Layout>
  );
}
