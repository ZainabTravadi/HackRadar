import type { AchievementItem } from './types';

export interface AchievementParticipationInput {
  status: string;
  registeredAt: Date;
  participatedAt: Date | null;
}

export interface AchievementSubmissionInput {
  status: string;
  submittedAt: Date;
  isFinalist: boolean;
  awardTitle: string | null;
  isVerified: boolean;
}

function hasConsecutiveMonths(dates: Date[]): boolean {
  if (dates.length < 2) return false;
  const monthKeys = [...new Set(dates.map((d) => d.getUTCFullYear() * 12 + d.getUTCMonth()))].sort((a, b) => a - b);
  for (let i = 1; i < monthKeys.length; i++) {
    if (monthKeys[i] - monthKeys[i - 1] === 1) return true;
  }
  return false;
}

export function calculateAchievements(
  participations: AchievementParticipationInput[],
  submissions: AchievementSubmissionInput[]
): AchievementItem[] {
  const achievements: AchievementItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: AchievementItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    achievements.push(item);
  };

  const activeParticipations = participations
    .filter((p) => p.status === 'participating' || p.status === 'completed')
    .sort((a, b) => (a.participatedAt ?? a.registeredAt).getTime() - (b.participatedAt ?? b.registeredAt).getTime());

  const sortedSubmissions = submissions
    .filter((submission) => submission.status !== 'draft')
    .slice()
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());

  if (activeParticipations.length >= 1) {
    const first = activeParticipations[0];
    pushUnique({
      id: 'first_step',
      title: 'First Step',
      description: 'Participated in your first hackathon.',
      earnedAt: (first.participatedAt ?? first.registeredAt).toISOString(),
      verified: false,
      category: 'participation',
    });
  }

  if (activeParticipations.length >= 5) {
    const fifth = activeParticipations[4];
    pushUnique({
      id: 'explorer',
      title: 'Explorer',
      description: 'Participated in 5 hackathons.',
      earnedAt: (fifth.participatedAt ?? fifth.registeredAt).toISOString(),
      verified: false,
      category: 'participation',
    });
  }

  if (activeParticipations.length >= 10) {
    const tenth = activeParticipations[9];
    pushUnique({
      id: 'dedicated',
      title: 'Dedicated',
      description: 'Participated in 10 hackathons.',
      earnedAt: (tenth.participatedAt ?? tenth.registeredAt).toISOString(),
      verified: false,
      category: 'participation',
    });
  }

  if (sortedSubmissions.length >= 1) {
    pushUnique({
      id: 'builder',
      title: 'Builder',
      description: 'Submitted your first hackathon project.',
      earnedAt: sortedSubmissions[0].submittedAt.toISOString(),
      verified: sortedSubmissions[0].isVerified,
      category: 'submission',
    });
  }

  if (sortedSubmissions.length >= 5) {
    pushUnique({
      id: 'creator',
      title: 'Creator',
      description: 'Submitted 5 hackathon projects.',
      earnedAt: sortedSubmissions[4].submittedAt.toISOString(),
      verified: sortedSubmissions[4].isVerified,
      category: 'submission',
    });
  }

  const verifiedFinalist = sortedSubmissions.find((s) => (s.isFinalist || s.status === 'finalist') && s.isVerified);
  if (verifiedFinalist) {
    pushUnique({
      id: 'finalist',
      title: 'Finalist',
      description: 'Recorded a verified finalist position.',
      earnedAt: verifiedFinalist.submittedAt.toISOString(),
      verified: true,
      category: 'recognition',
    });
  }

  const verifiedAward = sortedSubmissions.find((s) => (Boolean(s.awardTitle) || s.status === 'winner') && s.isVerified);
  if (verifiedAward) {
    pushUnique({
      id: 'winner',
      title: 'Winner',
      description: `Recorded a verified award${verifiedAward.awardTitle ? `: ${verifiedAward.awardTitle}` : ''}.`,
      earnedAt: verifiedAward.submittedAt.toISOString(),
      verified: true,
      category: 'recognition',
    });
  }

  const participationDates = activeParticipations.map((p) => p.participatedAt ?? p.registeredAt);
  if (hasConsecutiveMonths(participationDates)) {
    const latest = participationDates[participationDates.length - 1];
    pushUnique({
      id: 'consistent',
      title: 'Consistent',
      description: 'Participated in hackathons in consecutive months.',
      earnedAt: latest.toISOString(),
      verified: false,
      category: 'consistency',
    });
  }

  return achievements;
}
