import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  CalendarDays,
  Clock3,
  Compass,
  ListChecks,
  Radar,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConflictBanner } from '@/components/tracker/ConflictBanner';
import { TrackerCalendar } from '@/components/tracker/TrackerCalendar';
import { TrackerPipeline } from '@/components/tracker/TrackerPipeline';
import { TrackerTimeline } from '@/components/tracker/TrackerTimeline';
import { buildConflictHackathonIds, extractMilestones } from '@/components/tracker/milestones';
import { getStoredAuthToken } from '@/lib/teamApi';
import { useTrackedHackathons } from '@/lib/trackerApi';

export default function MyRadar() {
  const token = getStoredAuthToken();
  const [windowHours, setWindowHours] = useState(48);
  const { data, isLoading, isFetching, error, refetch } = useTrackedHackathons(windowHours);

  const conflictHackathonIds = useMemo(
    () => buildConflictHackathonIds(data?.conflicts),
    [data?.conflicts]
  );

  const milestones = useMemo(
    () => extractMilestones(data?.items ?? [], conflictHackathonIds),
    [data?.items, conflictHackathonIds]
  );

  return (
    <Layout>
      <section className="section-surface py-10 md:py-12">
        <div className="container max-w-6xl space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card/80 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                <Radar className="h-3.5 w-3.5 text-primary" />
                My Radar
              </div>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">
                Personal Hackathon Tracker
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground md:text-base">
                Save events, track participation stages, spot overlapping schedules before deadlines hit, and export clean .ics calendars.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {token && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Conflict window</span>
                  <Select
                    value={String(windowHours)}
                    onValueChange={(value) => setWindowHours(Number(value))}
                  >
                    <SelectTrigger aria-label="Deadline proximity window" className="h-9 w-[100px] rounded-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="24">24h</SelectItem>
                      <SelectItem value="48">48h</SelectItem>
                      <SelectItem value="72">72h</SelectItem>
                      <SelectItem value="168">7 days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <Button asChild variant="outline" size="sm" className="rounded-full">
                <Link to="/dashboard/analytics">
                  <BarChart3 className="mr-1.5 h-4 w-4" />
                  Analytics
                </Link>
              </Button>
              <Button asChild size="sm" className="rounded-full bg-primary-gradient">
                <Link to="/hackathons">
                  <Compass className="mr-1.5 h-4 w-4" />
                  Discover
                </Link>
              </Button>
            </div>
          </div>

          {!token ? (
            <Card className="rounded-3xl">
              <CardHeader>
                <CardTitle>Sign in required</CardTitle>
                <CardDescription>
                  Sign in using your HackRadar account to save hackathons, track participation stages, detect deadline conflicts, and sync with personal analytics.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button asChild className="rounded-full bg-primary-gradient">
                  <Link to="/teams">Sign in / Create account</Link>
                </Button>
                <Button asChild variant="outline" className="rounded-full">
                  <Link to="/hackathons">Browse hackathons</Link>
                </Button>
              </CardContent>
            </Card>
          ) : isLoading ? (
            <div className="rounded-3xl border border-dashed border-border/70 bg-card/70 p-16 text-center text-muted-foreground" role="status">
              Loading your tracked hackathons...
            </div>
          ) : error ? (
            <div className="rounded-3xl border border-destructive/40 bg-destructive/5 p-10 text-center" role="alert">
              <h2 className="font-display text-xl font-semibold">Unable to load My Radar</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {error instanceof Error ? error.message : 'Something went wrong while loading your tracker.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="mt-4 rounded-full"
              >
                {isFetching ? 'Retrying...' : 'Retry'}
              </Button>
            </div>
          ) : data && data.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border/70 bg-card/70 p-16 text-center">
              <Bookmark className="mx-auto h-10 w-10 text-primary" />
              <h2 className="mt-4 font-display text-2xl font-bold">Your radar is empty</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                Bookmark hackathons from the discovery grid or any event detail page to track deadlines, check for schedule conflicts, and export calendar files.
              </p>
              <Button asChild className="mt-6 rounded-full bg-primary-gradient">
                <Link to="/hackathons">Explore hackathons</Link>
              </Button>
            </div>
          ) : data ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard
                  icon={Bookmark}
                  label="Total tracked"
                  value={data.summary.total}
                  hint={`${data.summary.byStage.saved} saved · ${data.summary.byStage.completed} completed`}
                />
                <SummaryCard
                  icon={ListChecks}
                  label="Active events"
                  value={data.summary.activeCount}
                  hint={`${data.summary.byStage.registered} registered · ${data.summary.byStage.participating} active`}
                />
                <SummaryCard
                  icon={Clock3}
                  label="Upcoming deadlines"
                  value={data.summary.upcomingDeadlinesCount}
                  hint="Active events with future dates"
                />
                <SummaryCard
                  icon={AlertTriangle}
                  label="Schedule conflicts"
                  value={data.summary.conflictCount}
                  hint={`Within ${data.conflicts.proximityWindowHours}h deadline window`}
                  highlight={data.summary.conflictCount > 0}
                />
              </div>

              <ConflictBanner analysis={data.conflicts} />

              <Tabs defaultValue="pipeline" className="space-y-4">
                <TabsList className="rounded-full">
                  <TabsTrigger value="pipeline" className="rounded-full">
                    <ListChecks className="mr-1.5 h-4 w-4" />
                    Pipeline
                  </TabsTrigger>
                  <TabsTrigger value="calendar" className="rounded-full">
                    <CalendarDays className="mr-1.5 h-4 w-4" />
                    Calendar
                  </TabsTrigger>
                  <TabsTrigger value="timeline" className="rounded-full">
                    <Clock3 className="mr-1.5 h-4 w-4" />
                    Timeline
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="pipeline">
                  <TrackerPipeline
                    items={data.items}
                    conflictHackathonIds={conflictHackathonIds}
                  />
                </TabsContent>
                <TabsContent value="calendar">
                  <TrackerCalendar milestones={milestones} />
                </TabsContent>
                <TabsContent value="timeline">
                  <TrackerTimeline milestones={milestones} />
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </div>
      </section>
    </Layout>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  hint,
  highlight = false,
}: {
  icon: typeof Bookmark;
  label: string;
  value: number;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-3xl border bg-card/90 p-5 shadow-card ${
        highlight ? 'border-amber-500/50 bg-amber-500/5' : 'border-border/70'
      }`}
    >
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        <span>{label}</span>
        <Icon className={`h-4 w-4 ${highlight ? 'text-amber-600 dark:text-amber-400' : 'text-primary'}`} />
      </div>
      <div className="mt-2 font-display text-3xl font-bold">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}
