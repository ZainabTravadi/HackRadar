import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getHackathonIcsUrl, STAGE_LABELS } from '@/lib/trackerApi';
import { cn } from '@/lib/utils';
import {
  MILESTONE_META,
  toLocalDateKey,
  type CalendarMilestone,
} from './milestones';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface TrackerCalendarProps {
  milestones: CalendarMilestone[];
}

export function TrackerCalendar({ milestones }: TrackerCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const [viewMonth, setViewMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toLocalDateKey(today));

  const milestonesByDay = useMemo(() => {
    const map = new Map<string, CalendarMilestone[]>();
    for (const ms of milestones) {
      const list = map.get(ms.dateKey) ?? [];
      list.push(ms);
      map.set(ms.dateKey, list);
    }
    return map;
  }, [milestones]);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewMonth),
    [viewMonth]
  );

  const cells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const list: Array<{ date: Date; key: string; inCurrentMonth: boolean }> = [];

    for (let i = firstDayWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, daysInPrevMonth - i);
      list.push({ date: d, key: toLocalDateKey(d), inCurrentMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      list.push({ date: d, key: toLocalDateKey(d), inCurrentMonth: true });
    }
    while (list.length % 7 !== 0) {
      const nextDay = list.length - firstDayWeekday - daysInMonth + 1;
      const d = new Date(year, month + 1, nextDay);
      list.push({ date: d, key: toLocalDateKey(d), inCurrentMonth: false });
    }

    return list;
  }, [viewMonth]);

  const weeks = useMemo(() => {
    const grouped: Array<typeof cells> = [];
    for (let i = 0; i < cells.length; i += 7) {
      grouped.push(cells.slice(i, i + 7));
    }
    return grouped;
  }, [cells]);

  const todayKey = toLocalDateKey(today);
  const selectedMilestones = milestonesByDay.get(selectedDayKey) ?? [];

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const jumpToToday = () => {
    setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDayKey(todayKey);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-border/70 bg-card/90 p-4 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold" aria-live="polite">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="rounded-full"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={jumpToToday}
              className="rounded-full"
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="rounded-full"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {Object.entries(MILESTONE_META).map(([kind, meta]) => (
            <span key={kind} className="inline-flex items-center gap-1.5">
              <span className={cn('h-2.5 w-2.5 rounded-full', meta.dotClass)} aria-hidden />
              {meta.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
            Conflict involved
          </span>
        </div>

        <div className="mt-4" role="grid" aria-label={`Calendar for ${monthLabel}`}>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground" role="row">
            {WEEKDAYS.map((day) => (
              <div key={day} role="columnheader" className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="mt-1 space-y-1">
            {weeks.map((week) => (
              <div key={week[0].key} role="row" className="grid grid-cols-7 gap-1">
                {week.map((cell) => {
                  const dayMilestones = milestonesByDay.get(cell.key) ?? [];
                  const isSelected = cell.key === selectedDayKey;
                  const isToday = cell.key === todayKey;
                  const hasConflict = dayMilestones.some((m) => m.hasConflict);
                  const dateLabel = new Intl.DateTimeFormat(undefined, {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  }).format(cell.date);

                  return (
                    <div key={cell.key} role="gridcell" aria-selected={isSelected}>
                      <button
                        type="button"
                        onClick={() => setSelectedDayKey(cell.key)}
                        aria-label={`${dateLabel}${dayMilestones.length ? `, ${dayMilestones.length} ${dayMilestones.length === 1 ? 'milestone' : 'milestones'}` : ''}${hasConflict ? ', includes conflict' : ''}`}
                        aria-pressed={isSelected}
                        className={cn(
                          'flex h-full min-h-[3.5rem] w-full flex-col items-start rounded-xl border p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-[5.5rem] sm:p-2',
                          cell.inCurrentMonth
                            ? 'border-border/60 bg-background/80 hover:border-primary/40'
                            : 'border-transparent bg-muted/30 text-muted-foreground/60',
                          isSelected && 'border-primary ring-1 ring-primary/40',
                          hasConflict && cell.inCurrentMonth && 'border-amber-500/50'
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium',
                              isToday && 'bg-primary text-primary-foreground'
                            )}
                          >
                            {cell.date.getDate()}
                          </span>
                          {hasConflict && (
                            <AlertTriangle
                              className="h-3 w-3 text-amber-600 dark:text-amber-400"
                              aria-hidden
                            />
                          )}
                        </div>

                        {dayMilestones.length > 0 && (
                          <>
                            {/* Mobile dot view */}
                            <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                              {dayMilestones.slice(0, 4).map((ms) => (
                                <span
                                  key={ms.id}
                                  className={cn('h-1.5 w-1.5 rounded-full', MILESTONE_META[ms.kind].dotClass)}
                                />
                              ))}
                            </div>
                            {/* Desktop pill view */}
                            <div className="mt-1 hidden w-full space-y-1 sm:block">
                              {dayMilestones.slice(0, 2).map((ms) => (
                                <div
                                  key={ms.id}
                                  className={cn(
                                    'truncate rounded border px-1.5 py-0.5 text-[10px] font-medium leading-tight',
                                    MILESTONE_META[ms.kind].badgeClass
                                  )}
                                >
                                  {MILESTONE_META[ms.kind].shortLabel}: {ms.title}
                                </div>
                              ))}
                              {dayMilestones.length > 2 && (
                                <div className="text-[10px] font-medium text-muted-foreground">
                                  +{dayMilestones.length - 2} more
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-3xl border border-border/70 bg-card/90 p-5 shadow-card">
        <h3 className="font-display text-base font-semibold">
          Milestones on {selectedDayKey}
        </h3>
        {selectedMilestones.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No tracked hackathon deadlines or event milestones fall on this date.
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {selectedMilestones.map((ms) => (
              <li
                key={ms.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/70 p-3"
              >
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
                    className="mt-1.5 block font-medium text-foreground hover:text-primary hover:underline"
                  >
                    {ms.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {ms.date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {ms.platform}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm" className="rounded-full">
                  <a href={getHackathonIcsUrl(ms.slug)} download>
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    .ics
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
