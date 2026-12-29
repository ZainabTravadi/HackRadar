import type { ComponentType, SVGProps } from "react";
import { useContext, useEffect, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Calendar, Check, Clock3, Copy, Download, ExternalLink, MapPin, MessageSquareWarning, Radar, Users } from "lucide-react";

import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import StatusBadge from "@/components/ui/StatusBadge";
import { HackathonImage } from "@/components/HackathonImage";
import { TrackButton } from "@/components/tracker/TrackButton";
import { getHackathonIcsUrl, useTrackedHackathons } from "@/lib/trackerApi";
import { formatDate, formatEligibility, getDeadlineInfo, useHackathon } from "@/data/hackathons";
import { SITE_URL } from "@/lib/site";
import { ApiError } from "@/lib/api";

const HackathonDetail = () => {
  const { slug } = useParams();
  const { data: h, isLoading, isFetching, error, refetch } = useHackathon(slug);
  const queryClient = useContext(QueryClientContext);
  const [copyState, setCopyState] = useState<"idle" | "success" | "error">("idle");

  const copyTimer = useRef<ReturnType<typeof setTimeout>>();
  const copyRequest = useRef(0);

  useEffect(() => () => {
    copyRequest.current += 1;
    clearTimeout(copyTimer.current);
  }, []);

  useEffect(() => {
    const upsert = (attribute: "name" | "property", key: string, content: string) => {
      let meta = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute(attribute, key);
        document.head.append(meta);
      }
      meta.content = content;
    };
    const canonical = h && slug ? `${SITE_URL}/h/${encodeURIComponent(h.slug)}` : `${SITE_URL}/h/${encodeURIComponent(slug || "")}`;
    if (isLoading || !h) {
      const isNotFound = (error instanceof ApiError && error.status === 404) || (!h && !error && !isLoading);
      document.title = isLoading
        ? "Loading hackathon | HackRadar"
        : isNotFound
          ? "Hackathon not found | HackRadar"
          : "Unable to load hackathon | HackRadar";
      upsert("name", "robots", "noindex,follow");
      upsert(
        "name",
        "description",
        isNotFound
          ? "This event listing is not available. Browse current HackRadar listings instead."
          : "This event listing could not be loaded. Please try again.",
      );
      return;
    }

    const title = `${h.title} | HackRadar`;
    const description = `${h.title} is a public ${h.platform} hackathon listing. Check the organizer’s original page for current dates and eligibility.`;
    document.title = title;
    upsert("name", "robots", "index,follow");
    upsert("name", "description", description);
    upsert("property", "og:title", title);
    upsert("property", "og:description", description);
    upsert("property", "og:url", canonical);
    upsert("name", "twitter:title", title);
    upsert("name", "twitter:description", description);
    let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.rel = "canonical";
      document.head.append(canonicalLink);
    }
    canonicalLink.href = canonical;
  }, [error, h, isLoading, slug]);

  const handleCopyLink = async () => {
    const request = ++copyRequest.current;
    clearTimeout(copyTimer.current);
    let result: "success" | "error";
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(window.location.href);
      result = "success";
    } catch {
      result = "error";
    }
    if (request !== copyRequest.current) return;
    setCopyState(result);
    copyTimer.current = setTimeout(() => setCopyState("idle"), 2000);
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="container py-24 text-center">
          <h1 className="font-display text-2xl font-bold">Loading hackathon...</h1>
        </div>
      </Layout>
    );
  }

  if (!h && ((error instanceof ApiError && error.status === 404) || !error)) {
    return (
      <Layout>
        <div className="container py-24 text-center">
          <h1 className="font-display text-2xl font-bold">Hackathon not found</h1>
          <Button asChild variant="link">
            <Link to="/hackathons">Back to all hackathons</Link>
          </Button>
        </div>
      </Layout>
    );
  }

  if (!h) {
    return (
      <Layout>
        <div className="container py-24 text-center">
          <h1 className="font-display text-2xl font-bold">Unable to load this hackathon</h1>
          <p className="mt-3 text-muted-foreground" role="alert">
            Something went wrong while loading this event. Please try again.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button type="button" onClick={() => void refetch()} disabled={isFetching}>
              {isFetching ? "Retrying..." : "Retry"}
            </Button>
            <Button asChild variant="link">
              <Link to="/hackathons">Back to all hackathons</Link>
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const deadline = getDeadlineInfo(h);
  const status = deadline.status;
  const statusLabel = deadline.deadline ? deadline.label : status;
  const sourceAccent =
    h.platform === "Devpost"
      ? "from-cyan-400/20 via-primary/10 to-transparent"
      : h.platform === "MLH"
        ? "from-rose-400/20 via-primary/10 to-transparent"
        : h.platform === "Devfolio"
          ? "from-violet-400/20 via-primary/10 to-transparent"
          : "from-primary/20 via-secondary/30 to-transparent";

  return (
    <Layout>
      <section className="section-surface relative overflow-hidden pb-10 pt-8 md:pb-14">
        <div className={`absolute inset-0 bg-gradient-to-br ${sourceAccent}`} aria-hidden />
        <div className="absolute inset-0 radar-grid opacity-[0.18]" aria-hidden />
        <div className="container relative">
          <Link to="/hackathons" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> All hackathons
          </Link>

          {error ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
            >
              <span>Could not refresh this hackathon. Showing previously loaded details.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="rounded-full"
              >
                {isFetching ? "Retrying..." : "Retry"}
              </Button>
            </div>
          ) : null}

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="glass-surface-strong overflow-hidden rounded-[2rem] p-6 md:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="secondary" className="rounded-full border border-border/70 bg-card/90 px-3 py-1.5">
                  <Radar className="mr-1 h-3.5 w-3.5" />
                  {h.platform}
                </Badge>
                <StatusBadge variant={status === "Closing Soon" ? "closing" : status === "Open" ? "open" : status === "Ended" ? "ended" : "default"}>
                  {statusLabel}
                </StatusBadge>
                <span className="rounded-full border border-border/70 bg-card/90 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                  Source-first
                </span>
              </div>

              <div className="mt-5 overflow-hidden rounded-[2rem] border border-border/70 bg-card/60 p-2 shadow-card">
                <HackathonImage src={h.imageUrl} alt={`${h.title} promotional image`} className="rounded-[1.5rem]" />
              </div>

              <h1 className="mt-5 font-display text-4xl font-bold tracking-tight text-foreground md:text-6xl">{h.title}</h1>

              <p className="mt-4 max-w-3xl text-pretty text-base leading-7 text-muted-foreground md:text-lg">{h.description}</p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <MetaCard icon={Calendar} label="Registration" value={formatDate(h.registrationDeadline)} />
                <MetaCard icon={Clock3} label="Submission" value={formatDate(h.submissionDeadline)} />
                <MetaCard icon={MapPin} label="Mode" value={h.mode} />
                {h.location && <MetaCard icon={MapPin} label="Location" value={h.location} />}
                {h.country && <MetaCard icon={MapPin} label="Country" value={h.country} />}
                <MetaCard icon={Users} label="Organizer" value={h.organizer} />
                <MetaCard icon={Users} label="Eligibility" value={formatEligibility(h.eligibility)} />
              </div>
            </div>

            <aside className="space-y-4">
              <div className="glass-surface-strong overflow-hidden rounded-[2rem] p-6">
                <div className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">Action area</div>
                <h2 className="mt-3 font-display text-2xl font-bold tracking-tight">Visit the official event page.</h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  HackRadar keeps the discovery surface open, but the official source remains authoritative for registration, rules, and submission details.
                </p>
                <div className="mt-5 flex flex-col gap-3 sm:flex-row lg:flex-col">
                  <Button asChild size="lg" className="bg-primary-gradient shadow-glow transition-transform hover:-translate-y-0.5">
                    <a href={h.url} target="_blank" rel="noopener noreferrer">
                      Visit Official Site <ExternalLink className="ml-1.5 h-4 w-4" />
                    </a>
                  </Button>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <TrackButton slug={h.slug} title={h.title} variant="detail" className="w-full" />
                    <Button asChild variant="outline" size="lg" className="w-full">
                      <a href={getHackathonIcsUrl(h.slug)} download>
                        <Download className="mr-1.5 h-4 w-4" />
                        Export .ics
                      </a>
                    </Button>
                  </div>
                  <Button asChild variant="outline" size="lg">
                    <Link to={`/teams?hackathon=${encodeURIComponent(h.slug)}`}>Find teammates</Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link to={`/auditor?hackathon=${encodeURIComponent(h.slug)}`}>Audit My Submission</Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link
                      to={`/risk-analyzer?hackathon=${encodeURIComponent(h.slug)}&sourceUrl=${encodeURIComponent(h.url)}`}
                    >
                      Check Ownership &amp; Licenses
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link to={`/historical?hackathon=${encodeURIComponent(h.slug)}`}>
                      Historical Intelligence
                    </Link>
                  </Button>
                  {queryClient ? <DetailConflictNotice slug={h.slug} /> : null}
                  <Button type="button" variant="outline" size="lg" onClick={handleCopyLink} aria-describedby="copy-link-status">
                    {copyState === "success" ? "Link Copied" : copyState === "error" ? "Copy Failed" : "Copy Link"}
                    {copyState === "success" ? <Check className="ml-1.5 h-4 w-4" /> : <Copy className="ml-1.5 h-4 w-4" />}
                  </Button>
                  <Button variant="outline" size="lg" asChild className="border-border/70">
                    <Link to="/hackathons">Browse more</Link>
                  </Button>
                </div>
                <p id="copy-link-status" className="mt-2 text-sm text-muted-foreground" aria-live="polite">
                  {copyState === "success" ? "HackRadar link copied to your clipboard." : copyState === "error" ? "Unable to copy the link. Please copy the page address manually." : ""}
                </p>
              </div>

              <div className="glass-surface rounded-[2rem] p-5">
                <div className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">Last updated</div>
                <div className="mt-2 text-sm font-medium text-foreground">
                  {h.updatedHoursAgo}h ago - Source: {h.platform}
                </div>
              </div>

              <div className="glass-surface rounded-[2rem] p-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-muted-foreground">Tags</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {h.tags.map((t) => (
                    <Badge key={t} variant="secondary" className="rounded-full border border-border/70 bg-secondary/70 px-3 py-1.5 text-sm font-normal">
                      {t}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="glass-surface rounded-[2rem] p-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                  <MessageSquareWarning className="h-4 w-4" />
                  Report issue
                </h3>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  Found incorrect information? Open a prefilled GitHub issue with source context so the data can be corrected quickly.
                </p>
                <div className="mt-4">
                  <Button asChild size="sm" variant="outline" className="rounded-full border-border/70">
                    <a
                      href={`https://github.com/ZainabTravadi/HackRadar/issues/new?title=${encodeURIComponent(`[Data Issue] ${h.title}`)}&body=${encodeURIComponent(
                        [
                          "I found a possible data issue with the following listing:",
                          "",
                          `- Title: ${h.title}`,
                          `- Source: ${h.platform}`,
                          `- Source URL: ${h.url}`,
                          `- Site slug: ${h.slug || ""}`,
                          "",
                          "Please describe the problem and any supporting links or screenshots here.",
                        ].join("\n"),
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Report incorrect information
                    </a>
                  </Button>
                </div>
              </div>
            </aside>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_0.42fr]">
            <div className="glass-surface rounded-[2rem] p-6 md:p-8">
              <h2 className="font-display text-2xl font-bold tracking-tight">Description</h2>
              <div className="prose prose-slate mt-4 max-w-none text-muted-foreground">
                <p>{h.description}</p>
                <p>
                  Use the official event link above for the canonical source of truth. HackRadar mirrors the public listing so builders can compare opportunities quickly without losing attribution.
                </p>
              </div>
            </div>

            <div className="glass-surface rounded-[2rem] p-6 md:p-8">
              <h2 className="font-display text-2xl font-bold tracking-tight">Quick facts</h2>
              <div className="mt-4 space-y-3">
                <MiniFact label="Deadline" value={deadline.label} />
                <MiniFact label="Prize pool" value={h.prize ?? "Not specified"} />
                <MiniFact label="Status" value={status} />
                <MiniFact label="Source platform" value={h.platform} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
};

const MetaCard = ({ icon: Icon, label, value }: { icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; value: string }) => (
  <div className="rounded-3xl border border-border/70 bg-card/85 p-4 shadow-card">
    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
      <Icon className="h-4 w-4 text-primary" />
      {label}
    </div>
    <div className="mt-2 text-sm font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">{value}</div>
  </div>
);

const MiniFact = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-2xl border border-border/70 bg-background/70 px-4 py-3">
    <div className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">{label}</div>
    <div className="mt-1 text-sm font-medium text-foreground">{value}</div>
  </div>
);

const DetailConflictNotice = ({ slug }: { slug: string }) => {
  const { data: trackerData } = useTrackedHackathons();
  const itemConflicts = trackerData?.conflicts.conflicts.filter((c) =>
    c.events.some((ev) => ev.slug === slug)
  );
  if (!itemConflicts || itemConflicts.length === 0) return null;
  return (
    <div
      role="alert"
      className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground"
    >
      <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
        <AlertTriangle className="h-3.5 w-3.5" />
        {itemConflicts.length} {itemConflicts.length === 1 ? 'conflict' : 'conflicts'} in My Radar
      </div>
      <p className="mt-1 text-muted-foreground">{itemConflicts[0].summary}</p>
      <Link to="/my-radar" className="mt-1 inline-block font-medium text-primary hover:underline">
        Open My Radar
      </Link>
    </div>
  );
};

export default HackathonDetail;
