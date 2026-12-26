import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Code2, Medal, Rocket, Trophy } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getStoredAuthToken } from '@/lib/teamApi';
import {
  fetchPersonalAnalytics,
  type AnalyticsPeriod,
  type PersonalAnalyticsDTO,
} from '@/lib/analyticsApi';

export default function PersonalAnalytics() {
  const token = getStoredAuthToken();
  const [period, setPeriod] = useState<AnalyticsPeriod>('all');
  const [year, setYear] = useState<number>(new Date().getUTCFullYear());
  const [month, setMonth] = useState<number>(new Date().getUTCMonth() + 1);
  const [data, setData] = useState<PersonalAnalyticsDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchPersonalAnalytics(
      {
        period,
        year: period === 'all' ? undefined : year,
        month: period === 'monthly' ? month : undefined,
      },
      controller.signal
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (err.name === 'AbortError') return;
        setError(err.message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [token, period, year, month]);

  const statCards = data
    ? [
        { label: 'Total Hackathons', value: data.overview.registered, icon: Rocket, desc: 'Registered events' },
        { label: 'Participated', value: data.overview.participated, icon: Code2, desc: `${data.overview.participationRate}% participation rate` },
        { label: 'Projects Submitted', value: data.overview.submissions, icon: CheckCircle2, desc: `${data.overview.submissionRate}% submission rate` },
        { label: 'Awards & Wins', value: data.overview.awards, icon: Trophy, desc: 'Verified awards' },
        { label: 'Finalist Positions', value: data.overview.finalistPositions, icon: Medal, desc: 'Verified finalist results' },
        { label: 'Completed', value: data.overview.completed, icon: Award, desc: `${data.overview.ongoing} ongoing` },
      ]
    : [];
  const availableYears = [...new Set([year, ...(data?.availableYears ?? [])])].sort((a, b) => b - a);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Personal Performance Analytics</h1>
            <p className="text-muted-foreground mt-1">
              Track your hackathon participation, submissions, technologies, and verified achievements.
            </p>
          </div>
          {data?.lastUpdated && (
            <p className="text-xs text-muted-foreground">
              Last updated: {new Date(data.lastUpdated).toLocaleString()}
            </p>
          )}
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>
                Authenticate to view your personal hackathon performance analytics.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link to="/teams">Go to Sign In</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="pt-6 flex flex-wrap items-center gap-3">
                {(['all', 'yearly', 'monthly'] as AnalyticsPeriod[]).map((p) => (
                  <Button
                    key={p}
                    size="sm"
                    variant={period === p ? 'default' : 'outline'}
                    onClick={() => setPeriod(p)}
                  >
                    {p === 'all' ? 'All Time' : p === 'yearly' ? 'Yearly' : 'Monthly'}
                  </Button>
                ))}
                {period !== 'all' && (
                  <select
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                )}
                {period === 'monthly' && (
                  <select
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>Month {m}</option>
                    ))}
                  </select>
                )}
              </CardContent>
            </Card>

            {loading && <p className="text-sm text-muted-foreground">Loading analytics…</p>}
            {error && <p className="text-sm text-destructive">{error}</p>}

            {data && !loading && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {statCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <Card key={card.label}>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                          <CardTitle className="text-sm font-medium">{card.label}</CardTitle>
                          <Icon className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold">{card.value}</div>
                          <p className="text-xs text-muted-foreground mt-1">{card.desc}</p>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Participation Trends</CardTitle>
                      <CardDescription>Monthly hackathon participation counts</CardDescription>
                    </CardHeader>
                    <CardContent className="h-64">
                      {data.participation.monthly.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.participation.monthly}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="period" />
                            <YAxis allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <p className="text-sm text-muted-foreground">No participation history recorded for this period.</p>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Most-Used Technologies</CardTitle>
                      <CardDescription>Derived from your project submissions</CardDescription>
                    </CardHeader>
                    <CardContent className="h-64">
                      {data.technologies.mostUsed.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.technologies.mostUsed.slice(0, 8)}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="name" />
                            <YAxis allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <p className="text-sm text-muted-foreground">No technology metadata found in your submissions yet.</p>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>Earned Achievements</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {data.achievements.length > 0 ? (
                      <div className="grid gap-3 md:grid-cols-2">
                        {data.achievements.map((ach) => (
                          <div key={ach.id} className="border rounded-md p-3 space-y-1 text-sm">
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{ach.title}</span>
                              <Badge variant={ach.verified ? 'default' : 'outline'}>
                                {ach.verified ? 'Verified' : 'Recorded'}
                              </Badge>
                            </div>
                            <p className="text-muted-foreground">{ach.description}</p>
                            <p className="text-xs text-muted-foreground">
                              Earned: {new Date(ach.earnedAt).toLocaleDateString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No achievements earned yet.</p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Project Submission History</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {data.projects.length > 0 ? (
                      data.projects.map((proj) => (
                        <div key={proj.id} className="border rounded-md p-3 space-y-2 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-medium">{proj.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {proj.hackathonTitle} · {new Date(proj.submittedAt).toLocaleDateString()}
                              </p>
                            </div>
                            <Badge variant="outline" className="capitalize">{proj.status}</Badge>
                          </div>
                          {proj.technologies.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {proj.technologies.map((tech) => (
                                <Badge key={tech} variant="secondary">{tech}</Badge>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-3 text-xs">
                            {proj.repoUrl && <a href={proj.repoUrl} target="_blank" rel="noreferrer" className="underline text-primary">GitHub Repo</a>}
                            {proj.liveUrl && <a href={proj.liveUrl} target="_blank" rel="noreferrer" className="underline text-primary">Live Demo</a>}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">No project submissions recorded for this period.</p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Participation Timeline</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {data.participation.timeline.length > 0 ? (
                      data.participation.timeline.map((event) => (
                        <div key={event.id} className="flex items-center justify-between border-b pb-2 last:border-0 text-sm">
                          <div>
                            <p className="font-medium">{event.title}</p>
                            <p className="text-xs text-muted-foreground">{new Date(event.date).toLocaleDateString()}</p>
                          </div>
                          <Badge variant="outline" className="capitalize">{event.type}</Badge>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">No activity recorded for this period.</p>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
