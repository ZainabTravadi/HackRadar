import { useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { getStoredAuthToken } from '@/lib/teamApi';
import { evaluateHackathonDecisions, type EvaluatedOpportunityDTO } from '@/lib/decisionApi';
import { toast } from 'sonner';

const DEFAULT_PAYLOAD = JSON.stringify(
  {
    profile: {
      skills: ['React', 'TypeScript', 'Node.js'],
      domains: ['AI', 'Developer Tools'],
      experienceLevel: 'intermediate',
      preferredFormat: 'online',
      isStudent: true,
      availableHours: 24,
    },
    hackathons: [
      {
        id: 'h1',
        title: 'AI DevTools Global Hack',
        themes: ['AI', 'Developer Tools'],
        requiredSkills: ['React', 'TypeScript'],
        format: 'online',
        eligibility: 'open',
        experienceLevel: 'open',
        estimatedHours: 20,
      },
      {
        id: 'h2',
        title: 'Campus Robotics Weekend',
        themes: ['Robotics'],
        requiredSkills: ['C++', 'ROS'],
        format: 'in_person',
        eligibility: 'student_only',
        experienceLevel: 'advanced',
        countryCode: 'US',
        estimatedHours: 36,
      },
    ],
  },
  null,
  2
);

export default function DecisionIntelligence() {
  const token = getStoredAuthToken();
  const [payloadText, setPayloadText] = useState(DEFAULT_PAYLOAD);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<EvaluatedOpportunityDTO[]>([]);

  const handleEvaluate = async () => {
    setLoading(true);
    try {
      const parsed = JSON.parse(payloadText);
      const data = await evaluateHackathonDecisions(parsed);
      setResults(data);
      toast.success(`Evaluated ${data.length} opportunity(ies).`);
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
          <h1 className="text-3xl font-bold tracking-tight">Hackathon Selection Decision Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Compare and prioritize hackathons with explainable suitability scores, eligibility checks, and data coverage indicators.
          </p>
        </div>

        {!token ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>Please sign in via the Teams page to evaluate opportunities against your decision profile.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/teams">Go to Sign In</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader><CardTitle>Decision Profile & Opportunities</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Textarea rows={14} value={payloadText} onChange={(e) => setPayloadText(e.target.value)} className="font-mono text-xs" />
                <Button onClick={handleEvaluate} disabled={loading}>
                  {loading ? 'Evaluating…' : 'Evaluate Opportunities'}
                </Button>
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              {results.map((r) => (
                <Card key={r.hackathonId}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-lg">{r.title}</CardTitle>
                      <Badge variant={r.category === 'strong_match' ? 'default' : r.category === 'low_compatibility' ? 'destructive' : 'secondary'}>
                        {r.category.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <CardDescription>
                      Suitability: {r.suitabilityScore}/100 · Data coverage: {r.dataCoveragePercentage}% · v{r.methodologyVersion}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <Progress value={r.suitabilityScore} />
                    {r.positiveFactors.length > 0 && (
                      <div>
                        <p className="font-medium text-xs">Why this matches</p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground">
                          {r.positiveFactors.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    )}
                    {r.concerns.length > 0 && (
                      <div>
                        <p className="font-medium text-xs">Potential concerns</p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground">
                          {r.concerns.map((c, i) => <li key={i}>{c}</li>)}
                        </ul>
                      </div>
                    )}
                    {r.missingInformation.length > 0 && (
                      <div>
                        <p className="font-medium text-xs">Missing information</p>
                        <ul className="list-disc pl-4 text-xs text-muted-foreground">
                          {r.missingInformation.map((m, i) => <li key={i}>{m}</li>)}
                        </ul>
                      </div>
                    )}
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
