import { useState, type FormEvent } from "react";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetchJson } from "@/lib/api";

type Props = {
  filters: { query: string; mode: string; theme: string; country: string; status: string; platform: string };
};

export function DeadlineAlertsForm({ filters }: Props) {
  const [email, setEmail] = useState("");
  const [daysBefore, setDaysBefore] = useState("3");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await apiFetchJson<{ message: string }>("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, daysBefore: Number(daysBefore), filters }),
      });
      setMessage(result.message || "If confirmation is needed, check your inbox for instructions.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable alerts. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="deadline-alerts-heading" className="mt-5 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <BellRing className="h-4 w-4 text-primary" />
        <h2 id="deadline-alerts-heading" className="font-semibold">Get deadline alerts for this search</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Opt in by email. Alerts start only after you confirm. To change an existing verified subscription, use an unsubscribe link from an alert email, then sign up again.
      </p>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <Input
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@example.com"
          aria-label="Email address for deadline alerts"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <select
          aria-label="Deadline alert window"
          value={daysBefore}
          onChange={(event) => setDaysBefore(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="1">Within 1 day</option>
          <option value="3">Within 3 days</option>
          <option value="7">Within 7 days</option>
        </select>
        <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Enable alerts"}</Button>
      </form>
      {message && <p role="status" className="mt-2 text-sm text-primary">{message}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
