import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getStoredAuthToken } from '@/lib/teamApi';
import {
  learningApi,
  type RoadmapDTO,
  type RoadmapMilestoneDTO,
  type RoadmapProgressDTO,
  type SkillGapResultDTO,
  type UserSkillDTO,
} from '@/lib/learningApi';
import { toast } from 'sonner';

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function LearningRoadmap() {
  const token = getStoredAuthToken();

  const [skills, setSkills] = useState<UserSkillDTO[]>([]);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState<UserSkillDTO['category']>('language');
  const [newSkillProficiency, setNewSkillProficiency] = useState<UserSkillDTO['proficiencyLevel']>('beginner');

  const [targetType, setTargetType] = useState<'hackathon' | 'role' | 'goal' | 'category'>('role');
  const [targetLabel, setTargetLabel] = useState('Full-Stack Developer');
  const [targetSkillsInput, setTargetSkillsInput] = useState('TypeScript, React, Node.js, PostgreSQL, Docker');
  const prevTargetType = useRef(targetType);

  // #363: hackathon mode compares against the hackathon's stored themes, so the
  // default skill list must not override the theme-based analysis. Reset only
  // when entering or leaving hackathon mode, preserving custom skills entered
  // for role/goal targets.
  useEffect(() => {
    const enteringLeavingHackathon = prevTargetType.current === 'hackathon' || targetType === 'hackathon';
    if (enteringLeavingHackathon) {
      setTargetSkillsInput(targetType === 'hackathon' ? '' : 'TypeScript, React, Node.js, PostgreSQL, Docker');
    }
    prevTargetType.current = targetType;
  }, [targetType]);
  const [hackathonRef, setHackathonRef] = useState('');
  const [gapResult, setGapResult] = useState<SkillGapResultDTO | null>(null);

  const [roadmaps, setRoadmaps] = useState<RoadmapDTO[]>([]);
  const [activeRoadmapId, setActiveRoadmapId] = useState('');
  const [activeMilestones, setActiveMilestones] = useState<RoadmapMilestoneDTO[]>([]);
  const [activeProgress, setActiveProgress] = useState<RoadmapProgressDTO | null>(null);
  // #364: truncation metadata is scoped to the roadmap it was generated for.
  const [truncatedSkillsMap, setTruncatedSkillsMap] = useState<Record<string, string[]>>({});
  const truncatedSkills = truncatedSkillsMap[activeRoadmapId] ?? [];

  const loadData = async () => {
    if (!token) return;
    try {
      const [skillsRes, roadmapsRes] = await Promise.all([
        learningApi.listSkills(),
        learningApi.listRoadmaps(),
      ]);
      setSkills(skillsRes.skills);
      setRoadmaps(roadmapsRes.roadmaps);
      if (roadmapsRes.roadmaps.length > 0 && !activeRoadmapId) {
        setActiveRoadmapId(roadmapsRes.roadmaps[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load learning data');
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!activeRoadmapId || !token) return;
    void learningApi
      .getRoadmapDetail(activeRoadmapId)
      .then((res) => {
        setActiveMilestones(res.milestones);
        setActiveProgress(res.progress);
      })
      .catch((err: Error) => toast.error(err.message));
  }, [activeRoadmapId, token]);

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    try {
      const res = await learningApi.addSkill({
        skillName: newSkillName.trim(),
        category: newSkillCategory,
        proficiencyLevel: newSkillProficiency,
      });
      setSkills((prev) => [...prev, res.skill]);
      setNewSkillName('');
      toast.success('Skill added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add skill');
    }
  };

  const handleDeleteSkill = async (id: string) => {
    try {
      await learningApi.deleteSkill(id);
      setSkills((prev) => prev.filter((s) => s.id !== id));
      toast.success('Skill removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove skill');
    }
  };

  const handleAnalyze = async () => {
    if (targetType === 'hackathon' && !hackathonRef?.trim()) {
      toast.error('Hackathon slug or ID is required when target type is Hackathon.');
      return;
    }
    try {
      const res = await learningApi.analyzeGap({
        targetType,
        targetId: targetType === 'hackathon' ? hackathonRef : undefined,
        targetLabel,
        requiredSkills: parseCsv(targetSkillsInput),
      });
      setGapResult(res.analysis);
      toast.success('Skill gap analysis complete.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed');
    }
  };

  const handleGenerateRoadmap = async () => {
    if (targetType === 'hackathon' && !hackathonRef?.trim()) {
      toast.error('Hackathon slug or ID is required when target type is Hackathon.');
      return;
    }
    try {
      const res = await learningApi.generateRoadmap({
        targetType,
        targetId: targetType === 'hackathon' ? hackathonRef : undefined,
        targetLabel,
        requiredSkills: parseCsv(targetSkillsInput),
      });
      setRoadmaps((prev) => [res.roadmap, ...prev]);
      setActiveRoadmapId(res.roadmap.id);
      setActiveMilestones(res.milestones);
      setGapResult(res.analysis);
      setTruncatedSkillsMap((prev) => ({ ...prev, [res.roadmap.id]: res.truncatedSkills ?? [] }));
      toast.success('Learning roadmap generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Roadmap generation failed');
    }
  };

  const handleDeleteRoadmap = async () => {
    if (!activeRoadmapId) return;
    const deletedId = activeRoadmapId;
    try {
      await learningApi.deleteRoadmap(deletedId);
      setRoadmaps((prev) => prev.filter((r) => r.id !== deletedId));
      setTruncatedSkillsMap((prev) => {
        const next = { ...prev };
        delete next[deletedId];
        return next;
      });
      // Clear details only if the deleted roadmap is still selected.
      if (activeRoadmapId === deletedId) {
        const remaining = roadmaps.filter((r) => r.id !== deletedId);
        setActiveRoadmapId(remaining[0]?.id ?? '');
        setActiveMilestones([]);
        setActiveProgress(null);
      }
      toast.success('Roadmap deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete roadmap');
    }
  };

  const handleMilestoneStatus = async (
    milestoneId: string,
    status: 'not_started' | 'in_progress' | 'completed'
  ) => {
    if (!activeRoadmapId) return;
    try {
      const res = await learningApi.updateMilestoneProgress(activeRoadmapId, milestoneId, status);
      setActiveMilestones((prev) =>
        prev.map((m) => (m.id === milestoneId ? res.milestone : m))
      );
      setActiveProgress(res.progress);
      toast.success('Progress updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update progress');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Skill Gap Analysis & Learning Roadmap</h1>
          <p className="text-muted-foreground mt-1">
            Track your technical skills, compare against goals or hackathons, and follow a personalized roadmap.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>
                Please sign in via the Teams page to manage your skills and save learning roadmaps.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link to="/teams">Go to Sign In</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Tabs defaultValue="skills" className="space-y-6">
            <TabsList className="flex flex-wrap h-auto">
              <TabsTrigger value="skills">Skill Overview</TabsTrigger>
              <TabsTrigger value="gap">Skill Gap Analysis</TabsTrigger>
              <TabsTrigger value="roadmap">Learning Roadmap</TabsTrigger>
              <TabsTrigger value="progress">Learning Progress</TabsTrigger>
              <TabsTrigger value="readiness">Hackathon Readiness</TabsTrigger>
            </TabsList>

            <TabsContent value="skills" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Add Technical Skill</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddSkill} className="grid gap-3 md:grid-cols-4">
                    <Input placeholder="Skill (e.g. TypeScript)" value={newSkillName} onChange={(e) => setNewSkillName(e.target.value)} required />
                    <select className="h-10 rounded-md border bg-background px-3 text-sm" value={newSkillCategory} onChange={(e) => setNewSkillCategory(e.target.value as UserSkillDTO['category'])}>
                      <option value="language">Language</option>
                      <option value="framework">Framework</option>
                      <option value="database">Database</option>
                      <option value="cloud">Cloud</option>
                      <option value="ai_ml">AI / ML</option>
                      <option value="devops">DevOps</option>
                      <option value="tool">Tool</option>
                      <option value="other">Other</option>
                    </select>
                    <select className="h-10 rounded-md border bg-background px-3 text-sm" value={newSkillProficiency} onChange={(e) => setNewSkillProficiency(e.target.value as UserSkillDTO['proficiencyLevel'])}>
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                    <Button type="submit">Add Skill</Button>
                  </form>
                </CardContent>
              </Card>

              <div className="grid gap-3 md:grid-cols-3">
                {skills.map((skill) => (
                  <Card key={skill.id}>
                    <CardContent className="pt-4 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{skill.skillName}</p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {skill.category.replace('_', '/')} · {skill.proficiencyLevel} · {skill.evidenceSource}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteSkill(skill.id)}>
                        Remove
                      </Button>
                    </CardContent>
                  </Card>
                ))}
                {skills.length === 0 && (
                  <p className="text-sm text-muted-foreground">No skills added yet. Add your first skill above.</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="gap" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Analyze Skill Gaps</CardTitle>
                  <CardDescription>Compare your declared skills against a role, goal, category, or hackathon.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Target Type</Label>
                      <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={targetType} onChange={(e) => setTargetType(e.target.value as typeof targetType)}>
                        <option value="role">Target Role</option>
                        <option value="goal">Learning Goal</option>
                        <option value="category">Technology Category</option>
                        <option value="hackathon">Hackathon</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Target Label</Label>
                      <Input value={targetLabel} onChange={(e) => setTargetLabel(e.target.value)} />
                    </div>
                  </div>
                  {targetType === 'hackathon' && (
                    <div className="space-y-1.5">
                      <Label>Hackathon Slug or ID</Label>
                      <Input value={hackathonRef} onChange={(e) => setHackathonRef(e.target.value)} placeholder="e.g. hackradar-ai-2026" />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label>Target Skills (comma-separated)</Label>
                    <Input value={targetSkillsInput} onChange={(e) => setTargetSkillsInput(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={handleAnalyze}>Analyze Gaps</Button>
                    <Button variant="secondary" onClick={handleGenerateRoadmap}>Generate Learning Roadmap</Button>
                  </div>
                </CardContent>
              </Card>

              {gapResult && (
                <Card>
                  <CardHeader>
                    <CardTitle>{gapResult.targetLabel}</CardTitle>
                    <CardDescription>{gapResult.summary}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    {gapResult.requirementsIncomplete && gapResult.incompleteReason && (
                      <p className="text-amber-600 dark:text-amber-400">{gapResult.incompleteReason}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {gapResult.matchedSkills.map((s) => (
                        <Badge key={`m-${s}`} variant="default">Matched: {s}</Badge>
                      ))}
                      {gapResult.partialSkills.map((s) => (
                        <Badge key={`p-${s.skill}`} variant="secondary">Partial ({s.priority}): {s.skill}</Badge>
                      ))}
                      {gapResult.missingSkills.map((s) => (
                        <Badge key={`x-${s.skill}`} variant="destructive">Missing ({s.priority}): {s.skill}</Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="roadmap" className="space-y-4">
              {roadmaps.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select className="h-10 rounded-md border bg-background px-3 text-sm" value={activeRoadmapId} onChange={(e) => setActiveRoadmapId(e.target.value)}>
                    {roadmaps.map((r) => (
                      <option key={r.id} value={r.id}>{r.title}</option>
                    ))}
                  </select>
                  <Button type="button" variant="outline" size="sm" onClick={handleDeleteRoadmap} disabled={!activeRoadmapId}>
                    Delete roadmap
                  </Button>
                </div>
              )}
              <div className="space-y-3">
                {activeMilestones.map((m) => (
                  <Card key={m.id}>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">{m.phase} · {m.estimatedDuration}</p>
                          <CardTitle className="text-lg">{m.title}</CardTitle>
                        </div>
                        <select
                          className="h-9 rounded-md border bg-background px-2 text-xs"
                          value={m.status}
                          onChange={(e) => handleMilestoneStatus(m.id, e.target.value as RoadmapMilestoneDTO['status'])}
                        >
                          <option value="not_started">Not Started</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {m.description && <p className="text-muted-foreground">{m.description}</p>}
                      {m.resources.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {m.resources.map((r) => (
                            <a key={r.url} href={r.url} target="_blank" rel="noreferrer" className="underline text-primary text-xs">
                              {r.title} ({r.cost})
                            </a>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
                {activeMilestones.length === 0 && (
                  <p className="text-sm text-muted-foreground">No roadmap selected yet. Run a Skill Gap Analysis and click "Generate Learning Roadmap".</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="progress">
              <Card>
                <CardHeader>
                  <CardTitle>Overall Roadmap Progress</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {activeProgress ? (
                    <>
                      <Progress value={activeProgress.completionPercentage} />
                      <p className="text-sm font-medium">{activeProgress.completionPercentage}% completed</p>
                      <div className="grid grid-cols-3 gap-4 text-sm">
                        <div>Completed: <strong>{activeProgress.completed}</strong></div>
                        <div>In Progress: <strong>{activeProgress.inProgress}</strong></div>
                        <div>Remaining: <strong>{activeProgress.remaining}</strong></div>
                      </div>
                      {truncatedSkills.length > 0 && (
                        <p className="text-sm text-muted-foreground">
                          Progress is against covered skills. Not covered: {truncatedSkills.join(', ')}.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Select or generate a roadmap to view progress.</p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="readiness">
              <Card>
                <CardHeader>
                  <CardTitle>Hackathon Readiness</CardTitle>
                  <CardDescription>
                    Enter a hackathon slug or ID in the Skill Gap Analysis tab to compare its stored themes against your skills. Readiness is informational only and does not guarantee selection or winning.
                  </CardDescription>
                </CardHeader>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </main>
      <Footer />
    </div>
  );
}
