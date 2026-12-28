import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { getStoredAuthToken } from '@/lib/teamApi';
import {
  auditorApi,
  type ChecklistItemDTO,
  type GitHubAuditCheckDTO,
  type ReadinessDTO,
  type SubmissionAuditDTO,
  type AuditReportDTO,
} from '@/lib/auditorApi';
import { toast } from 'sonner';

export default function SubmissionAuditor() {
  const [searchParams] = useSearchParams();
  const token = getStoredAuthToken();

  const [audits, setAudits] = useState<SubmissionAuditDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeAudit, setActiveAudit] = useState<SubmissionAuditDTO | null>(null);
  const [items, setItems] = useState<ChecklistItemDTO[]>([]);
  const [readiness, setReadiness] = useState<ReadinessDTO | null>(null);
  const [repoChecks, setRepoChecks] = useState<GitHubAuditCheckDTO[]>([]);
  const [report, setReport] = useState<AuditReportDTO | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string>>({});

  const [hackathonSlug, setHackathonSlug] = useState(searchParams.get('hackathon') ?? '');
  const [projectName, setProjectName] = useState('');
  const [repositoryUrl, setRepositoryUrl] = useState('');

  const [newReqTitle, setNewReqTitle] = useState('');
  const [newReqCategory, setNewReqCategory] = useState('documentation');
  const [newReqMandatory, setNewReqMandatory] = useState(true);

  const loadAudits = async () => {
    if (!token) return;
    try {
      const res = await auditorApi.listAudits();
      setAudits(res.audits);
      if (res.audits.length > 0 && !selectedId) setSelectedId(res.audits[0].id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load audits');
    }
  };

  const loadAuditDetail = async (id: string) => {
    try {
      const res = await auditorApi.getAuditDetail(id);
      setActiveAudit(res.audit);
      setItems(res.items);
      setReadiness(res.readiness);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load audit');
    }
  };

  useEffect(() => {
    void loadAudits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (selectedId && token) void loadAuditDetail(selectedId);
  }, [selectedId, token]);

  const handleCreateAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await auditorApi.createAudit({
        hackathonSlug,
        projectName,
        repositoryUrl: repositoryUrl || undefined,
      });
      setAudits((prev) => [res.audit, ...prev]);
      setSelectedId(res.audit.id);
      setProjectName('');
      setRepositoryUrl('');
      toast.success('Submission audit created.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create audit');
    }
  };

  const handleExtractRequirements = async () => {
    if (!selectedId) return;
    try {
      const res = await auditorApi.analyzeAudit(selectedId);
      toast.success(res.note);
      await loadAuditDetail(selectedId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Extraction failed');
    }
  };

  const handleVerifyRepo = async () => {
    if (!selectedId) return;
    try {
      const res = await auditorApi.verifyRepository(selectedId);
      setRepoChecks(res.githubAudit.checks);
      setReadiness(res.readiness);
      await loadAuditDetail(selectedId);
      toast.success('GitHub repository check completed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Repository check failed');
    }
  };

  const handleReport = async () => {
    if (!selectedId) return;
    try {
      setReport(await auditorApi.getReport(selectedId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load report');
    }
  };

  const handleSaveEdit = async (item: ChecklistItemDTO) => {
    if (!selectedId || !editTitle.trim()) return;
    try {
      await auditorApi.updateChecklistItem(selectedId, item.checklistItemId, {
        title: editTitle.trim(),
        description: editDescription.trim(),
      });
      setEditingId(null);
      await loadAuditDetail(selectedId);
      toast.success('Requirement updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update requirement');
    }
  };

  const handleAddEvidence = async (item: ChecklistItemDTO) => {
    if (!selectedId || !evidenceUrls[item.checklistItemId]?.trim()) return;
    try {
      await auditorApi.addEvidence(selectedId, {
        checklistItemId: item.checklistItemId,
        evidenceType: 'link',
        evidenceUrl: evidenceUrls[item.checklistItemId].trim(),
      });
      setEvidenceUrls((prev) => ({ ...prev, [item.checklistItemId]: '' }));
      await loadAuditDetail(selectedId);
      toast.success('Evidence link added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add evidence');
    }
  };

  const handleAddRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !newReqTitle.trim()) return;
    try {
      await auditorApi.addRequirement(selectedId, {
        title: newReqTitle.trim(),
        category: newReqCategory,
        isMandatory: newReqMandatory,
      });
      setNewReqTitle('');
      await loadAuditDetail(selectedId);
      toast.success('Requirement added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add requirement');
    }
  };

  const handleToggleItem = async (item: ChecklistItemDTO) => {
    if (!selectedId) return;
    const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
    try {
      const res = await auditorApi.updateChecklistItem(selectedId, item.checklistItemId, { status: nextStatus });
      setReadiness(res.readiness);
      setItems((prev) =>
        prev.map((i) => (i.checklistItemId === item.checklistItemId ? { ...i, status: nextStatus } : i))
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update item');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Hackathon Submission Auditor</h1>
          <p className="text-muted-foreground mt-1">
            Audit your project deliverables against hackathon requirements and verify repository readiness.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to create and manage submission audits.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader><CardTitle>Start a New Submission Audit</CardTitle></CardHeader>
              <CardContent>
                <form onSubmit={handleCreateAudit} className="grid gap-3 md:grid-cols-4">
                  <Input placeholder="Hackathon slug or ID" value={hackathonSlug} onChange={(e) => setHackathonSlug(e.target.value)} required />
                  <Input placeholder="Project name" value={projectName} onChange={(e) => setProjectName(e.target.value)} required />
                  <Input placeholder="GitHub repo URL (optional)" value={repositoryUrl} onChange={(e) => setRepositoryUrl(e.target.value)} />
                  <Button type="submit">Audit My Submission</Button>
                </form>
              </CardContent>
            </Card>

            {audits.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <Label>Active Audit:</Label>
                <select className="h-10 rounded-md border bg-background px-3 text-sm" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                  {audits.map((a) => (
                    <option key={a.id} value={a.id}>{a.projectName} ({a.readinessScore}%)</option>
                  ))}
                </select>
                <Button variant="outline" onClick={handleExtractRequirements}>Extract Baseline Requirements</Button>
                {activeAudit?.repositoryUrl && (
                  <Button variant="secondary" onClick={handleVerifyRepo}>Verify GitHub Repo</Button>
                )}
                <Button variant="outline" onClick={handleReport}>View Readiness Report</Button>
              </div>
            )}

            {report && (
              <Card>
                <CardHeader>
                  <CardTitle>Submission Readiness Report</CardTitle>
                  <CardDescription>
                    {report.hackathon?.submissionDeadline
                      ? `Submission deadline: ${new Date(report.hackathon.submissionDeadline).toLocaleString()}`
                      : 'No submission deadline is available for this hackathon.'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {report.recommendations.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-5 text-sm">
                      {report.recommendations.map((recommendation) => <li key={recommendation}>{recommendation}</li>)}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">No outstanding recommendations.</p>}
                </CardContent>
              </Card>
            )}

            {readiness && (
              <Card>
                <CardHeader>
                  <CardTitle>Submission Readiness Overview</CardTitle>
                  <CardDescription>{readiness.explanation}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Progress value={readiness.readinessScore} />
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                    <div>Readiness Score: <strong>{readiness.readinessScore}%</strong></div>
                    <div>Mandatory Verified: <strong>{readiness.mandatoryVerified}/{readiness.mandatoryTotal}</strong></div>
                    <div>Pending Items: <strong>{readiness.pendingCount}</strong></div>
                    <div>Unverified Items: <strong>{readiness.unverifiedCount}</strong></div>
                  </div>
                </CardContent>
              </Card>
            )}

            {repoChecks.length > 0 && (
              <Card>
                <CardHeader><CardTitle>GitHub Repository Audit Results</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {repoChecks.map((c) => (
                    <div key={c.check} className="flex items-center justify-between border-b pb-2 last:border-0">
                      <div>
                        <p className="font-medium">{c.check}</p>
                        <p className="text-xs text-muted-foreground">{c.details}</p>
                      </div>
                      <Badge variant={c.status === 'passed' ? 'default' : c.status === 'failed' ? 'destructive' : 'outline'}>
                        {c.status}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {selectedId && (
              <Card>
                <CardHeader><CardTitle>Requirements Checklist</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <form onSubmit={handleAddRequirement} className="grid gap-3 md:grid-cols-4">
                    <Input placeholder="Add custom requirement" value={newReqTitle} onChange={(e) => setNewReqTitle(e.target.value)} required />
                    <select className="h-10 rounded-md border bg-background px-3 text-sm" value={newReqCategory} onChange={(e) => setNewReqCategory(e.target.value)}>
                      <option value="documentation">Documentation</option>
                      <option value="repository">Repository</option>
                      <option value="demo_video">Demo Video</option>
                      <option value="pitch_deck">Pitch Deck</option>
                      <option value="deployment">Live Deployment</option>
                      <option value="technical">Technical</option>
                      <option value="team">Team Info</option>
                      <option value="additional">Additional</option>
                    </select>
                    <select className="h-10 rounded-md border bg-background px-3 text-sm" value={newReqMandatory ? 'yes' : 'no'} onChange={(e) => setNewReqMandatory(e.target.value === 'yes')}>
                      <option value="yes">Mandatory</option>
                      <option value="no">Optional</option>
                    </select>
                    <Button type="submit">Add Requirement</Button>
                  </form>

                  <div className="space-y-2">
                    {items.map((item) => (
                      <div key={item.checklistItemId} className="border rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div>
                          {editingId === item.checklistItemId ? (
                            <div className="space-y-2">
                              <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Requirement title" />
                              <Input value={editDescription} onChange={(e) => setEditDescription(e.target.value)} aria-label="Requirement description" />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => void handleSaveEdit(item)}>Save</Button>
                                <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                              </div>
                            </div>
                          ) : <div className="flex items-center gap-2">
                            <span className="font-medium">{item.title}</span>
                            <Badge variant={item.isMandatory ? 'default' : 'secondary'}>
                              {item.isMandatory ? 'Mandatory' : 'Optional'}
                            </Badge>
                            <Badge variant="outline">{item.verificationStatus}</Badge>
                          </div>}
                          {item.description && <p className="text-xs text-muted-foreground mt-1">{item.description}</p>}
                          {item.sourceUrl && <a className="text-xs text-primary underline" href={item.sourceUrl} target="_blank" rel="noreferrer">View source</a>}
                          <div className="mt-2 flex flex-wrap gap-2">
                            {item.evidence.map((evidence) => <a key={evidence.id} className="text-xs text-muted-foreground underline" href={evidence.evidenceUrl} target="_blank" rel="noreferrer">Evidence link</a>)}
                            <Input className="h-8 w-64" placeholder="Add evidence URL" value={evidenceUrls[item.checklistItemId] ?? ''} onChange={(e) => setEvidenceUrls((prev) => ({ ...prev, [item.checklistItemId]: e.target.value }))} />
                            <Button size="sm" variant="outline" onClick={() => void handleAddEvidence(item)}>Add Evidence</Button>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="ghost" onClick={() => { setEditingId(item.checklistItemId); setEditTitle(item.title); setEditDescription(item.description ?? ''); }}>Edit</Button>
                          <Button size="sm" variant={item.status === 'completed' ? 'secondary' : 'outline'} onClick={() => handleToggleItem(item)}>
                            {item.status === 'completed' ? 'Mark Pending' : 'Mark Complete'}
                          </Button>
                        </div>
                      </div>
                    ))}
                    {items.length === 0 && (
                      <p className="text-sm text-muted-foreground">No requirements yet. Extract baseline requirements or add a custom requirement above.</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
