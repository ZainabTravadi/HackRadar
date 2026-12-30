import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { matchAccessibilityRequirements, type AccessibilityReportDTO } from '@/lib/accessibilityApi';
import { toast } from 'sonner';

const DEFAULT_CLAIMS = JSON.stringify(
  [
    {
      key: 'wheelchair_entrance',
      label: 'Wheelchair-accessible entrance',
      category: 'physical',
      available: true,
      verificationStatus: 'organizer_verified',
      source: 'Official venue page',
    },
    {
      key: 'remote_participation',
      label: 'Remote participation',
      category: 'participation_flexibility',
      available: true,
      verificationStatus: 'organizer_claimed',
      source: 'Event FAQ',
    },
  ],
  null,
  2
);

export default function AccessibilityIntelligence() {
  const token = getStoredAuthToken();
  const [requirementsInput, setRequirementsInput] = useState('Wheelchair-accessible entrance\nLive captions\nRemote participation');
  const [claimsJson, setClaimsJson] = useState(DEFAULT_CLAIMS);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<AccessibilityReportDTO | null>(null);

  const handleCheck = async () => {
    setLoading(true);
    try {
      const claims = JSON.parse(claimsJson);
      const requirements = requirementsInput.split('\n').map((s) => s.trim()).filter(Boolean);
      const res = await matchAccessibilityRequirements({ requirements, claims });
      setReport(res);
      toast.success('Accessibility match report generated.');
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
          <h1 className="text-3xl font-bold tracking-tight">Accessibility & Accommodation Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Compare your private accommodation requirements against verified hackathon accessibility disclosures.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to keep your accommodation requirements private.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Your Requirements & Event Claims</CardTitle>
                <CardDescription>Missing information is never treated as proof that an accommodation is unavailable.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="a11y-requirements">Accommodation Requirements (one per line)</Label>
                  <Textarea id="a11y-requirements" rows={4} value={requirementsInput} onChange={(e) => setRequirementsInput(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="a11y-claims">Event Accessibility Claims (JSON)</Label>
                  <Textarea id="a11y-claims" rows={8} value={claimsJson} onChange={(e) => setClaimsJson(e.target.value)} className="font-mono text-xs" />
                </div>
                <Button onClick={handleCheck} disabled={loading}>
                  {loading ? 'Evaluating…' : 'Check Accessibility Match'}
                </Button>
              </CardContent>
            </Card>

            {report && (
              <div className="space-y-4" aria-live="polite">
                <Card>
                  <CardHeader>
                    <CardTitle>Information Completeness: {report.completenessPercentage}%</CardTitle>
                    <CardDescription>{report.disclaimer}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Progress value={report.completenessPercentage} aria-label="Accessibility information completeness" />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader><CardTitle>Requirement Matches</CardTitle></CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {report.matches.map((m) => (
                      <div key={m.requirement} className="border rounded-md p-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{m.requirement}</span>
                          <Badge variant={m.status === 'confirmed_available' ? 'default' : m.status === 'confirmed_unavailable' ? 'destructive' : 'outline'}>
                            {m.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{m.explanation}</p>
                        {m.source && <p className="text-xs text-muted-foreground">Source: {m.source}</p>}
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
