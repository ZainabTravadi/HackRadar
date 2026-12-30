import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { analyzeCapacityPlan, type PlannerReportDTO } from '@/lib/plannerApi';
import { toast } from 'sonner';

const DEFAULT_EVENTS = JSON.stringify(
  [
    { id: 'h1', title: 'AI Builders Hack', startDate: '2026-05-01', endDate: '2026-05-03', submissionDeadline: '2026-05-03T18:00:00Z', estimatedHours: 16 },
    { id: 'h2', title: 'Web3 Sprint', startDate: '2026-05-02', endDate: '2026-05-04', submissionDeadline: '2026-05-04T18:00:00Z', estimatedHours: 14 },
  ],
  null,
  2
);

export default function CapacityPlanner() {
  const token = getStoredAuthToken();
  const [eventsJson, setEventsJson] = useState(DEFAULT_EVENTS);
  const [hoursPerDay, setHoursPerDay] = useState(4);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [maxCommitments, setMaxCommitments] = useState(2);
  const [warningDays, setWarningDays] = useState(3);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<PlannerReportDTO | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    try {
      const hackathons = JSON.parse(eventsJson);
      const res = await analyzeCapacityPlan({
        hackathons,
        preferences: {
          hoursPerDay,
          daysPerWeek,
          maxSimultaneousCommitments: maxCommitments,
          deadlineWarningDays: warningDays,
        },
      });
      setReport(res);
      toast.success('Capacity and collision analysis complete.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON or request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Deadline Collision & Capacity Planner</h1>
          <p className="text-muted-foreground mt-1">
            Detect overlapping hackathons, compare deadline proximity, and plan commitments within your weekly capacity.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to manage your private planning schedule.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader><CardTitle>Capacity Preferences & Planned Events</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                  <div className="space-y-1.5"><Label>Hours / Day</Label><Input type="number" min={1} max={16} value={hoursPerDay} onChange={(e) => setHoursPerDay(Number(e.target.value))} /></div>
                  <div className="space-y-1.5"><Label>Days / Week</Label><Input type="number" min={1} max={7} value={daysPerWeek} onChange={(e) => setDaysPerWeek(Number(e.target.value))} /></div>
                  <div className="space-y-1.5"><Label>Max Simultaneous</Label><Input type="number" min={1} max={10} value={maxCommitments} onChange={(e) => setMaxCommitments(Number(e.target.value))} /></div>
                  <div className="space-y-1.5"><Label>Warning Window (days)</Label><Input type="number" min={1} max={30} value={warningDays} onChange={(e) => setWarningDays(Number(e.target.value))} /></div>
                </div>
                <Textarea rows={10} value={eventsJson} onChange={(e) => setEventsJson(e.target.value)} className="font-mono text-xs" />
                <Button onClick={handleAnalyze} disabled={loading}>
                  {loading ? 'Analyzing…' : 'Check Collisions & Capacity'}
                </Button>
              </CardContent>
            </Card>

            {report && (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle>Feasibility Score: {report.feasibilityScore}/100</CardTitle>
                      <Badge variant={report.status === 'manageable' ? 'default' : report.status === 'scheduling_conflict' ? 'destructive' : 'secondary'}>
                        {report.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <CardDescription>
                      {report.totalEstimatedHours}h estimated vs {report.weeklyAvailableHours}h weekly capacity · {report.activeCommitments} commitment(s)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Progress value={report.feasibilityScore} />
                    <p className="text-xs text-muted-foreground">{report.disclaimer}</p>
                  </CardContent>
                </Card>

                {report.collisions.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle>Detected Collisions ({report.collisions.length})</CardTitle></CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {report.collisions.map((c, idx) => (
                        <div key={idx} className="border rounded-md p-3 flex flex-wrap items-center justify-between gap-2">
                          <span>{c.details}</span>
                          <Badge variant={c.type === 'identical_deadline' ? 'destructive' : 'outline'}>
                            {c.type.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader><CardTitle>Recommendations</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                      {report.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}
                    </ul>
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
