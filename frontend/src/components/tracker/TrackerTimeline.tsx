import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calendar, Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getHackathonIcsUrl, STAGE_LABELS } from '@/lib/trackerApi';
import { cn } from '@/lib/utils';
import { MILESTONE_META, type CalendarMilestone } from './milestones';

function formatRelative(date: Date, nowMs: number): string {
  const diffHours = Math.round((date.getTime() - nowMs) / 3_600_000);
  if (Math.abs(diffHours) < 1) return 'Within 1 hour';
  if (diffHours > 0) {
    if (diffHours < 24) return `in ${diffHours}h`;
    const days = Math.round(diffHours / 24);
    return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const pastHours = Math.abs(diffHours);
  if (pastHours < 24) return `${pastHours}h ago`;
  const days = Math.round(pastHours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

interface TrackerTimelineProps {
  milestones: CalendarMilestone[];
}

export function TrackerTimeline({ milestones }: TrackerTimelineProps) {
  const nowMs = useMemo(() => Date.now(), []);

  const grouped = useMemo(() => {
    const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
    const buckets = new Map<string, CalendarMilestone[]>();
    for (const ms of milestones) {
      const key = monthFmt.format(ms.date);
      const list = buckets.get(key) ?? [];
      list.push(ms);
      buckets.set(key, list);
    }
    return Array.from(buckets.entries());
  }, [milestones]);

  if (milestones.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-border/70 bg-card/70 p-12 text-center">
        <Calendar className="mx-auto h-8 w-8 text-muted-foreground" />
        <h3 className="mt-3 font-display text-lg font-semibold">No dated milestones yet</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Your tracked hackathons do not have usable registration, submission, or event dates yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {grouped.map(([month, list]) => (
        <section key={month} className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            {month}
          </h3>
          <ol className="relative space-y-3 border-l border-border/70 pl-5">
            {list.map((ms) => {
              const isPast = ms.date.getTime() < nowMs;
              return (
                <li
                  key={ms.id}
                  className={cn(
                    'relative rounded-2xl border border-border/70 bg-card/90 p-4 shadow-card',
                    isPast && 'opacity-75',
                    ms.hasConflict && 'border-amber-500/40'
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'absolute -left-[25px] top-5 h-3 w-3 rounded-full ring-4 ring-background',
                      MILESTONE_META[ms.kind].dotClass
                    )}
                  />
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className={cn('rounded-full text-[11px]', MILESTONE_META[ms.kind].badgeClass)}>
                          {ms.label}
                        </Badge>
                        <Badge variant="secondary" className="rounded-full text-[11px]">
                          {STAGE_LABELS[ms.stage]}
                        </Badge>
                        {ms.hasConflict && (
                          <Badge variant="outline" className="rounded-full border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Conflict
                          </Badge>
                        )}
                      </div>
                      <Link
                        to={`/h/${encodeURIComponent(ms.slug)}`}
                        className="mt-2 block text-base font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {ms.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ms.date.toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · <span className="font-medium text-foreground">{formatRelative(ms.date, nowMs)}</span> · {ms.platform}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="rounded-full">
                      <a href={getHackathonIcsUrl(ms.slug)} download>
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        Export .ics
                      </a>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
