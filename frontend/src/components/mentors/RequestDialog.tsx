import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  FORMAT_LABELS,
  MentorApiError,
  useCreateMentorshipRequest,
  type MentorMatchDTO,
  type MentorProfileDTO,
  type MentoringFormat,
  type SessionTimeSlot,
} from '@/lib/mentorApi';

function toIsoFromLocal(localValue: string): string | null {
  if (!localValue) return null;
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function RequestDialog({
  mentor,
  requirementId,
  open,
  onOpenChange,
  onSelectAlternative,
}: {
  mentor: MentorProfileDTO | null;
  requirementId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAlternative?: (alt: MentorProfileDTO) => void;
}) {
  const createRequest = useCreateMentorshipRequest();
  const [challengeDescription, setChallengeDescription] = useState('');
  const [format, setFormat] = useState<MentoringFormat>('video_call');
  const [slotStart, setSlotStart] = useState('');
  const [slotEnd, setSlotEnd] = useState('');
  const [shareProjectContext, setShareProjectContext] = useState(false);
  const [alternatives, setAlternatives] = useState<MentorMatchDTO[]>([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mentor) return;
    setAlternatives([]);

    const preferredSlots: SessionTimeSlot[] = [];
    const startIso = toIsoFromLocal(slotStart);
    const endIso = toIsoFromLocal(slotEnd);
    if (startIso && endIso) {
      preferredSlots.push({ start: startIso, end: endIso });
    }

    try {
      await createRequest.mutateAsync({
        mentorUserId: mentor.userId,
        requirementId: requirementId ?? null,
        challengeDescription: challengeDescription.trim(),
        preferredSlots,
        format,
        shareProjectContext,
      });
      toast.success(`Request sent to ${mentor.displayName}.`);
      setChallengeDescription('');
      setSlotStart('');
      setSlotEnd('');
      onOpenChange(false);
    } catch (err) {
      if (err instanceof MentorApiError && err.alternatives?.length) {
        setAlternatives(err.alternatives);
      }
      toast.error(err instanceof Error ? err.message : 'Could not send request.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request mentorship from {mentor?.displayName}</DialogTitle>
          <DialogDescription>
            Describe the challenge you need help with and suggest a preferred session time. Mentor acceptance is required before a session is scheduled.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="req-msg">Challenge description *</Label>
            <Textarea
              id="req-msg"
              required
              rows={3}
              value={challengeDescription}
              onChange={(e) => setChallengeDescription(e.target.value)}
              placeholder="Explain what you're stuck on and what outcome you'd like from the session."
            />
          </div>

          <div className="space-y-1.5">
            <Label>Preferred format</Label>
            <Select value={format} onValueChange={(v) => setFormat(v as MentoringFormat)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="req-start">Preferred start (optional)</Label>
              <Input
                id="req-start"
                type="datetime-local"
                value={slotStart}
                onChange={(e) => setSlotStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="req-end">Preferred end (optional)</Label>
              <Input
                id="req-end"
                type="datetime-local"
                value={slotEnd}
                onChange={(e) => setSlotEnd(e.target.value)}
              />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3 text-sm">
            <span>Share linked project context with this mentor</span>
            <Switch checked={shareProjectContext} onCheckedChange={setShareProjectContext} />
          </label>

          {alternatives.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
              <p className="font-medium text-foreground">Suggested available mentors:</p>
              {alternatives.map((alt) => (
                <div key={alt.mentor.userId} className="flex items-center justify-between gap-2">
                  <span>{alt.mentor.displayName} ({alt.score}% match)</span>
                  {onSelectAlternative && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full text-xs"
                      onClick={() => {
                        setAlternatives([]);
                        onSelectAlternative(alt.mentor);
                      }}
                    >
                      Switch
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-full">
              Cancel
            </Button>
            <Button type="submit" disabled={createRequest.isPending} className="rounded-full bg-primary-gradient">
              {createRequest.isPending ? 'Sending…' : 'Send request'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
