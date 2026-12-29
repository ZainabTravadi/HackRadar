import { BarChart3, Star, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  usePersonalMentorshipAnalytics,
  usePlatformMentorshipSummary,
} from '@/lib/mentorApi';
import { getStoredAuthToken } from '@/lib/teamApi';

export function MentorshipAnalytics() {
  const token = getStoredAuthToken();
  const { data: summary } = usePlatformMentorshipSummary();
  const { data: personal } = usePersonalMentorshipAnalytics();

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="rounded-3xl">
          <CardHeader className="pb-2">
            <CardDescription>Public mentors</CardDescription>
            <CardTitle className="text-3xl">{summary?.totalPublicMentors ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {summary?.acceptingMentors ?? 0} currently accepting requests
          </CardContent>
        </Card>
        <Card className="rounded-3xl">
          <CardHeader className="pb-2">
            <CardDescription>Pending requests</CardDescription>
            <CardTitle className="text-3xl">{summary?.pendingRequests ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Out of {summary?.totalRequests ?? 0} total requests
          </CardContent>
        </Card>
        <Card className="rounded-3xl">
          <CardHeader className="pb-2">
            <CardDescription>Completed sessions</CardDescription>
            <CardTitle className="text-3xl">{summary?.completedSessions ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Confirmed mentorship sessions finished
          </CardContent>
        </Card>
        <Card className="rounded-3xl">
          <CardHeader className="pb-2">
            <CardDescription>Average satisfaction</CardDescription>
            <CardTitle className="flex items-center gap-1.5 text-3xl">
              <Star className="h-5 w-5 text-amber-500" />
              {summary?.satisfaction.avgOverallRating !== null && summary?.satisfaction.avgOverallRating !== undefined
                ? summary.satisfaction.avgOverallRating.toFixed(1)
                : '—'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {summary?.satisfaction.reviewCount ?? 0} aggregated participant review(s)
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-3xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-primary" />
              High-demand skills
            </CardTitle>
            <CardDescription>Aggregated from participant mentorship requirements (privacy-safe).</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {(summary?.highDemandSkills ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No skill demand data yet.</p>
            ) : (
              summary!.highDemandSkills.map((item) => (
                <Badge key={item.skill} variant="secondary" className="rounded-full">
                  {item.skill} ({item.count})
                </Badge>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="rounded-3xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-primary" />
              Common technical challenges
            </CardTitle>
            <CardDescription>Inferred challenge categories across submitted requests.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {(summary?.commonChallenges ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No challenge category data yet.</p>
            ) : (
              summary!.commonChallenges.map((item) => (
                <Badge key={item.category} variant="outline" className="rounded-full">
                  {item.category} ({item.count})
                </Badge>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {token && personal && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="rounded-3xl">
            <CardHeader>
              <CardTitle className="text-base">Your mentor activity</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-muted-foreground">Requests received:</span> <strong>{personal.asMentor.requestsReceived}</strong></div>
              <div><span className="text-muted-foreground">Pending:</span> <strong>{personal.asMentor.pendingRequests}</strong></div>
              <div><span className="text-muted-foreground">Active load:</span> <strong>{personal.asMentor.activeMentorships}/{personal.asMentor.maxCapacity}</strong></div>
              <div><span className="text-muted-foreground">Completed:</span> <strong>{personal.asMentor.completedSessions}</strong></div>
            </CardContent>
          </Card>

          <Card className="rounded-3xl">
            <CardHeader>
              <CardTitle className="text-base">Your participant activity</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-muted-foreground">Requirements:</span> <strong>{personal.asParticipant.requirementsCount}</strong></div>
              <div><span className="text-muted-foreground">Requests sent:</span> <strong>{personal.asParticipant.requestsSent}</strong></div>
              <div><span className="text-muted-foreground">Scheduled sessions:</span> <strong>{personal.asParticipant.scheduledSessions}</strong></div>
              <div><span className="text-muted-foreground">Completed:</span> <strong>{personal.asParticipant.completedSessions}</strong></div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
