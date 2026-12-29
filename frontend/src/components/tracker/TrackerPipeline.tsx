import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calendar, Download, ExternalLink, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { formatDate } from '@/data/hackathons';
import {
  getHackathonIcsUrl,
  PRIORITY_LABELS,
  STAGE_LABELS,
  useUntrackMutation,
  useUpdateTrackedMutation,
  type TrackedHackathonDTO,
  type TrackedPriority,
  type TrackedStage,
} from '@/lib/trackerApi';
import { cn } from '@/lib/utils';

const STAGES: TrackedStage[] = ['saved', 'registered', 'participating', 'completed', 'withdrawn'];
const PRIORITIES: TrackedPriority[] = ['low', 'medium', 'high'];

const PRIORITY_STYLES: Record<TrackedPriority, string> = {
  high: 'border-destructive/40 bg-destructive/10 text-destructive',
  medium: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  low: 'border-border bg-secondary/60 text-muted-foreground',
};

interface PipelineCardProps {
  item: TrackedHackathonDTO;
  hasConflict: boolean;
}

function PipelineCard({ item, hasConflict }: PipelineCardProps) {
  const { toast } = useToast();
  const updateMutation = useUpdateTrackedMutation();
  const untrackMutation = useUntrackMutation();
  const statusId = useId();
  const priorityId = useId();
  const notesId = useId();
  const [draftNotes, setDraftNotes] = useState(item.notes ?? '');
  const notesDirty = draftNotes !== (item.notes ?? '');

  useEffect(() => {
    setDraftNotes(item.notes ?? '');
  }, [item.notes]);

  const handleStageChange = (stage: TrackedStage) => {
    updateMutation.mutate(
      { hackathonId: item.hackathonId, patch: { stage } },
      {
        onSuccess: () => {
          toast({
            title: `Moved to ${STAGE_LABELS[stage]}`,
            description:
              stage === 'saved'
                ? `${item.hackathon.title} is saved. Existing analytics history is preserved.`
                : `${item.hackathon.title} synced with your participation tracker.`,
          });
        },
        onError: (err) => {
          toast({
            title: 'Could not update status',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      }
    );
  };

  const handlePriorityChange = (priority: TrackedPriority) => {
    updateMutation.mutate(
      { hackathonId: item.hackathonId, patch: { priority } },
      {
        onError: (err) => {
          toast({
            title: 'Could not update priority',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      }
    );
  };

  const handleSaveNotes = () => {
    updateMutation.mutate(
      { hackathonId: item.hackathonId, patch: { notes: draftNotes.trim() || null } },
      {
        onSuccess: () => {
          toast({ title: 'Notes saved' });
        },
        onError: (err) => {
          toast({
            title: 'Could not save notes',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      }
    );
  };

  const handleRemove = () => {
    untrackMutation.mutate(item.hackathonId, {
      onSuccess: () => {
        toast({
          title: 'Removed from My Radar',
          description: `${item.hackathon.title} was removed. Historical analytics records are kept.`,
        });
      },
      onError: (err) => {
        toast({
          title: 'Could not remove hackathon',
          description: err instanceof Error ? err.message : 'Please try again.',
          variant: 'destructive',
        });
      },
    });
  };

  const h = item.hackathon;

  return (
    <article
      className={cn(
        'rounded-3xl border border-border/70 bg-card/90 p-5 shadow-card',
        hasConflict && 'border-amber-500/50'
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="rounded-full text-xs">
              {h.platform}
            </Badge>
            <Badge variant="outline" className={cn('rounded-full text-xs', PRIORITY_STYLES[item.priority])}>
              {PRIORITY_LABELS[item.priority]} priority
            </Badge>
            {hasConflict && (
              <Badge
                variant="outline"
                className="rounded-full border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle className="mr-1 h-3 w-3" />
                Conflict
              </Badge>
            )}
          </div>
          <Link
            to={`/h/${encodeURIComponent(h.slug)}`}
            className="mt-2 block font-display text-lg font-semibold leading-snug text-foreground hover:text-primary hover:underline"
          >
            {h.title}
          </Link>
          <p className="mt-1 text-xs text-muted-foreground">
            {h.mode} {h.location ? `· ${h.location}` : ''} {h.prize ? `· ${h.prize}` : ''}
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleRemove}
          disabled={untrackMutation.isPending}
          aria-label={`Remove ${h.title} from My Radar`}
          className="rounded-full text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
        <div className="rounded-2xl bg-secondary/50 px-3 py-2">
          <div className="font-medium text-foreground">Registration</div>
          <div>{formatDate(h.registrationDeadline)}</div>
        </div>
        <div className="rounded-2xl bg-secondary/50 px-3 py-2">
          <div className="font-medium text-foreground">Submission</div>
          <div>{formatDate(h.submissionDeadline)}</div>
        </div>
        <div className="rounded-2xl bg-secondary/50 px-3 py-2">
          <div className="font-medium text-foreground">Event Window</div>
          <div>
            {h.startDate ? formatDate(h.startDate) : 'TBD'}
            {h.eventEndDate ? ` – ${formatDate(h.eventEndDate)}` : ''}
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={statusId} className="mb-1 block text-xs font-medium text-muted-foreground">
            Participation Status
          </label>
          <Select
            value={item.stage}
            onValueChange={(value) => handleStageChange(value as TrackedStage)}
            disabled={updateMutation.isPending}
          >
            <SelectTrigger id={statusId} aria-label={`Status for ${h.title}`} className="rounded-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {STAGE_LABELS[stage]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label htmlFor={priorityId} className="mb-1 block text-xs font-medium text-muted-foreground">
            Priority
          </label>
          <Select
            value={item.priority}
            onValueChange={(value) => handlePriorityChange(value as TrackedPriority)}
            disabled={updateMutation.isPending}
          >
            <SelectTrigger id={priorityId} aria-label={`Priority for ${h.title}`} className="rounded-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {PRIORITY_LABELS[priority]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor={notesId} className="mb-1 block text-xs font-medium text-muted-foreground">
          Personal notes
        </label>
        <Textarea
          id={notesId}
          value={draftNotes}
          onChange={(e) => setDraftNotes(e.target.value)}
          placeholder="Team ideas, pitch angles, or reminders..."
          maxLength={1000}
          rows={2}
          aria-label={`Notes for ${h.title}`}
          className="resize-none rounded-2xl text-sm"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{draftNotes.length}/1000</span>
          {notesDirty && (
            <Button
              type="button"
              size="sm"
              onClick={handleSaveNotes}
              disabled={updateMutation.isPending}
              className="rounded-full"
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              Save notes
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border/60 pt-3">
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link to={`/h/${encodeURIComponent(h.slug)}`}>
            <Calendar className="mr-1.5 h-3.5 w-3.5" />
            Details
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link to={`/teams?hackathon=${encodeURIComponent(h.slug)}`}>Find teammates</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link to={`/auditor?hackathon=${encodeURIComponent(h.slug)}`}>Audit submission</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <a href={getHackathonIcsUrl(h.slug)} download>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            .ics
          </a>
        </Button>
        <Button asChild variant="ghost" size="sm" className="ml-auto rounded-full">
          <a href={h.sourceUrl} target="_blank" rel="noopener noreferrer">
            Official site <ExternalLink className="ml-1 h-3.5 w-3.5" />
          </a>
        </Button>
      </div>
    </article>
  );
}

interface TrackerPipelineProps {
  items: TrackedHackathonDTO[];
  conflictHackathonIds: Set<string>;
}

export function TrackerPipeline({ items, conflictHackathonIds }: TrackerPipelineProps) {
  const [stageFilter, setStageFilter] = useState<TrackedStage | 'all'>('all');

  const counts = items.reduce<Record<TrackedStage, number>>(
    (acc, item) => {
      acc[item.stage]++;
      return acc;
    },
    { saved: 0, registered: 0, participating: 0, completed: 0, withdrawn: 0 }
  );

  const visible =
    stageFilter === 'all' ? items : items.filter((item) => item.stage === stageFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by participation stage">
        <Button
          type="button"
          variant={stageFilter === 'all' ? 'default' : 'outline'}
          size="sm"
          aria-pressed={stageFilter === 'all'}
          onClick={() => setStageFilter('all')}
          className="rounded-full"
        >
          All ({items.length})
        </Button>
        {STAGES.map((stage) => (
          <Button
            key={stage}
            type="button"
            variant={stageFilter === stage ? 'default' : 'outline'}
            size="sm"
            aria-pressed={stageFilter === stage}
            onClick={() => setStageFilter(stage)}
            className="rounded-full"
          >
            {STAGE_LABELS[stage]} ({counts[stage]})
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border/70 bg-card/70 p-10 text-center text-sm text-muted-foreground">
          No hackathons in <strong>{stageFilter === 'all' ? 'your tracker' : STAGE_LABELS[stageFilter]}</strong>.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((item) => (
            <PipelineCard
              key={item.hackathonId}
              item={item}
              hasConflict={conflictHackathonIds.has(item.hackathonId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
