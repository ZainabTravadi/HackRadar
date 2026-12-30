import { useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { assessHackathonTrust, type TrustAssessmentReportDTO } from '@/lib/trustApi';
import { toast } from 'sonner';

export default function TrustIntelligence() {
  const [eventTitle, setEventTitle] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerWebsite, setOrganizerWebsite] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [registrationUrl, setRegistrationUrl] = useState('');
  const [hasPublishedRules, setHasPublishedRules] = useState(true);
  const [hasPrizeDetails, setHasPrizeDetails] = useState(true);
  const [hasEligibility, setHasEligibility] = useState(true);
  const [hasFeeDisclosure, setHasFeeDisclosure] = useState(true);
  const [hasSponsorEvidence, setHasSponsorEvidence] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<TrustAssessmentReportDTO | null>(null);

  const handleAssess = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await assessHackathonTrust({
        eventTitle,
        organizerName: organizerName || undefined,
        organizerWebsite: organizerWebsite || undefined,
        contactEmail: contactEmail || undefined,
        registrationUrl: registrationUrl || undefined,
        hasPublishedRules,
        hasPrizeDetails,
        hasEligibility,
        hasFeeDisclosure,
        hasSponsorEvidence,
      });
      setReport(result);
      toast.success('Trust transparency assessment generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Assessment failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Authenticity & Organizer Trust Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Evaluate hackathon listing transparency, domain consistency, and registration link safety with explainable evidence.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Evaluate Hackathon Listing</CardTitle>
            <CardDescription>Limited evidence does not imply fraud; this tool checks transparency signals only.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAssess} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Event Title</Label>
                  <Input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label>Organizer Name</Label>
                  <Input value={organizerName} onChange={(e) => setOrganizerName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Organizer Official Website</Label>
                  <Input value={organizerWebsite} onChange={(e) => setOrganizerWebsite(e.target.value)} placeholder="https://example.org" />
                </div>
                <div className="space-y-1.5">
                  <Label>Public Contact Email</Label>
                  <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="contact@example.org" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Registration URL</Label>
                <Input value={registrationUrl} onChange={(e) => setRegistrationUrl(e.target.value)} placeholder="https://example.org/register" />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasPublishedRules} onChange={(e) => setHasPublishedRules(e.target.checked)} /> Published rules</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasEligibility} onChange={(e) => setHasEligibility(e.target.checked)} /> Eligibility criteria</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasFeeDisclosure} onChange={(e) => setHasFeeDisclosure(e.target.checked)} /> Fee disclosure</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasPrizeDetails} onChange={(e) => setHasPrizeDetails(e.target.checked)} /> Prize details</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={hasSponsorEvidence} onChange={(e) => setHasSponsorEvidence(e.target.checked)} /> Sponsor evidence</label>
              </div>
              <Button type="submit" disabled={loading}>
                {loading ? 'Assessing…' : 'Assess Transparency'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {report && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{report.eventTitle} — Transparency: {report.transparencyScore}/100</CardTitle>
                  <Badge variant={report.assessmentLabel === 'strong_transparency' ? 'default' : report.assessmentLabel === 'moderate_transparency' ? 'secondary' : 'outline'}>
                    {report.assessmentLabel.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <CardDescription>{report.confidenceNote}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Progress value={report.transparencyScore} />
                <div className="grid gap-3 md:grid-cols-2 text-sm">
                  {report.dimensions.map((d) => (
                    <div key={d.dimension} className="border rounded-md p-2.5">
                      <p className="font-medium">{d.dimension}: {d.score}/100</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{d.reason}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground pt-2">{report.disclaimer}</p>
              </CardContent>
            </Card>

            {report.signals.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Signals & Warnings ({report.signals.length})</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.signals.map((s) => (
                    <div key={s.id} className="border rounded-md p-3 space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium">{s.description}</span>
                        <Badge variant={s.severity === 'high' ? 'destructive' : 'outline'}>{s.severity}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground"><strong>Action:</strong> {s.recommendedAction}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {report.missingEvidence.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Missing Evidence</CardTitle></CardHeader>
                <CardContent>
                  <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                    {report.missingEvidence.map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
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
