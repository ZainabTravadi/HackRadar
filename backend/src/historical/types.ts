export interface EditionSummary {
  id: string;
  parentHackathonId: string;
  editionName: string;
  year: number;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  format: string;
  themes: string[];
  prizeAmount: number | null;
  prizeCurrency: string | null;
  sourceUrl: string | null;
  isVerified: boolean;
}

export interface OutcomeSummary {
  id: string;
  editionId: string;
  projectTitle: string;
  projectDescription: string | null;
  outcomeType: 'winner' | 'finalist' | 'honorable_mention' | 'track_winner';
  awardCategory: string | null;
  teamName: string | null;
  technologies: string[];
  repoUrl: string | null;
  announcementUrl: string | null;
  isVerified: boolean;
}

export interface SponsorSummary {
  id: string;
  editionId: string;
  sponsorName: string;
  sponsorCategory: string | null;
  challengeTrack: string | null;
  sourceUrl: string | null;
}

export interface ThemeEvolutionResult {
  recurringThemes: Array<{ theme: string; editionCount: number }>;
  newlyIntroduced: string[];
  discontinued: string[];
}

export interface SponsorEvolutionResult {
  recurringSponsors: string[];
  newSponsors: string[];
  discontinuedSponsors: string[];
}

export interface TechnologyTrendItem {
  technology: string;
  count: number;
  verificationStatus: 'verified' | 'inferred';
}

export interface HistoricalIntelligenceReport {
  hackathonId: string;
  editionCount: number;
  historicalPeriod: string | null;
  editions: EditionSummary[];
  outcomes: OutcomeSummary[];
  sponsors: SponsorSummary[];
  themeEvolution: ThemeEvolutionResult;
  sponsorEvolution: SponsorEvolutionResult;
  technologyTrends: TechnologyTrendItem[];
  prizeHistory: Array<{
    editionId: string;
    editionName: string;
    year: number;
    amount: number | null;
    currency: string | null;
  }>;
  disclaimer: string;
}

export interface HistoricalOutcomeInput {
  projectTitle: string;
  projectDescription?: string | null;
  outcomeType: OutcomeSummary['outcomeType'];
  awardCategory?: string | null;
  teamName?: string | null;
  technologies?: string[];
  repoUrl?: string | null;
  announcementUrl?: string | null;
  isVerified?: boolean;
}

export interface HistoricalSponsorInput {
  sponsorName: string;
  sponsorCategory?: string | null;
  challengeTrack?: string | null;
  sourceUrl?: string | null;
}

export interface HistoricalEditionInput {
  editionName: string;
  year: number;
  startDate?: string | null;
  endDate?: string | null;
  location?: string | null;
  format?: EditionSummary['format'];
  themes?: string[];
  prizeAmount?: number | null;
  prizeCurrency?: string | null;
  sourceUrl?: string | null;
  isVerified?: boolean;
  outcomes?: HistoricalOutcomeInput[];
  sponsors?: HistoricalSponsorInput[];
}
