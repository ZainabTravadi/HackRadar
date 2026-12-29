import { useContext, type MouseEvent } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { getStoredAuthToken } from '@/lib/teamApi';
import {
  useTrackedHackathons,
  useTrackMutation,
  useUntrackMutation,
  STAGE_LABELS,
} from '@/lib/trackerApi';
import { cn } from '@/lib/utils';

interface TrackButtonProps {
  slug: string;
  title: string;
  variant?: 'card' | 'detail';
  className?: string;
}

function TrackButtonFallback({ slug: _slug, title, variant = 'card', className }: TrackButtonProps) {
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    toast({
      title: 'Sign in required',
      description: 'Sign in on the Teams page to save hackathons to My Radar.',
    });
    navigate('/teams');
  };

  if (variant === 'detail') {
    return (
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={handleClick}
        aria-pressed={false}
        className={className}
      >
        <Bookmark className="mr-1.5 h-4 w-4" />
        Save to Radar
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={false}
      aria-label={`Save ${title} to My Radar`}
      title="Save to My Radar"
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:border-primary/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        className
      )}
    >
      <Bookmark className="h-4 w-4" />
    </button>
  );
}

function ConnectedTrackButton({ slug, title, variant = 'card', className }: TrackButtonProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const token = getStoredAuthToken();
  const { data } = useTrackedHackathons();
  const trackMutation = useTrackMutation();
  const untrackMutation = useUntrackMutation();

  const trackedItem = data?.items.find((item) => item.hackathon.slug === slug);
  const isTracked = Boolean(trackedItem);
  const isBusy = trackMutation.isPending || untrackMutation.isPending;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (!token) {
      toast({
        title: 'Sign in required',
        description: 'Sign in on the Teams page to save hackathons to My Radar.',
      });
      navigate('/teams');
      return;
    }

    if (isBusy) return;

    if (trackedItem) {
      if (trackedItem.hackathonId.startsWith('optimistic-')) return;
      untrackMutation.mutate(trackedItem.hackathonId, {
        onSuccess: () => {
          toast({
            title: 'Removed from My Radar',
            description: `${title} is no longer tracked.`,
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
      return;
    }

    trackMutation.mutate(
      { slug, stage: 'saved', priority: 'medium' },
      {
        onSuccess: () => {
          toast({
            title: 'Saved to My Radar',
            description: `${title} was added to your personal tracker.`,
          });
        },
        onError: (err) => {
          toast({
            title: 'Could not save hackathon',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      }
    );
  };

  if (variant === 'detail') {
    return (
      <Button
        type="button"
        variant={isTracked ? 'secondary' : 'outline'}
        size="lg"
        onClick={handleClick}
        disabled={isBusy}
        aria-pressed={isTracked}
        className={cn(isTracked && 'border-primary/40 text-primary', className)}
      >
        {isBusy ? (
          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
        ) : isTracked ? (
          <BookmarkCheck className="mr-1.5 h-4 w-4" />
        ) : (
          <Bookmark className="mr-1.5 h-4 w-4" />
        )}
        {isTracked ? `Saved (${STAGE_LABELS[trackedItem!.stage]})` : 'Save to Radar'}
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isBusy}
      aria-pressed={isTracked}
      aria-label={isTracked ? `Remove ${title} from My Radar` : `Save ${title} to My Radar`}
      title={isTracked ? `Saved (${STAGE_LABELS[trackedItem!.stage]})` : 'Save to My Radar'}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        isTracked
          ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
          : 'border-border/70 bg-background/80 text-muted-foreground hover:border-primary/30 hover:text-foreground',
        className
      )}
    >
      {isBusy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isTracked ? (
        <BookmarkCheck className="h-4 w-4" />
      ) : (
        <Bookmark className="h-4 w-4" />
      )}
    </button>
  );
}

export function TrackButton(props: TrackButtonProps) {
  const queryClient = useContext(QueryClientContext);
  if (!queryClient) {
    return <TrackButtonFallback {...props} />;
  }
  return <ConnectedTrackButton {...props} />;
}
