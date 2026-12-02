import type { RawHackathon } from '../../../pipeline/normalizer';

interface DevpostApiHackathon {
  id: number | string;
  title: string;
  url: string;
  tagline?: string;
  submission_period_dates?: string;
  prize_amount?: string | number | null;
  registrations_count?: number | string | null;
  location?: string | null;
  themes?: unknown[] | null;
  organization_name?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isOptionalNumberOrString(value: unknown): boolean {
  return value === undefined || value === null ||
    (typeof value === 'string' && value.trim().length > 0) ||
    (typeof value === 'number' && Number.isFinite(value));
}

function isDevpostHackathon(value: unknown): value is DevpostApiHackathon {
  if (!isRecord(value)) return false;

  const validId =
    (typeof value.id === 'string' && value.id.trim().length > 0) ||
    (typeof value.id === 'number' && Number.isFinite(value.id));

  return validId &&
    typeof value.title === 'string' &&
    value.title.trim().length > 0 &&
    typeof value.url === 'string' &&
    value.url.trim().length > 0 &&
    isOptionalString(value.tagline) &&
    isOptionalString(value.submission_period_dates) &&
    isOptionalString(value.location) &&
    isOptionalString(value.organization_name) &&
    isOptionalNumberOrString(value.prize_amount) &&
    isOptionalNumberOrString(value.registrations_count) &&
    (value.themes === undefined || value.themes === null || Array.isArray(value.themes));
}

export function parseDevpostPayload(payload: unknown): RawHackathon[] {
  if (!isRecord(payload) || !Array.isArray(payload.hackathons)) {
    return [];
  }

  return payload.hackathons.flatMap((entry) => {
    if (!isDevpostHackathon(entry)) {
      return [];
    }

    const item = entry;
    const title = item.title.trim();
    const sourceUrl = item.url.trim();
    const sourceId = String(item.id).trim();

    if (!title || !sourceUrl || !sourceId) {
      return [];
    }

    const submissionPeriod = item.submission_period_dates?.trim() ?? '';
    const startDate = parseDateFromRange(submissionPeriod, true);
    const submissionDeadline = parseDateFromRange(submissionPeriod, false);

    const descriptionText = normalizeDescription(item.tagline?.trim() || '', title);

    return [{
      title,
      description: descriptionText,
      sourceUrl,
      sourceId,
      source: 'devpost',
      organizerName: item.organization_name?.trim() || undefined,
      submissionDeadline,
      startDate,
      prizeText: item.prize_amount != null ? String(item.prize_amount).trim() : undefined,
      locationText: item.location?.trim() || undefined,
      participantCount: toNumberOrNull(item.registrations_count),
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

function toNumberOrNull(value: number | string | null | undefined): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isNaN(parsed) ? undefined : Math.trunc(parsed);
  }

  return undefined;
}
