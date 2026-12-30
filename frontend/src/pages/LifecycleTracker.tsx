import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { fetchLifecycleSummary, type LifecycleSummaryDTO } from '@/lib/lifecycleApi';
import { toast } from 'sonner';

const DEFAULT_OPPS = JSON.stringify(
  [
    {
      id: 'op-1',
      hackathonId: 'hack-1',
      title: 'HackRadar Spring Hack',
      stage: 'development',
      milestones: [
        { id: 'm1', title: 'Finalize team', completed: true },
        { id: 'm2', title: 'Build MVP', completed: false },
      ],
    },
    {
      id: 'op-2',
      hackathonId: 'hack-2',
      title: 'Global AI Challenge',
      stage: 'submitted',
      milestones: [{ id: 'm3', title: 'Submit demo video', completed: true }],
    },
  ],
  null,
  2
);

export default function LifecycleTracker() {
  const token = getStoredAuthToken();
  const [inputJson, setInputJson] = useState(DEFAULT_OPPS);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<LifecycleSummaryDTO | null>(null);

  const handleCompute = async () => {
    setLoading(true);
    try {
      const opportunities = JSON.parse(inputJson);
      const res = await fetchLifecycleSummary(opportunities);
      setSummary(res);
      toast.success('Lifecycle summary updated.');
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
          <h1 className="text-3xl font-bold tracking-tight">Personal Hackathon Lifecycle Tracker</h1>
          <p className="text-muted-foreground mt-1">
            Track opportunities from discovery through submission and outcomes with milestone progress and conversion analytics.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to manage your tracked opportunities.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader><CardTitle>Tracked Opportunities Input</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Textarea rows={12} value={inputJson} onChange={(e) => setInputJson(e.target.value)} className="font-mono text-xs" />
                <Button onClick={handleCompute} disabled={loading}>
                  {loading ? 'Updating…' : 'Compute Lifecycle Summary'}
                </Button>
              </CardContent>
            </Card>

            {summary && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                  <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Total Tracked</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{summary.overview.totalTracked}</p></CardContent></Card>
                  <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Active</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{summary.overview.active}</p></CardContent></Card>
                  <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Submitted</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{summary.overview.submitted}</p></CardContent></Card>
                  <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Submission Rate</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{summary.conversionRates.submissionRate}%</p></CardContent></Card>
                </div>

                <Card>
                  <CardHeader><CardTitle>Lifecycle Board</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    {summary.opportunities.map((op) => (
                      <div key={op.id} className="border rounded-md p-3 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{op.title}</span>
                          <div className="flex gap-1.5">
                            <Badge variant="default" className="capitalize">{op.stage.replace(/_/g, ' ')}</Badge>
                            <Badge variant="outline" className="capitalize">{op.category}</Badge>
                          </div>
                        </div>
                        <Progress value={op.milestoneProgressPercentage} />
                        <p className="text-xs text-muted-foreground">
                          Milestones: {op.completedMilestones}/{op.totalMilestones} ({op.milestoneProgressPercentage}%)
                        </p>
                      </div>
                    ))}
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
