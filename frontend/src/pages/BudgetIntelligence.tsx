import { useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { estimateBudget, type BudgetEstimateReportDTO } from '@/lib/budgetApi';
import { toast } from 'sonner';

export default function BudgetIntelligence() {
  const [eventTitle, setEventTitle] = useState('');
  const [format, setFormat] = useState<'online' | 'in_person' | 'hybrid'>('in_person');
  const [currency, setCurrency] = useState('USD');
  const [maxBudget, setMaxBudget] = useState(250);
  const [registrationFee, setRegistrationFee] = useState('0');
  const [travelCost, setTravelCost] = useState('');
  const [foodCost, setFoodCost] = useState('');
  const [cloudCost, setCloudCost] = useState('0');
  const [mealsProvided, setMealsProvided] = useState(false);
  const [accommodationProvided, setAccommodationProvided] = useState(false);
  const [travelCovered, setTravelCovered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<BudgetEstimateReportDTO | null>(null);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const expenses = [
        { category: 'registration', amount: registrationFee === '' ? null : Number(registrationFee), mandatory: true, status: registrationFee === '' ? 'unknown' as const : 'verified' as const },
        { category: 'cloud', amount: cloudCost === '' ? null : Number(cloudCost), mandatory: false, status: cloudCost === '' ? 'unknown' as const : 'estimated' as const },
      ];
      if (travelCost !== '') {
        expenses.push({ category: 'transportation', amount: Number(travelCost), mandatory: true, status: 'estimated' });
      }
      if (foodCost !== '') {
        expenses.push({ category: 'food', amount: Number(foodCost), mandatory: true, status: 'estimated' });
      }

      const result = await estimateBudget({
        eventTitle: eventTitle || 'Hackathon Event',
        format,
        currency,
        maxBudget,
        mealsProvided,
        accommodationProvided,
        travelCovered,
        expenses,
      });
      setReport(result);
      toast.success('Budget estimate updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Estimation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 container py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Participation Cost & Budget Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Estimate participation expenses, spot hidden costs, and check budget feasibility without treating unknown costs as zero.
          </p>
        </div>

        <Card>
          <CardHeader><CardTitle>Budget Planner</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleCalculate} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-4">
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Event Title</Label>
                  <Input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="e.g. City AI Hack 2026" />
                </div>
                <div className="space-y-1.5">
                  <Label>Format</Label>
                  <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
                    <option value="online">Online</option>
                    <option value="in_person">In-Person</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Currency</Label>
                  <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={6} />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="space-y-1.5"><Label>Max Budget</Label><Input type="number" min={0} value={maxBudget} onChange={(e) => setMaxBudget(Number(e.target.value))} /></div>
                <div className="space-y-1.5"><Label>Registration Fee</Label><Input type="number" min={0} placeholder="Unknown" value={registrationFee} onChange={(e) => setRegistrationFee(e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Travel Cost</Label><Input type="number" min={0} placeholder="Unknown" value={travelCost} onChange={(e) => setTravelCost(e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Food / Cloud</Label><Input type="number" min={0} placeholder="Food cost" value={foodCost} onChange={(e) => setFoodCost(e.target.value)} /></div>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={mealsProvided} onChange={(e) => setMealsProvided(e.target.checked)} /> Meals provided</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={accommodationProvided} onChange={(e) => setAccommodationProvided(e.target.checked)} /> Accommodation provided</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={travelCovered} onChange={(e) => setTravelCovered(e.target.checked)} /> Travel covered</label>
              </div>
              <Button type="submit" disabled={loading}>
                {loading ? 'Calculating…' : 'Calculate Budget Estimate'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {report && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{report.eventTitle}</CardTitle>
                  <Badge variant={report.feasibilityStatus === 'within_budget' ? 'default' : report.feasibilityStatus === 'budget_stretch' ? 'destructive' : 'secondary'}>
                    {report.feasibilityStatus.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <CardDescription>{report.explanation}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>Known Mandatory: <strong>{report.knownMandatoryTotal} {report.currency}</strong></p>
                <p>Known Optional: <strong>{report.knownOptionalTotal} {report.currency}</strong></p>
                <p>Remaining Budget: <strong>{report.remainingBudget} {report.currency}</strong></p>
                <p className="text-xs text-muted-foreground pt-2">{report.disclaimer}</p>
              </CardContent>
            </Card>

            {report.hiddenCostWarnings.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Potential Hidden Costs ({report.hiddenCostWarnings.length})</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {report.hiddenCostWarnings.map((w) => (
                    <div key={w.category} className="border rounded-md p-3">
                      <p className="font-medium capitalize">{w.category}</p>
                      <p className="text-xs text-muted-foreground">{w.reason}</p>
                      <p className="text-xs mt-1"><strong>Action:</strong> {w.recommendedAction}</p>
                    </div>
                  ))}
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
