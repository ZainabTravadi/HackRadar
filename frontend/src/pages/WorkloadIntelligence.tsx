import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { analyzeWorkload, type WorkloadReportDTO } from '@/lib/workloadApi';
import { toast } from 'sonner';

const SAMPLE_PAYLOAD = JSON.stringify(
  {
    members: [
      { id: 'm1', name: 'Member A', availableHours: 16, skills: ['React', 'TypeScript'] },
      { id: 'm2', name: 'Member B', availableHours: 16, skills: ['Node.js', 'PostgreSQL'] },
    ],
    tasks: [
      { id: 't1', title: 'Frontend UI', status: 'in_progress', priority: 'high', estimatedHours: 12, assigneeId: 'm1', requiredSkills: ['React'], dependsOn: [] },
      { id: 't2', title: 'API Integration', status: 'todo', priority: 'high', estimatedHours: 8, assigneeId: null, requiredSkills: ['Node.js'], dependsOn: ['t1'] },
    ],
  },
  null,
  2
);

export default function WorkloadIntelligence() {
  const token = getStoredAuthToken();
  const [payloadText, setPayloadText] = useState(SAMPLE_PAYLOAD);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<WorkloadReportDTO | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    try {
      const parsed = JSON.parse(payloadText);
      const result = await analyzeWorkload(parsed);
      setReport(result);
      toast.success('Workload analysis complete.');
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
          <h1 className="text-3xl font-bold tracking-tight">Team Contribution Equity & Workload Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Calculate member utilization, detect workload imbalances, and get skill-based task allocation recommendations.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to access private team workload analytics.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Team Members & Tasks (JSON Input)</CardTitle>
                <CardDescription>Provide your team capacities and tasks to compute utilization and rebalancing suggestions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea rows={12} value={payloadText} onChange={(e) => setPayloadText(e.target.value)} className="font-mono text-xs" />
                <Button onClick={handleAnalyze} disabled={loading}>
                  {loading ? 'Analyzing…' : 'Analyze Team Workload'}
                </Button>
              </CardContent>
            </Card>

            {report && (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Team Summary — {report.teamSummary.overallUtilizationPercentage}% Utilization</CardTitle>
                    <CardDescription>{report.methodologyNote}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Progress value={Math.min(100, report.teamSummary.overallUtilizationPercentage)} />
                    <div className="grid gap-3 md:grid-cols-2 text-sm">
                      {report.members.map((m) => (
                        <div key={m.memberId} className="border rounded-md p-3 space-y-1">
                          <div className="flex justify-between">
                            <span className="font-medium">{m.name}</span>
                            <Badge variant={m.utilizationPercentage > 100 ? 'destructive' : 'secondary'}>
                              {m.utilizationPercentage}%
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {m.remainingEstimatedHours}h remaining / {m.availableHours}h available ({m.taskCount} tasks)
                          </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {report.imbalances.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle>Imbalance Alerts ({report.imbalances.length})</CardTitle></CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {report.imbalances.map((a) => (
                        <div key={a.id} className="border rounded-md p-3 space-y-1">
                          <div className="flex justify-between">
                            <span className="font-medium">{a.description}</span>
                            <Badge variant={a.severity === 'high' ? 'destructive' : 'outline'}>{a.severity}</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{a.supportingData}</p>
                          <p className="text-xs"><strong>Action:</strong> {a.suggestedAction}</p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                {report.allocations.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle>Skill-Based Allocation Suggestions</CardTitle></CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {report.allocations.map((al) => (
                        <div key={al.taskId} className="border rounded-md p-3">
                          <p className="font-medium">{al.taskTitle} → {al.recommendedMemberName}</p>
                          <p className="text-xs text-muted-foreground">{al.reason}</p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
