import { Clock, Globe, MessageSquare, Star, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DAY_LABELS,
  EXPERIENCE_LABELS,
  FORMAT_LABELS,
  usePublicMentorDetail,
  type MentorProfileDTO,
} from '@/lib/mentorApi';

export function MentorDetailDialog({
  mentorUserId,
  open,
  onOpenChange,
  onRequest,
}: {
  mentorUserId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequest: (mentor: MentorProfileDTO) => void;
}) {
  const { data, isLoading, error } = usePublicMentorDetail(open ? mentorUserId : null);
  const mentor = data?.mentor;
  const reviews = data?.recentFeedback ?? [];
  const canRequest = Boolean(mentor && mentor.isAcceptingRequests && mentor.remainingCapacity > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-3xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mentor?.displayName ?? 'Mentor profile'}</DialogTitle>
          <DialogDescription>
            {mentor?.headline || (mentor ? `${EXPERIENCE_LABELS[mentor.experienceLevel]} mentor` : 'Loading mentor details…')}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">Loading profile and feedback…</p>
        ) : error || !mentor ? (
          <p className="py-6 text-sm text-destructive">Could not load this mentor profile.</p>
        ) : (
          <div className="space-y-5 text-sm">
            {mentor.bio && <p className="text-muted-foreground">{mentor.bio}</p>}

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border/70 bg-muted/20 p-3 text-xs sm:grid-cols-4">
              <div className="flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-primary" />
                <span>{FORMAT_LABELS[mentor.mentoringFormat]}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-primary" />
                <span>{mentor.remainingCapacity}/{mentor.maxCapacity} open</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-primary" />
                <span>{mentor.spokenLanguages.join(', ') || 'Not listed'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  {mentor.reputation.avgOverallRating !== null
                    ? `${mentor.reputation.avgOverallRating.toFixed(1)}/5 (${mentor.reputation.reviewCount})`
                    : 'No reviews yet'}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Technical skills', mentor.technicalSkills],
                ['Areas of expertise', mentor.expertiseAreas],
                ['Domains', mentor.domains],
                ['Preferred topics', mentor.preferredTopics],
                ['Programming languages', mentor.programmingLanguages],
                ['Tech stacks', mentor.techStacks],
              ].map(([label, items]) =>
                (items as string[]).length > 0 ? (
                  <div key={String(label)} className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">{String(label)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(items as string[]).map((item) => (
                        <Badge key={item} variant="secondary" className="rounded-full text-xs">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null
              )}
            </div>

            {mentor.availabilitySlots.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Weekly availability ({mentor.timezone})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {mentor.availabilitySlots.map((slot, idx) => (
                    <Badge key={idx} variant="outline" className="rounded-full text-xs">
                      {DAY_LABELS[slot.dayOfWeek]} {slot.startTime}–{slot.endTime}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {mentor.reputation.reviewCount > 0 && (
              <div className="space-y-2 rounded-2xl border border-border/70 p-3">
                <p className="text-xs font-medium text-muted-foreground">Reputation breakdown</p>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div>Technical: <strong>{mentor.reputation.avgTechnicalRelevance?.toFixed(1) ?? '—'}/5</strong></div>
                  <div>Communication: <strong>{mentor.reputation.avgCommunicationQuality?.toFixed(1) ?? '—'}/5</strong></div>
                  <div>Helpfulness: <strong>{mentor.reputation.avgHelpfulness?.toFixed(1) ?? '—'}/5</strong></div>
                  <div>Practical: <strong>{mentor.reputation.avgPracticalRecommendations?.toFixed(1) ?? '—'}/5</strong></div>
                </div>
              </div>
            )}

            {reviews.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Recent participant feedback</p>
                <div className="space-y-2">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="rounded-2xl border border-border/60 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{rev.overallRating}/5 overall</span>
                        <span className="text-muted-foreground">
                          {new Date(rev.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      {rev.comment && <p className="mt-1 text-muted-foreground">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-full">
            Close
          </Button>
          {mentor && (
            <Button
              type="button"
              disabled={!canRequest}
              className="rounded-full bg-primary-gradient"
              onClick={() => {
                onOpenChange(false);
                onRequest(mentor);
              }}
            >
              {canRequest ? 'Request mentorship' : 'Unavailable'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
