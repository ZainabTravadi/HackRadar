import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ChevronDown, Info } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import type {
  ConflictAnalysisDTO,
  ConflictSeverity,
  ConflictType,
} from '@/lib/trackerApi';
import { cn } from '@/lib/utils';

const SEVERITY_STYLES: Record<ConflictSeverity, string> = {
  high: 'border-destructive/40 bg-destructive/10 text-destructive',
  medium: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  low: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
};

const TYPE_LABELS: Record<ConflictType, string> = {
  event_window_overlap: 'Overlapping Schedule',
  registration_deadline_proximity: 'Close Registration Deadlines',
  submission_deadline_proximity: 'Close Submission Deadlines',
};

const REASON_LABELS: Record<string, string> = {
  missing_all_dates: 'No dates available',
  missing_event_window: 'Missing start and end dates',
  missing_start_date: 'Missing start date',
  missing_end_date: 'Missing end date',
  invalid_event_window: 'End date is before start date',
  missing_registration_deadline: 'Missing registration deadline',
  missing_submission_deadline: 'Missing submission deadline',
};

function formatUtcRange(startAt: string, endAt: string): string {
  const fmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  if (start.getTime() === end.getTime()) return fmt.format(start);
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

interface ConflictBannerProps {
  analysis: ConflictAnalysisDTO;
  className?: string;
}

export function ConflictBanner({ analysis, className }: ConflictBannerProps) {
  const [showIncomplete, setShowIncomplete] = useState(false);

  if (analysis.conflicts.length === 0 && analysis.incompleteEvents.length === 0) {
    return null;
  }

  return (
    <div className={cn('space-y-3', className)}>
      {analysis.conflicts.length > 0 && (
        <section
          aria-label="Schedule conflicts"
          className="rounded-3xl border border-amber-500/40 bg-amber-500/5 p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <h2 className="font-display text-lg font-semibold">
                {analysis.conflicts.length}{' '}
                {analysis.conflicts.length === 1 ? 'schedule conflict detected' : 'schedule conflicts detected'}
              </h2>
            </div>
            <span className="text-xs text-muted-foreground">
              Proximity window: {analysis.proximityWindowHours}h · Completed & withdrawn excluded
            </span>
          </div>

          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {analysis.conflicts.map((conflict) => (
              <li
                key={conflict.id}
                className="rounded-2xl border border-border/70 bg-card/90 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={cn('rounded-full capitalize', SEVERITY_STYLES[conflict.severity])}>
                    {conflict.severity}
                  </Badge>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <CalendarClock className="h-3.5 w-3.5" />
                    {TYPE_LABELS[conflict.type]}
                  </span>
                  <span className="ml-auto text-xs font-semibold text-foreground">
                    {conflict.type === 'event_window_overlap'
                      ? `${conflict.formattedDuration} overlap`
                      : conflict.durationMinutes === 0
                        ? 'Same time'
                        : `${conflict.formattedDuration} gap`}
                  </span>
                </div>
                <p className="mt-2 text-sm text-foreground">{conflict.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatUtcRange(conflict.startAt, conflict.endAt)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {conflict.events.map((ev) => (
                    <Link
                      key={ev.hackathonId}
                      to={`/h/${encodeURIComponent(ev.slug)}`}
                      className="rounded-full border border-border/70 bg-secondary/60 px-2.5 py-1 text-xs font-medium hover:border-primary/40 hover:text-primary"
                    >
                      {ev.title}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis.incompleteEvents.length > 0 && (
        <div className="rounded-2xl border border-border/70 bg-card/70 px-4 py-3 text-sm">
          <button
            type="button"
            onClick={() => setShowIncomplete((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left text-muted-foreground hover:text-foreground"
            aria-expanded={showIncomplete}
          >
            <span className="inline-flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" />
              {analysis.incompleteEvents.length}{' '}
              {analysis.incompleteEvents.length === 1
                ? 'active event has incomplete date data'
                : 'active events have incomplete date data'}
            </span>
            <ChevronDown className={cn('h-4 w-4 transition-transform', showIncomplete && 'rotate-180')} />
          </button>
          {showIncomplete && (
            <ul className="mt-3 space-y-2 border-t border-border/60 pt-3">
              {analysis.incompleteEvents.map((ev) => (
                <li key={ev.hackathonId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Link
                    to={`/h/${encodeURIComponent(ev.slug)}`}
                    className="font-medium text-foreground hover:text-primary hover:underline"
                  >
                    {ev.title}
                  </Link>
                  <span className="text-muted-foreground">
                    {ev.reasons.map((r) => REASON_LABELS[r] ?? r).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
