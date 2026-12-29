import { getApiBaseUrl } from './api';

export interface HistoricalReportDTO {
  hackathonId: string;
  editionCount: number;
  historicalPeriod: string | null;
  editions: Array<{
    id: string;
    editionName: string;
    year: number;
    location: string | null;
    format: string;
    themes: string[];
    prizeAmount: number | null;
    prizeCurrency: string | null;
    sourceUrl: string | null;
    isVerified: boolean;
  }>;
  sponsors: Array<{
    id: string;
    editionId: string;
    sponsorName: string;
    sponsorCategory: string | null;
    challengeTrack: string | null;
    sourceUrl: string | null;
  }>;
  outcomes: Array<{
    id: string;
    editionId: string;
    projectTitle: string;
    projectDescription: string | null;
    outcomeType: string;
    awardCategory: string | null;
    teamName: string | null;
    technologies: string[];
    repoUrl: string | null;
    announcementUrl: string | null;
    isVerified: boolean;
  }>;
  themeEvolution: {
    recurringThemes: Array<{ theme: string; editionCount: number }>;
    newlyIntroduced: string[];
    discontinued: string[];
  };
  sponsorEvolution: {
    recurringSponsors: string[];
    newSponsors: string[];
    discontinuedSponsors: string[];
  };
  technologyTrends: Array<{
    technology: string;
    count: number;
    verificationStatus: 'verified' | 'inferred';
  }>;
  prizeHistory: Array<{
    editionId: string;
    editionName: string;
    year: number;
    amount: number | null;
    currency: string | null;
  }>;
  disclaimer: string;
}

export async function fetchHistoricalIntelligence(idOrSlug: string): Promise<{
  hackathon: { id: string; slug: string; title: string };
  report: HistoricalReportDTO;
}> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}/api/hackathons/${encodeURIComponent(idOrSlug)}/historical`);
  const data = (await res.json().catch(() => ({}))) as {
    hackathon?: { id: string; slug: string; title: string };
    report?: HistoricalReportDTO;
    error?: string;
  };
  if (!res.ok || !data.report || !data.hackathon) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return { hackathon: data.hackathon, report: data.report };
}
