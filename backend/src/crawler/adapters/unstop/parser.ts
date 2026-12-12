import type { RawHackathon, Eligibility } from '../../../pipeline/normalizer';

export function parseUnstopPayload(payload: unknown): RawHackathon[] {
  if (!payload || typeof payload !== 'object') {
    if (typeof payload === 'string') {
      try {
        const parsed = JSON.parse(payload);
        return parseUnstopPayload(parsed);
      } catch {
        return [];
      }
    }

    return [];
  }

  const root = payload as Record<string, unknown>;
  const dataEntries = Array.isArray(root.data) ? root.data : Array.isArray((root as Record<string, any>).data?.data) ? (root as Record<string, any>).data.data : [];

  return dataEntries.slice(0, 25).map((entry: any, index: number) => ({
    title: (entry?.title as string) || `Unstop hackathon ${index + 1}`,
    description: stripHtml(entry?.details ?? entry?.description ?? ''),
    sourceUrl: entry?.seo_url ? String(entry.seo_url) : `https://unstop.com/${entry?.public_url ?? ''}`,
    sourceId: String(entry?.id ?? entry?.public_url ?? index),
    source: 'unstop',
    imageUrl: extractUnstopArtwork(entry),
    organizerName: entry?.organisation?.name ? String(entry.organisation.name) : undefined,
    registrationDeadline: parseDate(entry?.registration_deadline),
    prizeText: extractPrizeText(entry?.prizes),
    locationText: entry?.region ? String(entry.region) : undefined,
    eligibility: parseUnstopEligibility(entry?.eligibility, entry?.filters),
    rawData: { entry, payload },
  }));
}

/**
 * Unstop opportunity cards can expose event artwork separately from the
 * organisation mark. Prefer explicit event-cover/banner fields; logoUrl2 is
 * only a fallback because it may represent the organiser's logo.
 *
 * Supported cover-field precedence:
 * bannerImageUrl -> banner_image_url -> coverImageUrl -> cover_image_url ->
 * bannerImage -> banner_image -> coverImage -> cover_image -> logoUrl2.
 */
function extractUnstopArtwork(entry: unknown): string | undefined {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return undefined;
  const fields = entry as Record<string, unknown>;
  const eventCoverFields = [
    'bannerImageUrl',
    'banner_image_url',
    'coverImageUrl',
    'cover_image_url',
    'bannerImage',
    'banner_image',
    'coverImage',
    'cover_image',
  ] as const;

  for (const field of eventCoverFields) {
    const candidate = normalizeUnstopImageUrl(fields[field]);
    if (candidate) return candidate;
  }

  return normalizeUnstopImageUrl(fields.logoUrl2);
}

function normalizeUnstopImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  try {
    const url = new URL(value.trim(), 'https://unstop.com');
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function stripHtml(value: string): string {
  if (!value) {
    return '';
  }

  return value.replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').trim();
}

function parseDate(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function extractPrizeText(prizes: unknown): string | undefined {
  if (!Array.isArray(prizes) || prizes.length === 0) {
    return undefined;
  }

  return prizes
    .map((prize) => {
      const item = prize as Record<string, unknown>;
      return [item?.rank ? String(item.rank) : '', item?.cash ? `${item.cash}` : '', item?.currencyCode ? String(item.currencyCode) : ''].filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' | ');
}

// Only explicit, unambiguous eligibility labels are supported.
export function parseUnstopEligibility(value: unknown, filters?: unknown): Eligibility {
  const explicitValue = typeof value === 'string' ? value.trim().toLowerCase() : '';
  switch (explicitValue) {
    case 'open': case 'open to all': case 'open to everyone': return 'open';
    case 'student_only': case 'students only': case 'student only': return 'student_only';
    case 'invite_only': case 'invite only': case 'invitation only': return 'invite_only';
    case 'regional': case 'regional only': return 'regional';
    default:
      if (explicitValue) return 'unknown';
  }

  if (!Array.isArray(filters)) return 'unknown';
  const eligibleCategories = filters.filter(isUnstopEligibilityFilter).map(({ name }) => name);
  if (!eligibleCategories.length) return 'unknown';

  const onlyStudents = eligibleCategories.every((name) =>
    typeof name === 'string' &&
    /\\b(students?|undergraduates?|postgraduates?)\\b/i.test(name) &&
    !/\\b(professionals?|freshers?|alumni|working)\\b/i.test(name),
  );
  return onlyStudents ? 'student_only' : 'unknown';
}

function isUnstopEligibilityFilter(value: unknown): value is { type: string; name?: unknown } {
  return typeof value === 'object' && value !== null &&
    'type' in value && typeof value.type === 'string' && value.type.toLowerCase() === 'eligible';
}
