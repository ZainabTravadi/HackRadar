import { ArrowRight, ArrowUpRight, Bug, Code2, FileText, FlaskConical, Github, GitPullRequest, Search, UserPlus } from "lucide-react";
import { Layout } from "@/components/Layout";
import SectionHeader from "@/components/ui/SectionHeader";
import FeatureCard from "@/components/ui/FeatureCard";

const AREAS = [
  {
    icon: Bug,
    title: "Crawler & Data",
    desc: "Improve crawler adapters, discover new hackathons, fix parsing issues, and improve data quality.",
  },
  {
    icon: Code2,
    title: "Frontend & UX",
    desc: "Build responsive interfaces, improve accessibility, fix bugs, and make discovery easier.",
  },
  {
    icon: FileText,
    title: "Documentation & Community",
    desc: "Improve guides, write helpful documentation, welcome contributors, and support the community.",
  },
  {
    icon: FlaskConical,
    title: "Testing & Reliability",
    desc: "Add automated tests, investigate bugs, improve reliability, and strengthen project quality.",
  },
];

const WORKFLOW = [
  {
    icon: Search,
    title: "1. Find an issue",
    desc: "Browse open GitHub issues, choose one that matches your interests and skills, and read its requirements carefully.",
  },
  {
    icon: UserPlus,
    title: "2. Request assignment",
    desc: "Before starting work, comment /assign on the issue and wait for confirmation. Check that the issue is available.",
  },
  {
    icon: GitPullRequest,
    title: "3. Follow the guidelines",
    desc: "Read CONTRIBUTING.md, create a focused branch, make your changes, and run the relevant checks.",
  },
  {
    icon: Github,
    title: "4. Open a pull request",
    desc: "Push your branch, open a PR linked to the issue, describe your changes, and respond to review feedback.",
  },
];

const ISSUES_URL = "https://github.com/ZainabTravadi/HackRadar/issues";
const REPO_URL = "https://github.com/ZainabTravadi/HackRadar";
const CONTRIBUTING_URL = "https://github.com/ZainabTravadi/HackRadar/blob/main/CONTRIBUTING.md";

export default function Join() {
  return (
    <Layout>
      <section className="section-surface relative overflow-hidden pb-12 pt-12 md:pb-16 md:pt-14">
        <div className="absolute inset-0 bg-hero-gradient" aria-hidden />
        <div className="absolute inset-0 radar-grid opacity-[0.18]" aria-hidden />
        <div className="container relative">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto max-w-5xl">
            <SectionHeader
              className="mx-0 max-w-2xl text-left"
              eyebrow="Contribute to HackRadar"
              title="Build something useful. Contribute directly on GitHub."
              subtitle="HackRadar is open to everyone. Whether you enjoy coding, improving data, writing documentation, testing, or supporting the community, you can make a difference."
              center={false}
            />
            </div>

            <section className="glass-surface-strong mt-8 rounded-[2rem] p-6 md:p-10">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 rounded-full border border-success/20 bg-success/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-success">
                  <span className="h-2 w-2 rounded-full bg-success" />
                  Open source · Open to contributors
                </div>
                <h2 className="mt-5 font-display text-3xl font-bold tracking-tight md:text-4xl">
                  Your next contribution starts with an issue.
                </h2>
                <p className="mt-4 text-base leading-7 text-muted-foreground">
                  No application or registration is required. Explore available work, request assignment on an issue, and contribute through a pull request.
                </p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <a
                    href={ISSUES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-primary-gradient px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5"
                  >
                    Browse open issues <ArrowUpRight className="h-4 w-4" />
                  </a>
                  <a
                    href={CONTRIBUTING_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-border/70 bg-card/90 px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
                  >
                    Read contributing guidelines <ArrowRight className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </section>

            <section className="mt-12">
              <SectionHeader
                eyebrow="Contribution areas"
                title="Find a way to help"
                subtitle="Choose an area that interests you. You can start small, learn as you go, and contribute across multiple areas."
              />
              <div className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                {AREAS.map((area) => (
                  <FeatureCard
                    key={area.title}
                    icon={area.icon}
                    title={area.title}
                    desc={area.desc}
                  />
                ))}
              </div>
            </section>

            <section className="mt-12">
              <SectionHeader
                eyebrow="How it works"
                title="From an open issue to a merged contribution"
                subtitle="Follow the repository's GitHub-first workflow. Request assignment before beginning work."
              />
              <div className="mt-7 grid gap-4 sm:grid-cols-2">
                {WORKFLOW.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="glass-surface-strong rounded-3xl border border-border/70 p-6">
                      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary-gradient text-primary-foreground shadow-glow">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 font-display text-lg font-bold tracking-tight">{item.title}</h3>
                      <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="mt-12 rounded-[2rem] border border-border/70 bg-card/70 p-6 text-center md:p-10">
              <Github className="mx-auto h-9 w-9 text-primary" />
              <h2 className="mt-4 font-display text-2xl font-bold tracking-tight md:text-3xl">
                Ready to make your first contribution?
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">
                Visit the repository, find an issue, request assignment, and submit your pull request. You do not need to submit an application to participate in HackRadar.
              </p>
              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full bg-primary-gradient px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow">
                  View contribution opportunities <ArrowUpRight className="h-4 w-4" />
                </a>
                <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full border border-border/70 px-6 py-3 text-sm font-semibold hover:bg-secondary">
                  Visit repository <Github className="h-4 w-4" />
                </a>
              </div>
            </section>
          </div>
        </div>
      </section>
    </Layout>
  );
}
