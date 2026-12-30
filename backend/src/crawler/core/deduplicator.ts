import { db } from '../../db';
import { hackathons } from '../../db/schema';

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'gclid', 'fbclid', 'msclkid', 'ttclid', 'li_fat_id',
  'ref', 'source', 'campaign', 'medium', 'term', 'content',
  '_ga', '_gl', 'mc_cid', 'mc_eid', 'hsCtaTracking',
  'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic',
  'affiliate', 'partner', 'referral', 'promo', 'discount',
];

export interface DuplicateCandidate {
  source: string;
  sourceId: string;
  sourceUrl: string;
  title?: string | null;
  organizerName?: string | null;
  location?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
  registrationDeadline?: Date | null;
}

const dateFields = ['startDate', 'endDate', 'registrationDeadline'] as const;

export class Deduplicator {
  async isDuplicate(candidate: DuplicateCandidate): Promise<boolean>;
  async isDuplicate(source: string, sourceId: string, sourceUrl: string): Promise<boolean>;
  async isDuplicate(input: DuplicateCandidate | string, sourceId = '', sourceUrl = ''): Promise<boolean> {
    const candidate = typeof input === 'string' ? { source: input, sourceId, sourceUrl } : input;
    return (await this.findDuplicates([candidate]))[0] ?? false;
  }

  async findDuplicates(candidates: DuplicateCandidate[]): Promise<boolean[]> {
    if (candidates.length === 0) return [];

    // Load the comparison snapshot once for the whole adapter normalization pass,
    // rather than issuing an all-record query for every candidate.
    // Canonical URL and text comparisons must include records from every source.
    const existing = await db.select({
      source: hackathons.source,
      sourceId: hackathons.sourceId,
      title: hackathons.title,
      sourceUrl: hackathons.sourceUrl,
      organizerName: hackathons.organizerName,
      location: hackathons.location,
      startDate: hackathons.startDate,
      endDate: hackathons.endDate,
      registrationDeadline: hackathons.registrationDeadline,
    }).from(hackathons);
    const seenInBatch: DuplicateCandidate[] = [];
    return candidates.map(candidate => {
      const isDup =
        existing.some(row => this.matches(candidate, row)) ||
        seenInBatch.some(prev => this.matches(candidate, prev));
      if (!isDup) {
        seenInBatch.push(candidate);
      }
      return isDup;
    });
  }

  private matches(candidate: DuplicateCandidate, row: DuplicateCandidate): boolean {
    if (candidate.sourceId && candidate.source === row.source && candidate.sourceId === row.sourceId) return true;
    const url = this.normalizeUrl(candidate.sourceUrl);
    if (url && url === this.normalizeUrl(row.sourceUrl)) return true;

    const sameTitle = this.sameText(candidate.title, row.title);
    const sameOrganizer = this.sameText(candidate.organizerName, row.organizerName);
    const sameLocation = this.sameText(candidate.location, row.location);
    // Recurring events can share a title and organizer but occur on different dates.
    const conflictingDate = dateFields.some(field => {
      const left = this.dateKey(candidate[field]);
      const right = this.dateKey(row[field]);
      return left !== null && right !== null && left !== right;
    });
    return !conflictingDate && sameTitle && (sameOrganizer || sameLocation) && this.sameDate(candidate, row);
  }

  private sameText(left?: string | null, right?: string | null): boolean {
    const normalize = (value?: string | null) => (value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const value = normalize(left);
    return Boolean(value && value === normalize(right));
  }

  private normalizeUrl(value: string): string {
    try {
      const parsed = new URL(value);
      if (!['http:', 'https:'].includes(parsed.protocol)) return '';
      for (const param of TRACKING_PARAMS) parsed.searchParams.delete(param);
      parsed.searchParams.sort();
      const hostname = parsed.host.replace(/^www\./, '').toLowerCase();
      const pathname = parsed.pathname.replace(/\/$/, '') || '/';
      return hostname + pathname + parsed.search;
    } catch {
      return '';
    }
  }

  private dateKey(value?: Date | null): string | null {
    return value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  }

  private sameDate(candidate: DuplicateCandidate, row: DuplicateCandidate): boolean {
    return dateFields.some(field => {
      const value = this.dateKey(candidate[field]);
      return value !== null && value === this.dateKey(row[field]);
    });
  }
}
