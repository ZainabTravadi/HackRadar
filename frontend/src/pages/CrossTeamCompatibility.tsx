import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { findCrossTeamMatches, type CrossTeamMatchDTO } from '@/lib/crossTeamApi';
import { toast } from 'sonner';

const DEFAULT_PAYLOAD = JSON.stringify(
  {
    requester: {
      id: 'me',
      displayName: 'You',
      skills: ['React', 'TypeScript'],
      roles: ['Frontend Developer'],
      interests: ['AI', 'Developer Tools'],
      timezoneOffsetHours: 5.5,
      availableDays: ['Saturday', 'Sunday'],
      collaborationMode: 'hybrid',
      experienceLevel: 'intermediate',
    },
    candidates: [
      {
        id: 'c1',
        displayName: 'Candidate A',
        skills: ['Python', 'PostgreSQL', 'FastAPI'],
        roles: ['Backend Developer', 'AI/ML Engineer'],
        interests: ['AI', 'Healthcare'],
        timezoneOffsetHours: 5.5,
        availableDays: ['Saturday', 'Sunday'],
        collaborationMode: 'hybrid',
        experienceLevel: 'intermediate',
      },
    ],
  },
  null,
  2
);

export default function CrossTeamCompatibility() {
  const token = getStoredAuthToken();
  const [payloadText, setPayloadText] = useState(DEFAULT_PAYLOAD);
  const [loading, setLoading] = useState(false);
  const [matches, setMatches] = useState<CrossTeamMatchDTO[]>([]);

  const handleMatch = async () => {
    setLoading(true);
    try {
      const parsed = JSON.parse(payloadText);
      const result = await findCrossTeamMatches(parsed);
      setMatches(result);
      toast.success(`Found ${result.length} match(es).`);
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
          <h1 className="text-3xl font-bold tracking-tight">Cross-Hackathon Team Compatibility Engine</h1>
          <p className="text-muted-foreground mt-1">
            Discover complementary teammates across hackathons using skills, availability, timezone overlap, and shared interests.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to run compatibility matching.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Compatibility Profile Input</CardTitle>
                <CardDescription>Missing fields are treated neutrally rather than as incompatibility.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea rows={14} value={payloadText} onChange={(e) => setPayloadText(e.target.value)} className="font-mono text-xs" />
                <Button onClick={handleMatch} disabled={loading}>
                  {loading ? 'Matching…' : 'Compute Compatibility'}
                </Button>
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              {matches.map((m) => (
                <Card key={m.candidateId}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">{m.candidateName}</CardTitle>
                      <Badge>{m.score}/100</Badge>
                    </div>
                    <CardDescription>{m.explanation}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex flex-wrap gap-1.5">
                      {m.complementaryRoles.map((r) => <Badge key={r} variant="default">{r}</Badge>)}
                      {m.complementarySkills.map((s) => <Badge key={s} variant="secondary">+{s}</Badge>)}
                      {m.sharedInterests.map((i) => <Badge key={i} variant="outline">{i}</Badge>)}
                    </div>
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {m.breakdown.map((b) => (
                        <p key={b.dimension}><strong>{b.dimension}:</strong> {b.score}/100 ({b.weight}%) — {b.reason}</p>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
