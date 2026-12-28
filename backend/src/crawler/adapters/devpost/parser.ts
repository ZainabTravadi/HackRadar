import type { RawHackathon } from '../../../pipeline/normalizer';

interface DevpostApiHackathon {
  id: number | string;
  title: string;
  url: string;
  tagline?: string | null;
  submission_period_dates?: string | null;
  prize_amount?: string | number | null;
  registrations_count?: number | string | null;
  location?: string | null;
  themes?: unknown[] | null;
  organization_name?: string | null;
  thumbnail_url?: unknown;
}

function normalizeThemes(value: unknown[] | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const themes: string[] = [];

  for (const entry of value) {
    if (typeof entry === 'string') {
      const normalized = entry.trim();
      if (normalized.length > 0) {
        themes.push(normalized);
      }
      continue;
    }

    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const labelCandidate = [record.name, record.title, record.slug]
      .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
    if (labelCandidate === undefined) {
      continue;
    }

    const normalized = labelCandidate.trim();
    if (normalized.length > 0) {
      themes.push(normalized);
    }
  }

  return themes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isOptionalNumberOrString(value: unknown): boolean {
  return value === undefined || value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value));
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;

  try {
    const { protocol } = new URL(value.trim());
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

function isDevpostHackathon(value: unknown): value is DevpostApiHackathon {
  if (!isRecord(value)) return false;

  const validId =
    (typeof value.id === 'string' && value.id.trim().length > 0) ||
    (typeof value.id === 'number' && Number.isFinite(value.id));

  return validId &&
    typeof value.title === 'string' &&
    value.title.trim().length > 0 &&
    isHttpUrl(value.url) &&
    isOptionalString(value.tagline) &&
    isOptionalString(value.submission_period_dates) &&
    isOptionalString(value.location) &&
    isOptionalString(value.organization_name) &&
    isOptionalNumberOrString(value.prize_amount) &&
    isOptionalNumberOrString(value.registrations_count) &&
    (value.themes === undefined || value.themes === null || Array.isArray(value.themes));
}

export function parseDevpostPayload(payload: unknown, responseUrl?: string): RawHackathon[] {
  if (!isRecord(payload) || !Array.isArray(payload.hackathons)) {
    return [];
  }

  return payload.hackathons.flatMap((item) => {
    if (!isDevpostHackathon(item)) {
      return [];
    }

    const participantCount = parseRegistrationCount(item.registrations_count);
    if (participantCount === null) {
      return [];
    }

    const title = item.title.trim();
    const submissionPeriod = item.submission_period_dates?.trim() ?? '';
    const startDate = parseDateFromRange(submissionPeriod, true);
    const submissionDeadline = parseDateFromRange(submissionPeriod, false);

    const descriptionText = normalizeDescription(item.tagline?.trim() || '', title);
    const imageUrl = normalizeThumbnailUrl(item.thumbnail_url, responseUrl);

    return [{
      title,
      description: descriptionText,
      sourceUrl: item.url.trim(),
      sourceId: String(item.id).trim(),
      source: 'devpost',
      organizerName: item.organization_name?.trim() || undefined,
      submissionDeadline,
      startDate,
      prizeText: item.prize_amount != null ? String(item.prize_amount).trim() : undefined,
      locationText: item.location?.trim() || undefined,
      themeText: normalizeThemes(item.themes).join(', ') || undefined,
      participantCount,
      ...(imageUrl ? { imageUrl } : {}),
      rawData: {
        payload: item,
        parsedAt: new Date().toISOString(),
      },
    }];
  });
}

function parseDateFromRange(value: string, first: boolean): Date | undefined {
  if (!value) {
    return undefined;
  }

  const parts = value.split(/\s+(?:-|\u2013|\u2014|to)\s+/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) {
    return undefined;
  }

  const candidate = first ? parts[0] : parts[parts.length - 1];
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function normalizeDescription(value: string, fallbackTitle: string): string {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return fallbackTitle;
  }

  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

function parseRegistrationCount(value: number | string | null | undefined): number | null | undefined {
  const amount = typeof value === 'string' ? value.trim() : value;
  if (amount == null || amount === '') return undefined;

  if (typeof amount === 'string' && !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount)) {
    return null;
  }

  const parsed = typeof amount === 'string' ? Number(amount.replace(/,/g, '')) : amount;
  const count = Math.trunc(parsed);
  // The persisted participant count uses a PostgreSQL integer column.
  return parsed >= 0 && count <= 2_147_483_647 ? count : null;
}

/**
 * Devpost listing thumbnails may be protocol-relative CloudFront URLs.
 * Resolve those against the response URL and force HTTPS; accept only valid
 * absolute HTTP(S) URLs otherwise. Missing or malformed thumbnails are omitted
 * so persistence can distinguish an absent value from an explicit image.
 */
function normalizeThumbnailUrl(value: unknown, responseUrl?: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  const candidate = value.trim();
  try {
    if (candidate.startsWith('//')) {
      if (!responseUrl) return undefined;
      const resolved = new URL(candidate, responseUrl);
      resolved.protocol = 'https:';
      return resolved.toString();
    }

    const resolved = new URL(candidate);
    return resolved.protocol === 'https:' || resolved.protocol === 'http:'
      ? resolved.toString()
      : undefined;
  } catch {
    return undefined;
  }
}
