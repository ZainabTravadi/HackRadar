import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { analyzeOwnershipAndLicense, type RiskReportDTO } from '@/lib/riskAnalyzerApi';
import { toast } from 'sonner';

const LICENSE_OPTIONS = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MPL-2.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'Unlicense',
  'CC0-1.0',
];

function parseDeps(raw: string): Array<{ name: string; license?: string }> {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, license] = line.split(':').map((s) => s.trim());
      return { name, license: license || undefined };
    })
    .filter((d) => Boolean(d.name));
}

export default function RiskAnalyzer() {
  const [searchParams] = useSearchParams();
  const hackathonSlug = searchParams.get('hackathon');
  const [termsText, setTermsText] = useState('');
  const [sourceUrl, setSourceUrl] = useState(() => searchParams.get('sourceUrl') ?? '');
  const [projectLicense, setProjectLicense] = useState('MIT');
  const [depsInput, setDepsInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<RiskReportDTO | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    try {
      const result = await analyzeOwnershipAndLicense({
        termsText: termsText || undefined,
        sourceUrl: sourceUrl || undefined,
        projectLicense: projectLicense || undefined,
        dependencies: parseDeps(depsInput),
      });
      setReport(result);
      toast.success('Risk report generated.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Ownership & License Risk Analyzer</h1>
          <p className="text-muted-foreground mt-1">
            Identify IP ownership restrictions, commercial usage clauses, and dependency license risks before submitting.
          </p>
          {hackathonSlug && (
            <p className="text-sm text-muted-foreground mt-2">
              Analyzing submission context for <span className="font-medium text-foreground">{hackathonSlug}</span>. Paste the relevant rules text below for review.
            </p>
          )}
        </div>

        {errorMessage && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMessage}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Analyze Terms & Licenses</CardTitle>
            <CardDescription>
              Paste hackathon rules text, select your project license, and optionally list dependencies as <code>name: license</code> (one per line).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAnalyze} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="project-license">Project License</Label>
                  <select
                    id="project-license"
                    className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                    value={projectLicense}
                    onChange={(e) => setProjectLicense(e.target.value)}
                  >
                    {LICENSE_OPTIONS.map((lic) => (
                      <option key={lic} value={lic}>{lic}</option>
                    ))}
                    <option value="">Unspecified / Unknown</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="source-url">Official Rules Source URL (optional)</Label>
                  <Input id="source-url" placeholder="https://example.com/rules" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="terms-text">Hackathon Terms & Conditions Text</Label>
                <Textarea id="terms-text" rows={5} value={termsText} onChange={(e) => setTermsText(e.target.value)} placeholder="Paste the IP ownership / licensing section of the hackathon rules..." />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deps-input">Dependencies (optional, one per line: <code>name: SPDX</code>)</Label>
                <Textarea id="deps-input" rows={4} value={depsInput} onChange={(e) => setDepsInput(e.target.value)} placeholder={"react: MIT\nsome-lib: GPL-3.0"} />
              </div>
              <Button type="submit" disabled={loading}>
                {loading ? 'Analyzing…' : 'Generate Risk Report'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {report && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Overall Risk Summary</CardTitle>
                  <Badge variant={report.overallRisk === 'HIGH' ? 'destructive' : report.overallRisk === 'MEDIUM' ? 'secondary' : 'default'}>
                    {report.overallRisk}
                  </Badge>
                </div>
                <CardDescription>
                  Ownership classification: <strong className="capitalize">{report.ownershipClassification.replace(/_/g, ' ')}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {report.disclaimer}
              </CardContent>
            </Card>

            {report.findings.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Findings ({report.findings.length})</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {report.findings.map((f) => (
                    <div key={f.id} className="border rounded-md p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{f.title}</span>
                        <div className="flex gap-1.5">
                          <Badge variant={f.risk === 'HIGH' ? 'destructive' : 'outline'}>{f.risk}</Badge>
                          <Badge variant="secondary">{f.evidenceStatus}</Badge>
                        </div>
                      </div>
                      <p className="text-muted-foreground">{f.explanation}</p>
                      {f.evidence && <blockquote className="border-l-2 pl-2 text-xs italic text-muted-foreground">"{f.evidence}"</blockquote>}
                      <p className="text-xs"><strong>Recommendation:</strong> {f.recommendedAction}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {report.dependencyFindings.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Dependency License Analysis</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.dependencyFindings.map((d) => (
                    <div key={d.name} className="flex items-center justify-between border-b pb-2 last:border-0">
                      <div>
                        <p className="font-medium">{d.name} ({d.declaredLicense ?? 'unknown'})</p>
                        <p className="text-xs text-muted-foreground">{d.reason}</p>
                      </div>
                      <Badge variant={d.status === 'confirmed_conflict' ? 'destructive' : 'outline'}>{d.status.replace(/_/g, ' ')}</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {report.missingInformation.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Missing / Unavailable Information</CardTitle></CardHeader>
                <CardContent>
                  <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                    {report.missingInformation.map((m, i) => <li key={i}>{m}</li>)}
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
