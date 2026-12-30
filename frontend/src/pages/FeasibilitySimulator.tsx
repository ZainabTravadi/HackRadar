import { useEffect, useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import {
  fetchFeasibilityReports,
  runFeasibilitySimulation,
  saveFeasibilityReport,
  type FeasibilityInput,
  type FeasibilityReportDTO,
  type SavedFeasibilityReport,
} from '@/lib/feasibilityApi';
import { getStoredAuthToken } from '@/lib/teamApi';
import { toast } from 'sonner';

function parseCsv(value: string): string[] {
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export default function FeasibilitySimulator() {
  const [title, setTitle] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [solution, setSolution] = useState('');
  const [featuresInput, setFeaturesInput] = useState('');
  const [durationHours, setDurationHours] = useState(36);
  const [teamSize, setTeamSize] = useState(3);
  const [teamSkillsInput, setTeamSkillsInput] = useState('TypeScript, React, Node.js');
  const [stackInput, setStackInput] = useState('TypeScript, React, PostgreSQL');
  const [apisInput, setApisInput] = useState('');
  const [budgetUsd, setBudgetUsd] = useState(0);
  const [hasDatasets, setHasDatasets] = useState(true);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<FeasibilityReportDTO | null>(null);
  const [lastInput, setLastInput] = useState<FeasibilityInput | null>(null);
  const [savedReports, setSavedReports] = useState<SavedFeasibilityReport[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getStoredAuthToken()) return;
    void fetchFeasibilityReports().then(setSavedReports).catch(() => undefined);
  }, []);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const input: FeasibilityInput = {
        title,
        problemStatement,
        solution,
        coreFeatures: featuresInput.split('\n').map((s) => s.trim()).filter(Boolean),
        durationHours,
        teamSize,
        teamSkills: parseCsv(teamSkillsInput),
        preferredStack: parseCsv(stackInput),
        externalApis: parseCsv(apisInput),
        hasDatasets,
        budgetUsd,
      };
      const res = await runFeasibilitySimulation(input);
      setLastInput(input);
      setReport(res);
      toast.success('Feasibility simulation complete.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!lastInput || !report) return;
    setSaving(true);
    try {
      const saved = await saveFeasibilityReport(lastInput);
      setSavedReports((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      toast.success('Report saved to your account.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sign in to save reports.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Idea Feasibility & Execution Simulator</h1>
          <p className="text-muted-foreground mt-1">
            Evaluate hackathon ideas, simulate time and team constraints, optimize MVP scope, and identify risks.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Idea & Constraints</CardTitle>
            <CardDescription>Adjust parameters anytime to run what-if simulations.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSimulate} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Project Title</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Smart Study Assistant" required />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label>Hours</Label>
                    <Input type="number" min={4} max={336} value={durationHours} onChange={(e) => setDurationHours(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Team Size</Label>
                    <Input type="number" min={1} max={12} value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Budget ($)</Label>
                    <Input type="number" min={0} value={budgetUsd} onChange={(e) => setBudgetUsd(Number(e.target.value))} />
                  </div>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Problem Statement</Label>
                  <Textarea rows={2} value={problemStatement} onChange={(e) => setProblemStatement(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Proposed Solution</Label>
                  <Textarea rows={2} value={solution} onChange={(e) => setSolution(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Core Features (one per line)</Label>
                <Textarea rows={4} value={featuresInput} onChange={(e) => setFeaturesInput(e.target.value)} placeholder={"User auth\nDashboard\nSearch filter\nExport report"} />
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Team Skills (CSV)</Label>
                  <Input value={teamSkillsInput} onChange={(e) => setTeamSkillsInput(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Preferred Stack (CSV)</Label>
                  <Input value={stackInput} onChange={(e) => setStackInput(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>External APIs (CSV)</Label>
                  <Input value={apisInput} onChange={(e) => setApisInput(e.target.value)} placeholder="Stripe, OpenAI" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={hasDatasets} onChange={(e) => setHasDatasets(e.target.checked)} />
                Required datasets are confirmed / available
              </label>
              <Button type="submit" disabled={loading}>
                {loading ? 'Simulating…' : 'Simulate Feasibility'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {report && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{report.title} — Feasibility Score: {report.overallScore}/100</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant={report.verdict === 'high' ? 'default' : report.verdict === 'moderate' ? 'secondary' : 'destructive'} className="capitalize">
                      {report.verdict} feasibility
                    </Badge>
                    <Button type="button" size="sm" variant="outline" disabled={saving} onClick={handleSave}>
                      {saving ? 'Saving…' : 'Save report'}
                    </Button>
                  </div>
                </div>
                <CardDescription>
                  Estimated {report.timeline.totalEstimatedHours}h vs {report.timeline.availableTeamHours}h effective team capacity
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Progress value={report.overallScore} />
                <div className="grid gap-3 md:grid-cols-3 text-sm">
                  {report.dimensions.map((d) => (
                    <div key={d.dimension} className="border rounded-md p-2.5">
                      <p className="font-medium">{d.dimension}: {d.score}/100</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{d.reason}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Requirements & Dependencies</CardTitle></CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2 text-sm">
                <div><p className="font-medium mb-1">Identified requirements</p><ul className="list-disc pl-5 space-y-1">{report.identifiedRequirements.map((item) => <li key={item}>{item}</li>)}</ul></div>
                <div><p className="font-medium mb-1">Dependencies</p><ul className="list-disc pl-5 space-y-1">{report.dependencies.map((item) => <li key={item}>{item}</li>)}</ul></div>
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>Execution Timeline (Estimates)</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.timeline.tasks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between border-b pb-1.5 last:border-0">
                      <span><strong>{t.phase}:</strong> {t.title}</span>
                      <Badge variant="outline">{t.estimatedHours}h</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>MVP Scope Optimization</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.mvpScope.map((m) => (
                    <div key={m.feature} className="flex items-center justify-between border-b pb-1.5 last:border-0">
                      <span>{m.feature}</span>
                      <Badge variant={m.tier === 'must_have' ? 'default' : 'secondary'} className="capitalize">
                        {m.tier.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  ))}
                  {report.mvpScope.length === 0 && <p className="text-muted-foreground">Add core features to see MVP prioritization.</p>}
                </CardContent>
              </Card>
            </div>

            {report.risks.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Risk Register ({report.risks.length})</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.risks.map((r) => (
                    <div key={r.id} className="border rounded-md p-3 space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium">{r.description}</span>
                        <Badge variant={r.severity === 'high' ? 'destructive' : 'outline'}>{r.severity}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground"><strong>Mitigation:</strong> {r.mitigation}</p>
                      <p className="text-xs text-muted-foreground"><strong>Alternative:</strong> {r.alternative}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
      {savedReports.length > 0 && (
        <section className="container pb-10">
          <Card>
            <CardHeader><CardTitle>Saved Reports</CardTitle><CardDescription>Revisit a previous feasibility assessment.</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {savedReports.map((saved) => (
                <div key={saved.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0">
                  <span>{saved.title} · {saved.report.overallScore}/100</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => { setLastInput(saved.input); setReport(saved.report); }}>Open report</Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      )}
      <Footer />
    </div>
  );
}
