import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { getStoredAuthToken } from '@/lib/teamApi';
import { analyzeWorkload, createWorkloadTask, type WorkloadReportDTO } from '@/lib/workloadApi';
import { toast } from 'sonner';

export default function WorkloadIntelligence() {
  const token = getStoredAuthToken();
  const [teamId, setTeamId] = useState('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskHours, setTaskHours] = useState('');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [report, setReport] = useState<WorkloadReportDTO | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    try {
      if (!/^[0-9a-f-]{36}$/i.test(teamId)) throw new Error('Enter a valid team ID.');
      const result = await analyzeWorkload(teamId);
      setReport(result);
      toast.success('Workload analysis complete.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON or request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTask = async () => {
    if (!/^[0-9a-f-]{36}$/i.test(teamId)) { toast.error('Enter a valid team ID first.'); return; }
    if (!taskTitle.trim()) { toast.error('Task title is required.'); return; }
    setCreating(true);
    try {
      await createWorkloadTask(teamId, { title: taskTitle.trim(), estimatedHours: Number(taskHours) || 0, priority: 'medium', deadline: taskDeadline || undefined });
      setTaskTitle(''); setTaskHours(''); setTaskDeadline('');
      toast.success('Task created.');
      await handleAnalyze();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not create task.'); }
    finally { setCreating(false); }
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
                <CardTitle>Team Workload</CardTitle>
                <CardDescription>Only authenticated team members can view the persisted team task analysis.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Input placeholder="Team ID" value={teamId} onChange={(e) => setTeamId(e.target.value)} />
                <Button onClick={handleAnalyze} disabled={loading}>
                  {loading ? 'Analyzing…' : 'Analyze Team Workload'}
                </Button>
                <div className="grid gap-3 border-t pt-4 md:grid-cols-[2fr_1fr_1fr_auto]">
                  <Input placeholder="New task title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
                  <Input type="number" min="0" placeholder="Estimated hours" value={taskHours} onChange={(e) => setTaskHours(e.target.value)} />
                  <Input type="datetime-local" value={taskDeadline} onChange={(e) => setTaskDeadline(e.target.value)} />
                  <Button variant="outline" onClick={handleCreateTask} disabled={creating}>{creating ? 'Creating…' : 'Create task'}</Button>
                </div>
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
