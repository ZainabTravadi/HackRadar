import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  teamApi,
  getStoredAuthToken,
  setStoredAuthToken,
  type CompatibilityRecommendation,
  type DeveloperProfileDTO,
  type GitHubPreviewDTO,
  type InvitationDTO,
  type SkillGapAnalysisDTO,
  type TeamDTO,
  type TeamSuggestionDTO,
} from '@/lib/teamApi';
import { toast } from 'sonner';

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function TeamFormation() {
  const [searchParams] = useSearchParams();
  const initialHackathon = searchParams.get('hackathon') ?? '';

  const [authToken, setAuthToken] = useState<string | null>(() => getStoredAuthToken());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [profile, setProfile] = useState<DeveloperProfileDTO | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [languages, setLanguages] = useState('');
  const [frameworks, setFrameworks] = useState('');
  const [databases, setDatabases] = useState('');
  const [tools, setTools] = useState('');
  const [domains, setDomains] = useState('');
  const [preferredRoles, setPreferredRoles] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<'beginner' | 'intermediate' | 'advanced' | 'expert'>('intermediate');
  const [availability, setAvailability] = useState<'full_time' | 'part_time' | 'weekends' | 'flexible'>('flexible');
  const [participationMode, setParticipationMode] = useState<'online' | 'in_person' | 'hybrid' | 'flexible'>('flexible');
  const [githubInput, setGithubInput] = useState('');
  const [githubPreview, setGithubPreview] = useState<GitHubPreviewDTO | null>(null);
  const [githubLoading, setGithubLoading] = useState(false);

  const [hackathonQuery, setHackathonQuery] = useState(initialHackathon);
  const [skillFilter, setSkillFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [recommendations, setRecommendations] = useState<CompatibilityRecommendation[]>([]);
  const [matchingLoading, setMatchingLoading] = useState(false);

  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedTeamGap, setSelectedTeamGap] = useState<SkillGapAnalysisDTO | null>(null);
  const [selectedTeamMembers, setSelectedTeamMembers] = useState<Array<{ role: string; profile: DeveloperProfileDTO }>>([]);

  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamHackathon, setNewTeamHackathon] = useState(initialHackathon);
  const [newTeamSize, setNewTeamSize] = useState(4);
  const [newTeamRoles, setNewTeamRoles] = useState('Frontend Developer, Backend Developer');
  const [newTeamSkills, setNewTeamSkills] = useState('React, TypeScript, Node.js, PostgreSQL');

  const [suggestions, setSuggestions] = useState<TeamSuggestionDTO[]>([]);
  const [receivedInvites, setReceivedInvites] = useState<InvitationDTO[]>([]);
  const [sentInvites, setSentInvites] = useState<InvitationDTO[]>([]);

  const hydrateProfileForm = (p: DeveloperProfileDTO | null) => {
    if (!p) return;
    setProfile(p);
    setDisplayName(p.displayName);
    setBio(p.bio ?? '');
    setLanguages(p.languages.join(', '));
    setFrameworks(p.frameworks.join(', '));
    setDatabases(p.databases.join(', '));
    setTools(p.tools.join(', '));
    setDomains(p.domains.join(', '));
    setPreferredRoles(p.preferredRoles.join(', '));
    setExperienceLevel(p.experienceLevel);
    setAvailability(p.availability);
    setParticipationMode(p.participationMode);
    setGithubInput(p.githubUsername ?? p.githubUrl ?? '');
  };

  const loadWorkspace = async () => {
    try {
      const me = await teamApi.me();
      hydrateProfileForm(me.profile);
      const [teamsRes, invitesRes] = await Promise.all([teamApi.getMyTeams(), teamApi.getInvitations()]);
      setTeams(teamsRes.teams);
      setReceivedInvites(invitesRes.received);
      setSentInvites(invitesRes.sent);
      if (teamsRes.teams.length > 0 && !selectedTeamId) {
        setSelectedTeamId(teamsRes.teams[0].id);
      }
    } catch {
      setStoredAuthToken(null);
      setAuthToken(null);
    }
  };

  useEffect(() => {
    if (authToken) {
      void loadWorkspace();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  useEffect(() => {
    if (!selectedTeamId || !authToken) return;
    void teamApi
      .getTeamDetail(selectedTeamId)
      .then((res) => {
        setSelectedTeamGap(res.skillGap);
        setSelectedTeamMembers(res.members.map((m) => ({ role: m.role, profile: m.profile })));
      })
      .catch((err: Error) => toast.error(err.message));
  }, [selectedTeamId, authToken]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    try {
      const res =
        authMode === 'register'
          ? await teamApi.register({ email: authEmail, password: authPassword, displayName: authName })
          : await teamApi.login({ email: authEmail, password: authPassword });
      setStoredAuthToken(res.token);
      setAuthToken(res.token);
      toast.success(authMode === 'register' ? 'Account created!' : 'Signed in!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await teamApi.saveProfile({
        displayName,
        bio,
        languages: parseCsv(languages),
        frameworks: parseCsv(frameworks),
        databases: parseCsv(databases),
        tools: parseCsv(tools),
        domains: parseCsv(domains),
        preferredRoles: parseCsv(preferredRoles),
        experienceLevel,
        availability,
        participationMode,
        githubUrl: githubInput || undefined,
        githubSummary: githubPreview?.summary ?? profile?.githubSummary ?? undefined,
      });
      hydrateProfileForm(res.profile);
      toast.success('Developer profile saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save profile');
    }
  };

  const handleAnalyzeGitHub = async () => {
    if (!githubInput.trim()) return;
    setGithubLoading(true);
    try {
      const res = await teamApi.analyzeGitHub(githubInput.trim());
      setGithubPreview(res.preview);
      toast.success('GitHub analysis ready. Review before applying.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GitHub analysis failed');
    } finally {
      setGithubLoading(false);
    }
  };

  const applyGitHubPreview = () => {
    if (!githubPreview) return;
    const mergedLangs = [...new Set([...parseCsv(languages), ...githubPreview.suggestedLanguages])];
    const mergedDomains = [...new Set([...parseCsv(domains), ...githubPreview.suggestedTopics])];
    setLanguages(mergedLangs.join(', '));
    setDomains(mergedDomains.join(', '));
    toast.success('Imported skills added to the form. Click Save Profile to persist.');
  };

  const handleFindMatches = async () => {
    setMatchingLoading(true);
    try {
      const res = await teamApi.getRecommendations({
        hackathon: hackathonQuery,
        skill: skillFilter,
        role: roleFilter,
        requiredSkills: newTeamSkills,
      });
      setRecommendations(res.recommendations);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load matches');
    } finally {
      setMatchingLoading(false);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await teamApi.createTeam({
        name: newTeamName,
        hackathonSlug: newTeamHackathon,
        targetSize: newTeamSize,
        requiredRoles: parseCsv(newTeamRoles),
        requiredSkills: parseCsv(newTeamSkills),
      });
      setTeams((prev) => [res.team, ...prev]);
      setSelectedTeamId(res.team.id);
      setNewTeamName('');
      toast.success('Team created!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create team');
    }
  };

  const handleSuggestTeams = async () => {
    try {
      const res = await teamApi.suggestTeams({
        hackathonSlug: newTeamHackathon || hackathonQuery,
        targetSize: newTeamSize,
        requiredRoles: parseCsv(newTeamRoles),
        requiredSkills: parseCsv(newTeamSkills),
      });
      setSuggestions(res.suggestions);
      toast.success(`Generated ${res.suggestions.length} balanced team suggestion(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not generate suggestions');
    }
  };

  const handleSendInvite = async (recipientId: string) => {
    if (!selectedTeamId) {
      toast.error('Create or select a team first in the Team Workspace tab.');
      return;
    }
    try {
      await teamApi.sendInvitation({ teamId: selectedTeamId, recipientId });
      toast.success('Invitation sent!');
      const invitesRes = await teamApi.getInvitations();
      setSentInvites(invitesRes.sent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send invitation');
    }
  };

  const handleInvitationAction = async (id: string, action: 'accept' | 'decline' | 'cancel') => {
    try {
      await teamApi.respondInvitation(id, action);
      toast.success(`Invitation ${action}ed.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">AI Team Compatibility & Formation</h1>
            <p className="text-muted-foreground mt-1">
              Discover compatible teammates, analyze skill complementarity, and form balanced hackathon teams.
            </p>
          </div>
          {authToken && (
            <Button
              variant="outline"
              onClick={() => {
                setStoredAuthToken(null);
                setAuthToken(null);
                setProfile(null);
              }}
            >
              Sign out
            </Button>
          )}
        </div>

        {!authToken ? (
          <Card className="max-w-md mx-auto">
            <CardHeader>
              <CardTitle>{authMode === 'login' ? 'Sign in to HackRadar Teams' : 'Create a Developer Account'}</CardTitle>
              <CardDescription>
                Authenticate to manage your skill profile, discover teammates, and form hackathon teams.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-name">Display Name</Label>
                    <Input id="auth-name" value={authName} onChange={(e) => setAuthName(e.target.value)} required />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="auth-email">Email</Label>
                  <Input id="auth-email" type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="auth-password">Password</Label>
                  <Input id="auth-password" type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} minLength={8} required />
                </div>
                <Button type="submit" className="w-full" disabled={authLoading}>
                  {authLoading ? 'Please wait…' : authMode === 'login' ? 'Sign In' : 'Create Account'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                >
                  {authMode === 'login' ? 'Need an account? Register' : 'Already have an account? Sign in'}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Tabs defaultValue="match" className="space-y-6">
            <TabsList className="flex flex-wrap h-auto">
              <TabsTrigger value="match">Find Teammates</TabsTrigger>
              <TabsTrigger value="profile">Developer Profile</TabsTrigger>
              <TabsTrigger value="workspace">Team Workspace</TabsTrigger>
              <TabsTrigger value="formation">Smart Formation</TabsTrigger>
              <TabsTrigger value="invitations">Invitations ({receivedInvites.filter((i) => i.status === 'pending').length})</TabsTrigger>
            </TabsList>

            <TabsContent value="match" className="space-y-4">
              <Card>
                <CardContent className="pt-6 grid gap-3 md:grid-cols-4">
                  <Input placeholder="Hackathon slug or ID (optional)" value={hackathonQuery} onChange={(e) => setHackathonQuery(e.target.value)} />
                  <Input placeholder="Filter by skill (e.g. React)" value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)} />
                  <Input placeholder="Filter by role (e.g. Backend)" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} />
                  <Button onClick={handleFindMatches} disabled={matchingLoading}>
                    {matchingLoading ? 'Matching…' : 'Find Compatible Teammates'}
                  </Button>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                {recommendations.map((rec) => (
                  <Card key={rec.candidate.userId}>
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-lg">{rec.candidate.displayName}</CardTitle>
                        <Badge variant="default">{rec.score}/100</Badge>
                      </div>
                      <CardDescription>
                        {rec.candidate.experienceLevel} · {rec.candidate.availability} · {rec.candidate.participationMode}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      {rec.explanation.map((line, idx) => (
                        <p key={idx} className="text-muted-foreground">{line}</p>
                      ))}
                      <div className="flex flex-wrap gap-1.5">
                        {rec.sharedSkills.slice(0, 4).map((s) => (
                          <Badge key={`shared-${s}`} variant="secondary">Shared: {s}</Badge>
                        ))}
                        {rec.complementarySkills.slice(0, 4).map((s) => (
                          <Badge key={`comp-${s}`} variant="outline">+{s}</Badge>
                        ))}
                      </div>
                      <Button size="sm" onClick={() => handleSendInvite(rec.candidate.userId)}>
                        Invite to Selected Team
                      </Button>
                    </CardContent>
                  </Card>
                ))}
                {!matchingLoading && recommendations.length === 0 && (
                  <p className="text-muted-foreground text-sm">No matches loaded yet. Click "Find Compatible Teammates" to run the engine.</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="profile" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Developer Skill Profile</CardTitle>
                  <CardDescription>Keep your skills and collaboration preferences updated for accurate matching.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Display Name</Label>
                        <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Preferred Roles (comma-separated)</Label>
                        <Input value={preferredRoles} onChange={(e) => setPreferredRoles(e.target.value)} placeholder="Frontend Developer, AI/ML Engineer" />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Bio</Label>
                      <Textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Languages (comma-separated)</Label>
                        <Input value={languages} onChange={(e) => setLanguages(e.target.value)} placeholder="TypeScript, Python" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Frameworks (comma-separated)</Label>
                        <Input value={frameworks} onChange={(e) => setFrameworks(e.target.value)} placeholder="React, Node.js" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Databases (comma-separated)</Label>
                        <Input value={databases} onChange={(e) => setDatabases(e.target.value)} placeholder="PostgreSQL, Redis" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Domains / Interests (comma-separated)</Label>
                        <Input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="AI, DevTools, Web3" />
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label>Experience</Label>
                        <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value as typeof experienceLevel)}>
                          <option value="beginner">Beginner</option>
                          <option value="intermediate">Intermediate</option>
                          <option value="advanced">Advanced</option>
                          <option value="expert">Expert</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Availability</Label>
                        <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={availability} onChange={(e) => setAvailability(e.target.value as typeof availability)}>
                          <option value="flexible">Flexible</option>
                          <option value="full_time">Full-time</option>
                          <option value="part_time">Part-time</option>
                          <option value="weekends">Weekends</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Mode</Label>
                        <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={participationMode} onChange={(e) => setParticipationMode(e.target.value as typeof participationMode)}>
                          <option value="flexible">Flexible</option>
                          <option value="online">Online</option>
                          <option value="in_person">In-person</option>
                          <option value="hybrid">Hybrid</option>
                        </select>
                      </div>
                    </div>

                    <div className="border-t pt-4 space-y-3">
                      <Label>Optional GitHub Profile Integration</Label>
                      <div className="flex gap-2">
                        <Input value={githubInput} onChange={(e) => setGithubInput(e.target.value)} placeholder="GitHub username or URL" />
                        <Button type="button" variant="outline" onClick={handleAnalyzeGitHub} disabled={githubLoading}>
                          {githubLoading ? 'Analyzing…' : 'Analyze GitHub'}
                        </Button>
                      </div>
                      {githubPreview && (
                        <div className="rounded-md border p-4 space-y-2 text-sm">
                          <p className="font-medium">{githubPreview.summary}</p>
                          <p className="text-muted-foreground">{githubPreview.note}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {githubPreview.suggestedLanguages.map((lang) => (
                              <Badge key={lang} variant="secondary">{lang}</Badge>
                            ))}
                          </div>
                          <Button type="button" size="sm" variant="secondary" onClick={applyGitHubPreview}>
                            Apply Suggested Skills to Form
                          </Button>
                        </div>
                      )}
                    </div>

                    <Button type="submit">Save Profile</Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="workspace" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Create a Team</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateTeam} className="grid gap-3 md:grid-cols-2">
                    <Input placeholder="Team name" value={newTeamName} onChange={(e) => setNewTeamName(e.target.value)} required />
                    <Input placeholder="Hackathon slug or UUID" value={newTeamHackathon} onChange={(e) => setNewTeamHackathon(e.target.value)} required />
                    <Input placeholder="Required roles (comma-separated)" value={newTeamRoles} onChange={(e) => setNewTeamRoles(e.target.value)} />
                    <Input placeholder="Required skills (comma-separated)" value={newTeamSkills} onChange={(e) => setNewTeamSkills(e.target.value)} />
                    <Input type="number" min={2} max={10} value={newTeamSize} onChange={(e) => setNewTeamSize(Number(e.target.value))} />
                    <Button type="submit">Create Team</Button>
                  </form>
                </CardContent>
              </Card>

              {teams.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Selected Team & Skill Gap Analysis</CardTitle>
                    <select className="mt-2 max-w-sm h-10 rounded-md border bg-background px-3 text-sm" value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)}>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <div>
                      <p className="font-medium mb-1">Members ({selectedTeamMembers.length})</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedTeamMembers.map((m) => (
                          <Badge key={m.profile.userId} variant="secondary">{m.profile.displayName} ({m.role})</Badge>
                        ))}
                      </div>
                    </div>
                    {selectedTeamGap && (
                      <div className="space-y-2 border-t pt-3">
                        <p className="font-semibold">Team Skill Coverage: {selectedTeamGap.coveragePercentage}%</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedTeamGap.coveredSkills.map((s) => (
                            <Badge key={`cov-${s}`} variant="default">Covered: {s}</Badge>
                          ))}
                          {selectedTeamGap.missingSkills.map((s) => (
                            <Badge key={`miss-${s}`} variant="destructive">Missing: {s}</Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="formation" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Smart Team Formation</CardTitle>
                  <CardDescription>Generate balanced team combinations based on complementary skills and roles.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-3">
                  <Button onClick={handleSuggestTeams}>Generate Balanced Team Suggestions</Button>
                </CardContent>
              </Card>
              <div className="grid gap-4 md:grid-cols-2">
                {suggestions.map((sug, i) => (
                  <Card key={i}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Suggested Team #{i + 1}</CardTitle>
                        <Badge>Balance {sug.balanceScore}/100</Badge>
                      </div>
                      <CardDescription>
                        Avg Compatibility: {sug.averageCompatibility}/100 · Coverage: {sug.skillCoveragePercentage}%
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {sug.explanation.map((line, idx) => (
                        <p key={idx} className="text-muted-foreground">{line}</p>
                      ))}
                      <div className="flex flex-wrap gap-1.5">
                        {sug.members.map((m) => (
                          <Badge key={m.userId} variant="secondary">{m.displayName}</Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="invitations" className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>Received Invitations</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {receivedInvites.map((inv) => (
                    <div key={inv.id} className="border rounded-md p-3 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="font-medium">{inv.teamName ?? 'Team'}</span>
                        <Badge variant="outline">{inv.status}</Badge>
                      </div>
                      <p className="text-muted-foreground">From: {inv.senderName ?? 'Developer'}</p>
                      {inv.status === 'pending' && (
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => handleInvitationAction(inv.id, 'accept')}>Accept</Button>
                          <Button size="sm" variant="outline" onClick={() => handleInvitationAction(inv.id, 'decline')}>Decline</Button>
                        </div>
                      )}
                    </div>
                  ))}
                  {receivedInvites.length === 0 && <p className="text-sm text-muted-foreground">No received invitations.</p>}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Sent Invitations</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {sentInvites.map((inv) => (
                    <div key={inv.id} className="border rounded-md p-3 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="font-medium">{inv.teamName ?? 'Team'}</span>
                        <Badge variant="outline">{inv.status}</Badge>
                      </div>
                      <p className="text-muted-foreground">To: {inv.recipientName ?? 'Developer'}</p>
                      {inv.status === 'pending' && (
                        <Button size="sm" variant="outline" onClick={() => handleInvitationAction(inv.id, 'cancel')}>Cancel</Button>
                      )}
                    </div>
                  ))}
                  {sentInvites.length === 0 && <p className="text-sm text-muted-foreground">No sent invitations.</p>}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </main>
      <Footer />
    </div>
  );
}
