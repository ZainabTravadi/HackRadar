export type AnalyticsPeriod = 'monthly' | 'yearly' | 'all';

export interface AnalyticsFilter {
  period: AnalyticsPeriod;
  year?: number;
  month?: number; // 1-12
}

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  earnedAt: string;
  verified: boolean;
  category: 'participation' | 'submission' | 'recognition' | 'consistency';
}

export interface TimelineEvent {
  id: string;
  type: 'registration' | 'participation' | 'submission' | 'finalist' | 'award';
  title: string;
  hackathonTitle: string;
  date: string;
  verified: boolean;
}

export interface DistributionItem {
  name: string;
  count: number;
}

export interface PersonalAnalyticsResponse {
  availableYears: number[];
  overview: {
    registered: number;
    participated: number;
    completed: number;
    ongoing: number;
    submissions: number;
    awards: number;
    finalistPositions: number;
    participationRate: number;
    submissionRate: number;
  };
  participation: {
    monthly: Array<{ period: string; count: number }>;
    yearly: Array<{ period: string; count: number }>;
    statusDistribution: DistributionItem[];
    timeline: TimelineEvent[];
  };
  projects: Array<{
    id: string;
    title: string;
    hackathonId: string;
    hackathonTitle: string;
    status: string;
    submittedAt: string;
    technologies: string[];
    languages: string[];
    frameworks: string[];
    repoUrl: string | null;
    liveUrl: string | null;
    awardTitle: string | null;
    isFinalist: boolean;
    isVerified: boolean;
  }>;
  technologies: {
    languages: DistributionItem[];
    frameworks: DistributionItem[];
    mostUsed: DistributionItem[];
  };
  achievements: AchievementItem[];
  categories: DistributionItem[];
  lastUpdated: string;
}
