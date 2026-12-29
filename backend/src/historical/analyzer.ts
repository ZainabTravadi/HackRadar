import type {
  EditionSummary,
  OutcomeSummary,
  SponsorEvolutionResult,
  SponsorSummary,
  TechnologyTrendItem,
  ThemeEvolutionResult,
} from './types';

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function analyzeThemeEvolution(editions: EditionSummary[]): ThemeEvolutionResult {
  if (editions.length === 0) {
    return { recurringThemes: [], newlyIntroduced: [], discontinued: [] };
  }

  const sorted = editions.slice().sort((a, b) => a.year - b.year);
  const themeEditionCounts = new Map<string, { label: string; count: number }>();

  for (const ed of sorted) {
    const unique = new Set<string>();
    for (const t of ed.themes) {
      const key = normalize(t);
      if (!key || unique.has(key)) continue;
      unique.add(key);
      const prev = themeEditionCounts.get(key);
      themeEditionCounts.set(key, { label: prev?.label ?? t.trim(), count: (prev?.count ?? 0) + 1 });
    }
  }

  const recurringThemes = [...themeEditionCounts.values()]
    .filter((entry) => entry.count >= 2)
    .map((entry) => ({ theme: entry.label, editionCount: entry.count }))
    .sort((a, b) => b.editionCount - a.editionCount);

  if (sorted.length < 2) {
    return { recurringThemes, newlyIntroduced: [], discontinued: [] };
  }

  const latest = sorted[sorted.length - 1];
  const latestSet = new Set(latest.themes.map(normalize));
  const previousSet = new Set(sorted.slice(0, -1).flatMap((e) => e.themes.map(normalize)));

  const newlyIntroduced = latest.themes.filter((t) => !previousSet.has(normalize(t)));
  const discontinued = [...previousSet]
    .filter((key) => !latestSet.has(key))
    .map((key) => themeEditionCounts.get(key)?.label ?? key);

  return { recurringThemes, newlyIntroduced, discontinued };
}

export function analyzeSponsorEvolution(
  editions: EditionSummary[],
  sponsors: SponsorSummary[]
): SponsorEvolutionResult {
  if (editions.length === 0 || sponsors.length === 0) {
    return { recurringSponsors: [], newSponsors: [], discontinuedSponsors: [] };
  }

  const sorted = editions.slice().sort((a, b) => a.year - b.year);
  const sponsorByEdition = new Map<string, Set<string>>();
  const labels = new Map<string, string>();

  for (const s of sponsors) {
    const key = normalize(s.sponsorName);
    if (!key) continue;
    if (!labels.has(key)) labels.set(key, s.sponsorName.trim());
    const set = sponsorByEdition.get(s.editionId) ?? new Set<string>();
    set.add(key);
    sponsorByEdition.set(s.editionId, set);
  }

  const appearanceCounts = new Map<string, number>();
  for (const set of sponsorByEdition.values()) {
    for (const key of set) {
      appearanceCounts.set(key, (appearanceCounts.get(key) ?? 0) + 1);
    }
  }

  const recurringSponsors = [...appearanceCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([key]) => labels.get(key) ?? key);

  if (sorted.length < 2) {
    return { recurringSponsors, newSponsors: [], discontinuedSponsors: [] };
  }

  const latestSet = sponsorByEdition.get(sorted[sorted.length - 1].id) ?? new Set<string>();
  const earlierSet = new Set<string>();
  for (const ed of sorted.slice(0, -1)) {
    for (const key of sponsorByEdition.get(ed.id) ?? []) earlierSet.add(key);
  }

  const newSponsors = [...latestSet].filter((k) => !earlierSet.has(k)).map((k) => labels.get(k) ?? k);
  const discontinuedSponsors = [...earlierSet].filter((k) => !latestSet.has(k)).map((k) => labels.get(k) ?? k);

  return { recurringSponsors, newSponsors, discontinuedSponsors };
}

export function aggregateTechnologyTrends(outcomes: OutcomeSummary[]): TechnologyTrendItem[] {
  const counts = new Map<string, { label: string; count: number; hasVerified: boolean }>();

  for (const outcome of outcomes) {
    const seenInProject = new Set<string>();
    for (const tech of outcome.technologies) {
      const key = normalize(tech);
      if (!key || seenInProject.has(key)) continue;
      seenInProject.add(key);
      const prev = counts.get(key);
      counts.set(key, {
        label: prev?.label ?? tech.trim(),
        count: (prev?.count ?? 0) + 1,
        hasVerified: Boolean(prev?.hasVerified || outcome.isVerified),
      });
    }
  }

  return [...counts.values()]
    .map((entry) => ({
      technology: entry.label,
      count: entry.count,
      verificationStatus: entry.hasVerified ? 'verified' as const : 'inferred' as const,
    }))
    .sort((a, b) => b.count - a.count);
}
