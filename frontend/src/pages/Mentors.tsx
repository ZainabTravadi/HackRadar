import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarClock,
  Check,
  Inbox,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Layout } from '@/components/Layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MentorCard } from '@/components/mentors/MentorCard';
import { MentorDetailDialog } from '@/components/mentors/MentorDetailDialog';
import { MentorProfileForm } from '@/components/mentors/MentorProfileForm';
import { MentorshipAnalytics } from '@/components/mentors/MentorshipAnalytics';
import { RequestDialog } from '@/components/mentors/RequestDialog';
import { RequirementForm } from '@/components/mentors/RequirementForm';
import { SessionWorkspace } from '@/components/mentors/SessionWorkspace';
import {
  EXPERIENCE_LABELS,
  FORMAT_LABELS,
  useFindMentorMatches,
  useMyRequests,
  useMySessions,
  usePublicMentors,
  useRespondToRequest,
  type MentorMatchDTO,
  type MentorProfileDTO,
  type MentorshipRequestDTO,
} from '@/lib/mentorApi';
import { getStoredAuthToken } from '@/lib/teamApi';

function getCurrentUserId(token: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split('.')[0];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { userId?: string };
    return payload.userId ?? null;
  } catch {
    return null;
  }
}

export default function Mentors() {
  const token = getStoredAuthToken();
  const currentUserId = getCurrentUserId(token);

  const [tab, setTab] = useState('discover');
  const [searchQ, setSearchQ] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [expertiseFilter, setExpertiseFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [experienceFilter, setExperienceFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [hasCapacityOnly, setHasCapacityOnly] = useState(false);

  const [selectedMentor, setSelectedMentor] = useState<MentorProfileDTO | null>(null);
  const [profileDetailUserId, setProfileDetailUserId] = useState<string | null>(null);
  const [profileDetailOpen, setProfileDetailOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<MentorMatchDTO[]>([]);
  const [matchTags, setMatchTags] = useState<string[]>([]);
  const [excludedCount, setExcludedCount] = useState(0);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [acceptingRequestId, setAcceptingRequestId] = useState<string | null>(null);
  const [acceptStart, setAcceptStart] = useState('');
  const [acceptEnd, setAcceptEnd] = useState('');
  const [acceptMeetingLink, setAcceptMeetingLink] = useState('');
  const [proposingRequestId, setProposingRequestId] = useState<string | null>(null);
  const [proposalStart, setProposalStart] = useState('');
  const [proposalEnd, setProposalEnd] = useState('');
  const [proposalNote, setProposalNote] = useState('');

  const { data: mentorList, isLoading: loadingMentors } = usePublicMentors({
    q: searchQ || undefined,
    skill: skillFilter || undefined,
    expertise: expertiseFilter || undefined,
    domain: domainFilter || undefined,
    language: languageFilter || undefined,
    experience: experienceFilter,
    format: formatFilter,
    availableOnly,
    hasCapacity: hasCapacityOnly,
  });

  const findMatches = useFindMentorMatches();
  const { data: requestsData } = useMyRequests('all');
  const respondReq = useRespondToRequest();
  const { data: sessionsData } = useMySessions();

  const handleRequestMentor = (mentor: MentorProfileDTO) => {
    if (!token) {
      toast.error('Please sign in first (via Teams) to send mentorship requests.');
      return;
    }
    setSelectedMentor(mentor);
    setRequestOpen(true);
  };

  const handleRunMatch = async (requirementId: string) => {
    setActiveRequirementId(requirementId);
    try {
      const result = await findMatches.mutateAsync({ requirementId, limit: 12 });
      setMatchResults(result.matches);
      setMatchTags(result.projectContextTags);
      setExcludedCount(result.excludedUnavailableCount);
      toast.success(`Found ${result.matches.length} recommended mentor(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to match mentors.');
    }
  };

  const toLocalInput = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const handleViewMentor = (mentor: MentorProfileDTO) => {
    setProfileDetailUserId(mentor.userId);
    setProfileDetailOpen(true);
  };

  const openAcceptPanel = (req: MentorshipRequestDTO) => {
    if (acceptingRequestId === req.id) {
      setAcceptingRequestId(null);
      return;
    }
    setProposingRequestId(null);
    setAcceptingRequestId(req.id);
    setAcceptStart(toLocalInput(req.preferredSlots[0]?.start));
    setAcceptEnd(toLocalInput(req.preferredSlots[0]?.end));
    setAcceptMeetingLink('');
  };

  const handleConfirmAccept = async (req: MentorshipRequestDTO) => {
    if (!acceptStart || !acceptEnd) {
      toast.error('Please select a session start and end time before accepting.');
      return;
    }
    const startDate = new Date(acceptStart);
    const endDate = new Date(acceptEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      toast.error('Please enter valid session dates.');
      return;
    }
    try {
      const res = await respondReq.mutateAsync({
        id: req.id,
        body: {
          action: 'accept',
          selectedSlot: {
            start: startDate.toISOString(),
            end: endDate.toISOString(),
          },
          meetingLink: acceptMeetingLink.trim() || null,
        },
      });
      toast.success('Request accepted and session scheduled.');
      setAcceptingRequestId(null);
      if (res.sessionId) {
        setSelectedSessionId(res.sessionId);
        setTab('sessions');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not accept request.');
    }
  };

  const handleRequestAction = async (id: string, body: Record<string, unknown>, successMsg: string) => {
    try {
      await respondReq.mutateAsync({ id, body });
      toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const mentors = mentorList?.mentors ?? [];
  const requests = requestsData?.requests ?? [];
  const sessions = sessionsData?.sessions ?? [];

  return (
    <Layout>
      <section className="section-surface py-10 md:py-12">
        <div className="container max-w-6xl space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card/80 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                <Users className="h-3.5 w-3.5 text-primary" />
                Mentorship Network
              </div>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">
                Mentor–Participant Matching
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground md:text-base">
                Connect with mentors through transparent skill matching, project-context analysis, and availability-aware scheduling.
              </p>
            </div>
            {!token && (
              <Button asChild variant="outline" size="sm" className="rounded-full">
                <Link to="/teams">Sign in via Teams</Link>
              </Button>
            )}
          </div>

          <Tabs value={tab} onValueChange={setTab} className="space-y-6">
            <TabsList className="flex h-auto flex-wrap gap-1 rounded-2xl p-1">
              <TabsTrigger value="discover" className="rounded-xl">
                <Search className="mr-1.5 h-4 w-4" />
                Discover
              </TabsTrigger>
              <TabsTrigger value="match" className="rounded-xl">
                <Sparkles className="mr-1.5 h-4 w-4" />
                Smart Match
              </TabsTrigger>
              <TabsTrigger value="requests" className="rounded-xl">
                <Inbox className="mr-1.5 h-4 w-4" />
                Requests
              </TabsTrigger>
              <TabsTrigger value="sessions" className="rounded-xl">
                <CalendarClock className="mr-1.5 h-4 w-4" />
                Sessions
              </TabsTrigger>
              <TabsTrigger value="profile" className="rounded-xl">
                <UserCheck className="mr-1.5 h-4 w-4" />
                Mentor Profile
              </TabsTrigger>
              <TabsTrigger value="analytics" className="rounded-xl">
                <BarChart3 className="mr-1.5 h-4 w-4" />
                Analytics
              </TabsTrigger>
            </TabsList>

            <TabsContent value="discover" className="space-y-5">
              <Card className="rounded-3xl">
                <CardContent className="space-y-3 p-4">
                  <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-4">
                    <Input
                      id="mentor-filter-q"
                      name="q"
                      aria-label="Search mentors"
                      placeholder="Search mentors…"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                    />
                    <Input
                      id="mentor-filter-skill"
                      name="skill"
                      aria-label="Filter by skill"
                      placeholder="Skill (e.g., PyTorch)"
                      value={skillFilter}
                      onChange={(e) => setSkillFilter(e.target.value)}
                    />
                    <Input
                      id="mentor-filter-expertise"
                      name="expertise"
                      aria-label="Filter by expertise"
                      placeholder="Expertise (e.g., Deployment)"
                      value={expertiseFilter}
                      onChange={(e) => setExpertiseFilter(e.target.value)}
                    />
                    <Input
                      id="mentor-filter-domain"
                      name="domain"
                      aria-label="Filter by domain"
                      placeholder="Domain (e.g., AI/ML)"
                      value={domainFilter}
                      onChange={(e) => setDomainFilter(e.target.value)}
                    />
                    <Input
                      id="mentor-filter-language"
                      name="language"
                      aria-label="Filter by spoken language"
                      placeholder="Language (e.g., English)"
                      value={languageFilter}
                      onChange={(e) => setLanguageFilter(e.target.value)}
                    />
                    <Select value={experienceFilter} onValueChange={setExperienceFilter}>
                      <SelectTrigger aria-label="Filter by experience level"><SelectValue placeholder="Experience" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All levels</SelectItem>
                        {Object.entries(EXPERIENCE_LABELS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={formatFilter} onValueChange={setFormatFilter}>
                      <SelectTrigger aria-label="Filter by communication format"><SelectValue placeholder="Format" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All formats</SelectItem>
                        {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground md:col-span-2 lg:col-span-1">
                      <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap">
                        <Switch checked={availableOnly} onCheckedChange={setAvailableOnly} />
                        <span>Accepting</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap">
                        <Switch checked={hasCapacityOnly} onCheckedChange={setHasCapacityOnly} />
                        <span>Open capacity</span>
                      </label>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {loadingMentors ? (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading mentors…</p>
              ) : mentors.length === 0 ? (
                <Card className="rounded-3xl p-10 text-center">
                  <p className="text-sm text-muted-foreground">No public mentors match your current filters.</p>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {mentors.map((mentor) => (
                    <MentorCard
                      key={mentor.id}
                      mentor={mentor}
                      onRequest={handleRequestMentor}
                      onViewProfile={handleViewMentor}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="match" className="space-y-6">
              {!token ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">Sign in to save mentorship requirements and run explainable matching.</p>
                </Card>
              ) : (
                <>
                  <RequirementForm onRunMatch={handleRunMatch} />
                  {matchResults.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold">Ranked mentor recommendations</h2>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {matchTags.map((tag) => (
                            <Badge key={tag} variant="outline" className="rounded-full text-xs">
                              {tag}
                            </Badge>
                          ))}
                          {excludedCount > 0 && (
                            <span className="text-xs text-muted-foreground">
                              ({excludedCount} unavailable/full mentor(s) excluded)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {matchResults.map((match) => (
                          <MentorCard
                            key={match.mentor.id}
                            mentor={match.mentor}
                            match={match}
                            onRequest={handleRequestMentor}
                            onViewProfile={handleViewMentor}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </TabsContent>

            <TabsContent value="requests" className="space-y-4">
              {!token ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">Sign in to manage mentorship requests.</p>
                </Card>
              ) : requests.length === 0 ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">No mentorship requests yet.</p>
                </Card>
              ) : (
                <div className="space-y-3">
                  {requests.map((req) => {
                    const isMentor = req.mentorUserId === currentUserId;
                    const isActive = req.status === 'pending' || req.status === 'proposed';
                    return (
                      <Card key={req.id} className="rounded-3xl">
                        <CardHeader className="pb-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-base">
                                {isMentor
                                  ? `From ${req.participantDisplayName}`
                                  : `To ${req.mentorDisplayName}`}
                              </CardTitle>
                              <CardDescription className="mt-0.5">{req.challengeDescription}</CardDescription>
                            </div>
                            <Badge variant="outline" className="capitalize">
                              {req.status}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 pt-0">
                          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            <span>Format: {FORMAT_LABELS[req.format]}</span>
                            {req.preferredSlots.length > 0 && (
                              <span>
                                · Preferred: {new Date(req.preferredSlots[0].start).toLocaleString()}
                              </span>
                            )}
                          </div>
                          {req.projectContext && (
                            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 text-xs">
                              <p className="font-medium">Shared project context</p>
                              <p className="mt-0.5 text-muted-foreground">{req.projectContext.projectIdea}</p>
                            </div>
                          )}
                          {isMentor && isActive && acceptingRequestId === req.id && (
                            <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                              <p className="text-xs font-medium">Confirm session time & optional meeting link</p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <Input
                                  type="datetime-local"
                                  aria-label="Confirmed start time"
                                  value={acceptStart}
                                  onChange={(e) => setAcceptStart(e.target.value)}
                                />
                                <Input
                                  type="datetime-local"
                                  aria-label="Confirmed end time"
                                  value={acceptEnd}
                                  onChange={(e) => setAcceptEnd(e.target.value)}
                                />
                              </div>
                              <Input
                                placeholder="External meeting link (optional, https://...)"
                                value={acceptMeetingLink}
                                onChange={(e) => setAcceptMeetingLink(e.target.value)}
                              />
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  className="rounded-full"
                                  disabled={!acceptStart || !acceptEnd || respondReq.isPending}
                                  onClick={() => void handleConfirmAccept(req)}
                                >
                                  Confirm & schedule
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="rounded-full"
                                  onClick={() => setAcceptingRequestId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          )}
                          {isMentor && isActive && proposingRequestId === req.id && (
                            <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/20 p-3">
                              <div className="grid gap-2 sm:grid-cols-2">
                                <Input
                                  type="datetime-local"
                                  aria-label="Alternative start time"
                                  value={proposalStart}
                                  onChange={(e) => setProposalStart(e.target.value)}
                                />
                                <Input
                                  type="datetime-local"
                                  aria-label="Alternative end time"
                                  value={proposalEnd}
                                  onChange={(e) => setProposalEnd(e.target.value)}
                                />
                              </div>
                              <Input
                                placeholder="Optional note for participant"
                                value={proposalNote}
                                onChange={(e) => setProposalNote(e.target.value)}
                              />
                              <Button
                                size="sm"
                                className="rounded-full"
                                disabled={!proposalStart || !proposalEnd || respondReq.isPending}
                                onClick={() => {
                                  const startIso = new Date(proposalStart).toISOString();
                                  const endIso = new Date(proposalEnd).toISOString();
                                  void handleRequestAction(
                                    req.id,
                                    {
                                      action: 'propose_alternative',
                                      proposedSlots: [{ start: startIso, end: endIso }],
                                      note: proposalNote.trim() || null,
                                    },
                                    'Alternative time slot proposed.'
                                  ).then(() => setProposingRequestId(null));
                                }}
                              >
                                Send alternative proposal
                              </Button>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {isMentor && isActive && (
                              <>
                                <Button size="sm" className="rounded-full" onClick={() => openAcceptPanel(req)}>
                                  <Check className="mr-1 h-3.5 w-3.5" />
                                  Accept
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full"
                                  onClick={() => {
                                    setAcceptingRequestId(null);
                                    setProposingRequestId(proposingRequestId === req.id ? null : req.id);
                                    setProposalStart('');
                                    setProposalEnd('');
                                    setProposalNote('');
                                  }}
                                >
                                  Propose time
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full"
                                  onClick={() =>
                                    void handleRequestAction(req.id, { action: 'decline' }, 'Request declined.')
                                  }
                                >
                                  <X className="mr-1 h-3.5 w-3.5" />
                                  Decline
                                </Button>
                              </>
                            )}
                            {!isMentor && req.status === 'proposed' && req.proposedSlots.map((slot, idx) => (
                              <Button
                                key={`${slot.start}-${idx}`}
                                size="sm"
                                className="rounded-full"
                                onClick={() =>
                                  void handleRequestAction(
                                    req.id,
                                    { action: 'accept_proposal', selectedSlot: slot },
                                    'Proposed slot confirmed.'
                                  )
                                }
                              >
                                Confirm: {new Date(slot.start).toLocaleString()}
                              </Button>
                            ))}
                            {!isMentor && isActive && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="rounded-full"
                                onClick={() =>
                                  void handleRequestAction(req.id, { action: 'cancel' }, 'Request cancelled.')
                                }
                              >
                                Cancel
                              </Button>
                            )}
                            {req.sessionId && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="rounded-full"
                                onClick={() => {
                                  setSelectedSessionId(req.sessionId);
                                  setTab('sessions');
                                }}
                              >
                                Open workspace
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="sessions" className="space-y-4">
              {!token ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">Sign in to access your mentorship session workspaces.</p>
                </Card>
              ) : sessions.length === 0 ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">No confirmed sessions yet.</p>
                </Card>
              ) : (
                <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSessionId(s.id)}
                        className={`w-full rounded-2xl border p-3 text-left transition-colors ${
                          selectedSessionId === s.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border/70 bg-card hover:bg-secondary/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium">{s.title}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">{s.status}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {new Date(s.scheduledStart).toLocaleString()}
                        </p>
                      </button>
                    ))}
                  </div>
                  <div>
                    <SessionWorkspace sessionId={selectedSessionId ?? sessions[0].id} />
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="profile">
              {!token ? (
                <Card className="rounded-3xl p-8 text-center">
                  <p className="text-sm text-muted-foreground">Sign in to create or update your mentor profile.</p>
                </Card>
              ) : (
                <MentorProfileForm />
              )}
            </TabsContent>

            <TabsContent value="analytics">
              <MentorshipAnalytics />
            </TabsContent>
          </Tabs>
        </div>
      </section>

      <RequestDialog
        mentor={selectedMentor}
        requirementId={activeRequirementId}
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onSelectAlternative={(alt) => setSelectedMentor(alt)}
      />

      <MentorDetailDialog
        mentorUserId={profileDetailUserId}
        open={profileDetailOpen}
        onOpenChange={setProfileDetailOpen}
        onRequest={handleRequestMentor}
      />
    </Layout>
  );
}
