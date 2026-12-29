import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  FORMAT_LABELS,
  STAGE_LABELS,
  URGENCY_LABELS,
  splitCommaList,
  useCreateRequirement,
  useDeleteRequirement,
  useMyRequirements,
  useUpdateRequirement,
  type MentoringFormat,
  type MentorshipRequirementDTO,
  type MentorshipStage,
  type MentorshipUrgency,
  type SessionTimeSlot,
} from '@/lib/mentorApi';
import { getStoredAuthToken, teamApi } from '@/lib/teamApi';
import { useTrackedHackathons } from '@/lib/trackerApi';

interface DraftSlot {
  start: string;
  end: string;
}

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function RequirementForm({
  onRunMatch,
}: {
  onRunMatch: (requirementId: string) => void;
}) {
  const token = getStoredAuthToken();
  const { data } = useMyRequirements();
  const { data: trackedData } = useTrackedHackathons();
  const { data: teamsData } = useQuery({
    queryKey: ['teams', 'my-for-mentors'],
    queryFn: () => teamApi.getMyTeams(),
    enabled: Boolean(token),
    retry: false,
  });

  const createReq = useCreateRequirement();
  const updateReq = useUpdateRequirement();
  const deleteReq = useDeleteRequirement();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [hackathonId, setHackathonId] = useState<string>('none');
  const [teamId, setTeamId] = useState<string>('none');
  const [projectIdea, setProjectIdea] = useState('');
  const [technicalChallenges, setTechnicalChallenges] = useState('');
  const [requiredTechnologies, setRequiredTechnologies] = useState('');
  const [learningObjectives, setLearningObjectives] = useState('');
  const [preferredTopics, setPreferredTopics] = useState('');
  const [developmentStage, setDevelopmentStage] = useState<MentorshipStage>('prototype');
  const [urgency, setUrgency] = useState<MentorshipUrgency>('medium');
  const [preferredFormat, setPreferredFormat] = useState<MentoringFormat>('flexible');
  const [spokenLanguages, setSpokenLanguages] = useState('English');
  const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([]);
  const [shareProjectContext, setShareProjectContext] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setHackathonId('none');
    setTeamId('none');
    setProjectIdea('');
    setTechnicalChallenges('');
    setRequiredTechnologies('');
    setLearningObjectives('');
    setPreferredTopics('');
    setDevelopmentStage('prototype');
    setUrgency('medium');
    setPreferredFormat('flexible');
    setSpokenLanguages('English');
    setDraftSlots([]);
    setShareProjectContext(false);
  };

  const startEdit = (req: MentorshipRequirementDTO) => {
    setEditingId(req.id);
    setHackathonId(req.hackathonId ?? 'none');
    setTeamId(req.teamId ?? 'none');
    setProjectIdea(req.projectIdea);
    setTechnicalChallenges(req.technicalChallenges);
    setRequiredTechnologies(req.requiredTechnologies.join(', '));
    setLearningObjectives(req.learningObjectives.join(', '));
    setPreferredTopics(req.preferredTopics.join(', '));
    setDevelopmentStage(req.developmentStage);
    setUrgency(req.urgency);
    setPreferredFormat(req.preferredFormat);
    setSpokenLanguages(req.spokenLanguages.join(', '));
    setDraftSlots(
      req.preferredTimeSlots.map((slot) => ({
        start: toDatetimeLocalValue(slot.start),
        end: toDatetimeLocalValue(slot.end),
      }))
    );
    setShareProjectContext(req.shareProjectContext);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const preferredTimeSlots: SessionTimeSlot[] = [];
    for (const s of draftSlots) {
      if (!s.start || !s.end) continue;
      const startDate = new Date(s.start);
      const endDate = new Date(s.end);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) continue;
      preferredTimeSlots.push({ start: startDate.toISOString(), end: endDate.toISOString() });
    }

    const payload = {
      hackathonId: hackathonId !== 'none' ? hackathonId : null,
      teamId: teamId !== 'none' ? teamId : null,
      projectIdea: projectIdea.trim(),
      technicalChallenges: technicalChallenges.trim(),
      requiredTechnologies: splitCommaList(requiredTechnologies),
      learningObjectives: splitCommaList(learningObjectives),
      preferredTopics: splitCommaList(preferredTopics),
      developmentStage,
      urgency,
      preferredFormat,
      spokenLanguages: splitCommaList(spokenLanguages),
      preferredTimeSlots,
      shareProjectContext,
    };

    try {
      if (editingId) {
        await updateReq.mutateAsync({ id: editingId, body: payload });
        toast.success('Mentorship requirement updated.');
        const id = editingId;
        resetForm();
        onRunMatch(id);
      } else {
        const res = await createReq.mutateAsync(payload);
        toast.success('Mentorship requirement saved.');
        resetForm();
        onRunMatch(res.requirement.id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save requirement.');
    }
  };

  const toggleResolved = async (req: MentorshipRequirementDTO) => {
    try {
      await updateReq.mutateAsync({ id: req.id, body: { isResolved: !req.isResolved } });
      toast.success(req.isResolved ? 'Requirement reopened.' : 'Requirement marked resolved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update requirement.');
    }
  };

  const requirements = data?.requirements ?? [];
  const trackedHackathons = trackedData?.items ?? [];
  const myTeams = teamsData?.teams ?? [];
  const isSaving = createReq.isPending || updateReq.isPending;

  return (
    <div className="space-y-6">
      <Card className="rounded-3xl">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{editingId ? 'Edit mentorship requirement' : 'Describe your mentorship needs'}</CardTitle>
              <CardDescription>
                Submit your project idea, technical challenges, required stack, optional hackathon/team context, and preferred time slots.
              </CardDescription>
            </div>
            {editingId && (
              <Button type="button" variant="ghost" size="sm" onClick={resetForm} className="rounded-full">
                Cancel edit
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {(trackedHackathons.length > 0 || myTeams.length > 0) && (
              <div className="grid gap-4 md:grid-cols-2">
                {trackedHackathons.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Linked hackathon (optional)</Label>
                    <Select value={hackathonId} onValueChange={setHackathonId}>
                      <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {trackedHackathons.map((item) => (
                          <SelectItem key={item.hackathonId} value={item.hackathonId}>
                            {item.hackathon.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {myTeams.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Team request (optional)</Label>
                    <Select value={teamId} onValueChange={setTeamId}>
                      <SelectTrigger><SelectValue placeholder="Individual request" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Individual request</SelectItem>
                        {myTeams.map((team) => (
                          <SelectItem key={team.id} value={team.id}>
                            {team.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="req-idea">Project idea *</Label>
              <Textarea
                id="req-idea"
                required
                rows={2}
                value={projectIdea}
                onChange={(e) => setProjectIdea(e.target.value)}
                placeholder="e.g., AI/ML triage assistant for rural clinics using FastAPI and React"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="req-challenges">Technical challenges *</Label>
              <Textarea
                id="req-challenges"
                required
                rows={2}
                value={technicalChallenges}
                onChange={(e) => setTechnicalChallenges(e.target.value)}
                placeholder="e.g., Optimizing model inference latency and deploying reliably in Docker"
              />
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="req-tech">Required technologies</Label>
                <Input
                  id="req-tech"
                  value={requiredTechnologies}
                  onChange={(e) => setRequiredTechnologies(e.target.value)}
                  placeholder="Python, PyTorch, Docker"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="req-learning">Learning objectives</Label>
                <Input
                  id="req-learning"
                  value={learningObjectives}
                  onChange={(e) => setLearningObjectives(e.target.value)}
                  placeholder="Model deployment, API design"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="req-topics">Preferred topics</Label>
                <Input
                  id="req-topics"
                  value={preferredTopics}
                  onChange={(e) => setPreferredTopics(e.target.value)}
                  placeholder="Deployment, Architecture"
                />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Development stage</Label>
                <Select value={developmentStage} onValueChange={(v) => setDevelopmentStage(v as MentorshipStage)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STAGE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Urgency</Label>
                <Select value={urgency} onValueChange={(v) => setUrgency(v as MentorshipUrgency)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(URGENCY_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Preferred format</Label>
                <Select value={preferredFormat} onValueChange={(v) => setPreferredFormat(v as MentoringFormat)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="req-langs">Spoken languages</Label>
                <Input
                  id="req-langs"
                  value={spokenLanguages}
                  onChange={(e) => setSpokenLanguages(e.target.value)}
                  placeholder="English"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-border/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Preferred session time slots (optional)</p>
                  <p className="text-xs text-muted-foreground">Used for availability-aware mentor matching.</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => setDraftSlots((prev) => [...prev, { start: '', end: '' }])}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add slot
                </Button>
              </div>
              {draftSlots.map((slot, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <Input
                    type="datetime-local"
                    aria-label="Preferred slot start"
                    className="w-auto"
                    value={slot.start}
                    onChange={(e) =>
                      setDraftSlots((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, start: e.target.value } : s))
                      )
                    }
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="datetime-local"
                    aria-label="Preferred slot end"
                    className="w-auto"
                    value={slot.end}
                    onChange={(e) =>
                      setDraftSlots((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, end: e.target.value } : s))
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove preferred slot"
                    onClick={() => setDraftSlots((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
            </div>

            <label className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3 text-sm">
              <span>Allow mentors I request to view full project context</span>
              <Switch checked={shareProjectContext} onCheckedChange={setShareProjectContext} />
            </label>
            <Button type="submit" disabled={isSaving} className="rounded-full bg-primary-gradient px-6">
              <Sparkles className="mr-1.5 h-4 w-4" />
              {isSaving
                ? 'Saving…'
                : editingId
                  ? 'Update & find matching mentors'
                  : 'Save & find matching mentors'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {requirements.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {requirements.map((req: MentorshipRequirementDTO) => (
            <Card key={req.id} className="rounded-3xl">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="line-clamp-1 text-base">{req.projectIdea}</CardTitle>
                    <CardDescription className="mt-0.5 line-clamp-2">{req.technicalChallenges}</CardDescription>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Edit requirement"
                      onClick={() => startEdit(req)}
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete requirement"
                      onClick={() => void deleteReq.mutateAsync(req.id)}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="flex flex-wrap gap-1.5">
                  {req.isResolved && <Badge variant="secondary">Resolved</Badge>}
                  <Badge variant="outline">{STAGE_LABELS[req.developmentStage]}</Badge>
                  <Badge variant="outline">{URGENCY_LABELS[req.urgency]} urgency</Badge>
                  <Badge variant="secondary">{FORMAT_LABELS[req.preferredFormat]}</Badge>
                  {req.teamName && <Badge variant="outline">Team: {req.teamName}</Badge>}
                  {req.hackathonTitle && <Badge variant="outline">{req.hackathonTitle}</Badge>}
                  {req.requiredTechnologies.slice(0, 4).map((t) => (
                    <Badge key={t} variant="secondary">{t}</Badge>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="rounded-full"
                    onClick={() => onRunMatch(req.id)}
                  >
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    Find mentors for this
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => void toggleResolved(req)}
                  >
                    {req.isResolved ? (
                      <>
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reopen
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Mark resolved
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
