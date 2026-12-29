import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { fetchHistoricalIntelligence, type HistoricalReportDTO } from '@/lib/historicalApi';
import { toast } from 'sonner';

export default function HistoricalIntelligence() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('hackathon') ?? '');
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [report, setReport] = useState<HistoricalReportDTO | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHistorical = useCallback(async (value: string) => {
    if (!value.trim()) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchHistoricalIntelligence(value.trim());
      setTitle(res.hackathon.title);
      setReport(res.report);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load historical data';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialQuery = searchParams.get('hackathon')?.trim();
    if (initialQuery) void loadHistorical(initialQuery);
  }, [loadHistorical, searchParams]);

  const handleLoad = (e: React.FormEvent) => {
    e.preventDefault();
    void loadHistorical(query);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Hackathon Historical Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Explore previous editions, documented winners, theme evolution, sponsor changes, and technology trends.
          </p>
        </div>

        {errorMessage && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMessage}
          </div>
        )}

        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleLoad} className="flex flex-wrap gap-3">
              <Input
                className="flex-1 min-w-[220px]"
                placeholder="Enter hackathon slug or UUID"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                required
              />
              <Button type="submit" disabled={loading}>
                {loading ? 'Loading…' : 'Load Historical Trends'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {report && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>
                  {report.editionCount} edition(s) recorded
                  {report.historicalPeriod ? ` · Period: ${report.historicalPeriod}` : ''}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {report.disclaimer}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Editions Timeline</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {report.editions.length > 0 ? (
                  report.editions.map((ed) => (
                    <div key={ed.id} className="border rounded-md p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{ed.editionName} ({ed.year})</span>
                        <Badge variant={ed.isVerified ? 'default' : 'outline'}>
                          {ed.isVerified ? 'Verified' : 'Unverified'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ed.format} · {ed.location ?? 'Location unavailable'} ·{' '}
                        {ed.prizeAmount !== null && ed.prizeCurrency
                          ? `${ed.prizeAmount.toLocaleString()} ${ed.prizeCurrency}`
                          : 'Prize pool unavailable'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ed.themes.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
                      </div>
                      {ed.sourceUrl && (
                        <a href={ed.sourceUrl} target="_blank" rel="noreferrer" className="text-xs underline text-primary">
                          Historical source
                        </a>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No historical editions recorded for this hackathon yet.</p>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>Prize History</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.prizeHistory.length > 0 ? report.prizeHistory.map((prize) => (
                    <div key={prize.editionId} className="flex items-center justify-between border-b pb-2 last:border-0">
                      <span>{prize.editionName} ({prize.year})</span>
                      <span className="font-medium">
                        {prize.amount !== null && prize.currency ? `${prize.amount.toLocaleString()} ${prize.currency}` : 'Unavailable'}
                      </span>
                    </div>
                  )) : <p className="text-muted-foreground">No documented prize history recorded yet.</p>}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Sponsor Evolution</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.sponsorEvolution.recurringSponsors.length > 0 && (
                    <p><strong>Recurring:</strong> {report.sponsorEvolution.recurringSponsors.join(', ')}</p>
                  )}
                  {report.sponsorEvolution.newSponsors.length > 0 && (
                    <p><strong>New:</strong> {report.sponsorEvolution.newSponsors.join(', ')}</p>
                  )}
                  {report.sponsorEvolution.discontinuedSponsors.length > 0 && (
                    <p><strong>Discontinued:</strong> {report.sponsorEvolution.discontinuedSponsors.join(', ')}</p>
                  )}
                  {report.sponsors.length === 0 && <p className="text-muted-foreground">No documented sponsors recorded yet.</p>}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>Theme Evolution</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {report.themeEvolution.recurringThemes.map((t) => (
                      <Badge key={t.theme} variant="default">{t.theme} ({t.editionCount})</Badge>
                    ))}
                    {report.themeEvolution.newlyIntroduced.map((t) => (
                      <Badge key={`new-${t}`} variant="secondary">New: {t}</Badge>
                    ))}
                    {report.themeEvolution.discontinued.map((t) => (
                      <Badge key={`old-${t}`} variant="outline">Discontinued: {t}</Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Technology Trends</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.technologyTrends.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {report.technologyTrends.map((t) => (
                        <Badge key={t.technology} variant={t.verificationStatus === 'verified' ? 'default' : 'outline'}>
                          {t.technology}: {t.count} ({t.verificationStatus})
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No documented technologies recorded yet.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle>Documented Winners & Finalists</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {report.outcomes.length > 0 ? (
                  report.outcomes.map((o) => (
                    <div key={o.id} className="border rounded-md p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{o.projectTitle}</span>
                        <Badge variant="outline" className="capitalize">{o.outcomeType.replace(/_/g, ' ')}</Badge>
                      </div>
                      {o.projectDescription && <p className="text-muted-foreground text-xs">{o.projectDescription}</p>}
                      <div className="flex flex-wrap gap-3 text-xs pt-1">
                        {o.repoUrl && <a href={o.repoUrl} target="_blank" rel="noreferrer" className="underline text-primary">Repository</a>}
                        {o.announcementUrl && <a href={o.announcementUrl} target="_blank" rel="noreferrer" className="underline text-primary">Announcement</a>}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No documented outcomes recorded for this hackathon yet.</p>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
