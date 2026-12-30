import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  fetchPolicyChanges,
  subscribeToPolicyChanges,
  type PolicyChangeDTO,
  type PolicySeverity,
} from '@/lib/policyMonitorApi';
import { toast } from 'sonner';

function severityVariant(severity: PolicySeverity): 'destructive' | 'default' | 'secondary' | 'outline' {
  if (severity === 'critical') return 'destructive';
  if (severity === 'high') return 'default';
  if (severity === 'medium') return 'secondary';
  return 'outline';
}

export default function PolicyMonitor() {
  const [searchParams] = useSearchParams();
  const [hackathonQuery, setHackathonQuery] = useState(searchParams.get('hackathon') ?? '');
  const [minSeverity, setMinSeverity] = useState<PolicySeverity>('medium');
  const [changes, setChanges] = useState<PolicyChangeDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const loadChanges = async (query?: string) => {
    setLoading(true);
    try {
      const result = await fetchPolicyChanges(query?.trim() || undefined);
      setChanges(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load policy changes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChanges(hackathonQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    void loadChanges(hackathonQuery);
  };

  const handleSubscribe = async () => {
    if (!hackathonQuery.trim()) {
      toast.error('Enter a hackathon slug or ID to subscribe.');
      return;
    }
    try {
      await subscribeToPolicyChanges(hackathonQuery.trim(), minSeverity);
      toast.success(`Subscribed to ${minSeverity}+ policy changes.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Subscription failed (sign in required)');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Rule Change & Policy Intelligence Monitor</h1>
          <p className="text-muted-foreground mt-1">
            Track verified changes to hackathon deadlines, eligibility, team size, judging criteria, and rules.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6 space-y-3">
            <form onSubmit={handleFilter} className="flex flex-wrap gap-3">
              <Input
                className="flex-1 min-w-[220px]"
                placeholder="Filter by hackathon slug or UUID (optional)"
                value={hackathonQuery}
                onChange={(e) => setHackathonQuery(e.target.value)}
              />
              <Button type="submit" disabled={loading}>
                {loading ? 'Loading…' : 'Check Changes'}
              </Button>
            </form>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-muted-foreground">Alert threshold:</span>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={minSeverity}
                onChange={(e) => setMinSeverity(e.target.value as PolicySeverity)}
              >
                <option value="critical">Critical only</option>
                <option value="high">High & Critical</option>
                <option value="medium">Medium+</option>
                <option value="low">All changes</option>
              </select>
              <Button type="button" size="sm" variant="outline" onClick={handleSubscribe}>
                Subscribe to Alerts
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          {changes.map((c) => (
            <Card key={c.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base capitalize">{c.category.replace(/_/g, ' ')}</CardTitle>
                  <div className="flex gap-1.5">
                    <Badge variant={severityVariant(c.severity)}>{c.severity}</Badge>
                    <Badge variant="outline" className="capitalize">{c.changeType}</Badge>
                  </div>
                </div>
                <CardDescription>
                  Detected {new Date(c.detectedAt).toLocaleString()} ·{' '}
                  <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="underline text-primary">
                    Official Source
                  </a>
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2 text-sm">
                <div className="rounded-md border p-2.5 bg-muted/40">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Previous</p>
                  <p>{c.previousValue ?? '—'}</p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Updated</p>
                  <p>{c.updatedValue ?? '—'}</p>
                </div>
              </CardContent>
            </Card>
          ))}
          {!loading && changes.length === 0 && (
            <p className="text-sm text-muted-foreground">No policy changes detected yet.</p>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
