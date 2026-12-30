import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  FORMAT_LABELS,
  useSessionDetail,
  useSubmitFeedback,
  useUpdateSession,
  type ActionItem,
  type ReferenceLink,
} from '@/lib/mentorApi';

export function SessionWorkspace({ sessionId }: { sessionId: string }) {
  const { data, isLoading } = useSessionDetail(sessionId);
  const updateSession = useUpdateSession();
  const submitFeedback = useSubmitFeedback();

  const [agenda, setAgenda] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [mentorRecommendations, setMentorRecommendations] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [questions, setQuestions] = useState<string[]>([]);
  const [newQuestion, setNewQuestion] = useState('');
  const [links, setLinks] = useState<ReferenceLink[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [newAction, setNewAction] = useState('');
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [rescheduleEnd, setRescheduleEnd] = useState('');

  // Feedback state
  const [techRating, setTechRating] = useState(5);
  const [commRating, setCommRating] = useState(5);
  const [helpfulRating, setHelpfulRating] = useState(5);
  const [practicalRating, setPracticalRating] = useState(5);
  const [overallRating, setOverallRating] = useState(5);
  const [comment, setComment] = useState('');

  useEffect(() => {
    const s = data?.session;
    if (!s) return;
    setAgenda(s.agenda);
    setMeetingLink(s.meetingLink ?? '');
    setMentorRecommendations(s.mentorRecommendations);
    setSessionNotes(s.sessionNotes);
    setQuestions(s.technicalQuestions);
    setLinks(s.referenceLinks);
    setActionItems(s.actionItems);
  }, [data?.session]);

  if (isLoading || !data) {
    return <p className="py-6 text-sm text-muted-foreground">Loading session workspace…</p>;
  }

  const session = data.session;

  const saveWorkspace = async (statusOverride?: 'completed' | 'cancelled') => {
    try {
      await updateSession.mutateAsync({
        id: session.id,
        body: {
          agenda,
          meetingLink: meetingLink.trim() || null,
          mentorRecommendations,
          sessionNotes,
          technicalQuestions: questions,
          referenceLinks: links,
          actionItems,
          ...(statusOverride ? { status: statusOverride } : {}),
        },
      });
      toast.success(statusOverride ? `Session marked ${statusOverride}.` : 'Session workspace saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update session.');
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await submitFeedback.mutateAsync({
        sessionId: session.id,
        body: {
          technicalRelevance: techRating,
          communicationQuality: commRating,
          helpfulness: helpfulRating,
          practicalRecommendations: practicalRating,
          overallRating,
          comment: comment.trim() || null,
        },
      });
      toast.success('Feedback submitted.');
      setComment('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit feedback.');
    }
  };

  return (
    <Card className="rounded-3xl">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>{session.title}</CardTitle>
            <CardDescription className="mt-1">
              {session.mentorDisplayName} ↔ {session.participantDisplayName} ·{' '}
              {new Date(session.scheduledStart).toLocaleString()} –{' '}
              {new Date(session.scheduledEnd).toLocaleTimeString()} · {FORMAT_LABELS[session.format]}
            </CardDescription>
          </div>
          <Badge variant="outline" className="capitalize">
            {session.status}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ws-link">External meeting link</Label>
            <div className="flex gap-2">
              <Input
                id="ws-link"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                placeholder="https://meet.google.com/..."
              />
              {meetingLink && (
                <Button asChild variant="outline" size="icon" aria-label="Open meeting link">
                  <a href={meetingLink} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ws-agenda">Discussion agenda</Label>
            <Input
              id="ws-agenda"
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              placeholder="Topics to cover during this session"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Technical questions</Label>
          <div className="flex gap-2">
            <Input
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Add a technical question"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!newQuestion.trim()) return;
                setQuestions((prev) => [...prev, newQuestion.trim()]);
                setNewQuestion('');
              }}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {questions.length > 0 && (
            <ul className="space-y-1.5 text-sm">
              {questions.map((q, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-1.5">
                  <span>{q}</span>
                  <button
                    type="button"
                    aria-label="Remove question"
                    onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <Label>Shared reference links</Label>
          <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
            <Input
              value={newLinkLabel}
              onChange={(e) => setNewLinkLabel(e.target.value)}
              placeholder="Label (e.g., Docs)"
            />
            <Input
              value={newLinkUrl}
              onChange={(e) => setNewLinkUrl(e.target.value)}
              placeholder="https://..."
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!newLinkUrl.trim()) return;
                setLinks((prev) => [...prev, { label: newLinkLabel.trim() || newLinkUrl.trim(), url: newLinkUrl.trim() }]);
                setNewLinkLabel('');
                setNewLinkUrl('');
              }}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {links.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {links.map((link, idx) => (
                <div key={idx} className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-3 py-1 text-xs">
                  <a href={link.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {link.label}
                  </a>
                  <button type="button" onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))} aria-label="Remove link">
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ws-recs">Mentor recommendations</Label>
            <Textarea
              id="ws-recs"
              rows={3}
              value={mentorRecommendations}
              onChange={(e) => setMentorRecommendations(e.target.value)}
              placeholder="Key guidance, architecture decisions, next steps"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ws-notes">Session notes</Label>
            <Textarea
              id="ws-notes"
              rows={3}
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Shared summary notes from the conversation"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Follow-up action items</Label>
          <div className="flex gap-2">
            <Input
              value={newAction}
              onChange={(e) => setNewAction(e.target.value)}
              placeholder="Add an action item"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!newAction.trim()) return;
                setActionItems((prev) => [
                  ...prev,
                  { id: `item-${Date.now()}`, text: newAction.trim(), done: false },
                ]);
                setNewAction('');
              }}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {actionItems.length > 0 && (
            <div className="space-y-1.5">
              {actionItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-sm">
                  <label className="flex items-center gap-2">
                    <Checkbox
                      checked={item.done}
                      onCheckedChange={(checked) =>
                        setActionItems((prev) =>
                          prev.map((a) => (a.id === item.id ? { ...a, done: Boolean(checked) } : a))
                        )
                      }
                    />
                    <span className={item.done ? 'text-muted-foreground line-through' : ''}>{item.text}</span>
                  </label>
                  <button
                    type="button"
                    aria-label="Remove action item"
                    onClick={() => setActionItems((prev) => prev.filter((a) => a.id !== item.id))}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void saveWorkspace()} disabled={updateSession.isPending} className="rounded-full bg-primary-gradient">
            Save workspace
          </Button>
          {(session.status === 'scheduled' || session.status === 'rescheduled') && (
            <>
              <Button onClick={() => void saveWorkspace('completed')} variant="outline" className="rounded-full">
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Mark completed
              </Button>
              <Button onClick={() => void saveWorkspace('cancelled')} variant="ghost" className="rounded-full text-destructive">
                Cancel session
              </Button>
            </>
          )}
        </div>

        {(session.status === 'scheduled' || session.status === 'rescheduled') && (
          <div className="space-y-2 rounded-2xl border border-border/70 p-3">
            <Label className="text-xs font-medium">Reschedule session</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="datetime-local"
                aria-label="New start time"
                className="w-auto"
                value={rescheduleStart}
                onChange={(e) => setRescheduleStart(e.target.value)}
              />
              <Input
                type="datetime-local"
                aria-label="New end time"
                className="w-auto"
                value={rescheduleEnd}
                onChange={(e) => setRescheduleEnd(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={!rescheduleStart || !rescheduleEnd || updateSession.isPending}
                onClick={async () => {
                  try {
                    await updateSession.mutateAsync({
                      id: session.id,
                      body: {
                        scheduledStart: new Date(rescheduleStart).toISOString(),
                        scheduledEnd: new Date(rescheduleEnd).toISOString(),
                      },
                    });
                    toast.success('Session rescheduled.');
                    setRescheduleStart('');
                    setRescheduleEnd('');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Could not reschedule session.');
                  }
                }}
              >
                Update time
              </Button>
            </div>
          </div>
        )}

        {session.status === 'completed' && !session.myFeedbackSubmitted && (
          <form onSubmit={handleFeedbackSubmit} className="space-y-4 rounded-2xl border border-border/70 bg-muted/20 p-4">
            <div className="flex items-center gap-2 font-medium">
              <Star className="h-4 w-4 text-amber-500" />
              Submit session feedback
            </div>
            <div className="grid gap-3 sm:grid-cols-5">
              {[
                ['Technical relevance', techRating, setTechRating],
                ['Communication', commRating, setCommRating],
                ['Helpfulness', helpfulRating, setHelpfulRating],
                ['Practical advice', practicalRating, setPracticalRating],
                ['Overall', overallRating, setOverallRating],
              ].map(([label, val, setter]) => (
                <div key={String(label)} className="space-y-1">
                  <Label className="text-xs">{String(label)}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={Number(val)}
                    onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
            <Textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share constructive feedback (optional)"
            />
            <Button type="submit" disabled={submitFeedback.isPending} className="rounded-full">
              {submitFeedback.isPending ? 'Submitting…' : 'Submit feedback'}
            </Button>
          </form>
        )}

        {session.myFeedbackSubmitted && (
          <p className="text-xs text-muted-foreground">You have already submitted feedback for this session.</p>
        )}
      </CardContent>
    </Card>
  );
}
