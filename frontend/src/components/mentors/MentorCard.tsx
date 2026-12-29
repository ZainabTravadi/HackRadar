import { Clock, Globe, MessageSquare, Star, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  DAY_LABELS,
  EXPERIENCE_LABELS,
  FORMAT_LABELS,
  type MentorMatchDTO,
  type MentorProfileDTO,
} from '@/lib/mentorApi';

const CAPACITY_STYLE: Record<MentorProfileDTO['capacityStatus'], string> = {
  available: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  limited: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  full: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  unavailable: 'border-border bg-muted text-muted-foreground',
};

const CAPACITY_LABEL: Record<MentorProfileDTO['capacityStatus'], string> = {
  available: 'Accepting',
  limited: '1 slot left',
  full: 'At capacity',
  unavailable: 'Unavailable',
};

export function MentorCard({
  mentor,
  match,
  onRequest,
  onViewProfile,
}: {
  mentor: MentorProfileDTO;
  match?: MentorMatchDTO;
  onRequest: (mentor: MentorProfileDTO) => void;
  onViewProfile?: (mentor: MentorProfileDTO) => void;
}) {
  const canRequest = mentor.isAcceptingRequests && mentor.remainingCapacity > 0;
  const allSkills = [...new Set([...mentor.technicalSkills, ...mentor.techStacks, ...mentor.programmingLanguages])].slice(0, 8);

  return (
    <Card className="flex h-full flex-col rounded-3xl border-border/70">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-lg">{mentor.displayName}</CardTitle>
            <CardDescription className="mt-0.5">
              {mentor.headline || `${EXPERIENCE_LABELS[mentor.experienceLevel]} mentor`}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            {match && (
              <Badge className="bg-primary-gradient text-primary-foreground">
                {match.score}% match
              </Badge>
            )}
            <Badge variant="outline" className={CAPACITY_STYLE[mentor.capacityStatus]}>
              {CAPACITY_LABEL[mentor.capacityStatus]}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4 pt-0">
        {mentor.bio && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{mentor.bio}</p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {allSkills.map((skill) => (
            <Badge key={skill} variant="secondary" className="rounded-full text-xs">
              {skill}
            </Badge>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 text-primary" />
            <span>{FORMAT_LABELS[mentor.mentoringFormat]}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-primary" />
            <span>
              {mentor.remainingCapacity}/{mentor.maxCapacity} open
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-primary" />
            <span className="truncate">{mentor.spokenLanguages.join(', ') || 'Not listed'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Star className="h-3.5 w-3.5 text-amber-500" />
            <span>
              {mentor.reputation.avgOverallRating !== null
                ? `${mentor.reputation.avgOverallRating.toFixed(1)} (${mentor.reputation.reviewCount})`
                : 'No reviews yet'}
            </span>
          </div>
        </div>

        {mentor.availabilitySlots.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">
              {mentor.availabilitySlots
                .slice(0, 3)
                .map((s) => `${DAY_LABELS[s.dayOfWeek]} ${s.startTime}-${s.endTime}`)
                .join(' · ')}
              {mentor.availabilitySlots.length > 3 ? ` +${mentor.availabilitySlots.length - 3}` : ''} ({mentor.timezone})
            </span>
          </div>
        )}

        {match && (
          <div className="space-y-2 rounded-2xl border border-border/70 bg-muted/30 p-3">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
              {[
                ['Skills', match.dimensionScores.skills],
                ['Project fit', match.dimensionScores.projectContext],
                ['Expertise', match.dimensionScores.expertise],
                ['Availability', match.dimensionScores.availability],
              ].map(([label, value]) => (
                <div key={String(label)} className="space-y-1">
                  <div className="flex justify-between text-muted-foreground">
                    <span>{label}</span>
                    <span className="font-medium text-foreground">{value}%</span>
                  </div>
                  <Progress value={Number(value)} className="h-1.5" />
                </div>
              ))}
            </div>
            {match.reasons.length > 0 && (
              <ul className="space-y-1 text-xs text-foreground/90">
                {match.reasons.slice(0, 3).map((reason) => (
                  <li key={reason}>• {reason}</li>
                ))}
              </ul>
            )}
            {match.gaps.length > 0 && (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {match.gaps.slice(0, 2).map((gap) => (
                  <li key={gap}>Note: {gap}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="mt-auto flex gap-2 pt-1">
          {onViewProfile && (
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => onViewProfile(mentor)}
            >
              View profile
            </Button>
          )}
          <Button
            className="flex-1 rounded-full"
            variant={canRequest ? 'default' : 'outline'}
            disabled={!canRequest}
            onClick={() => onRequest(mentor)}
          >
            {canRequest ? 'Request mentorship' : CAPACITY_LABEL[mentor.capacityStatus]}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
