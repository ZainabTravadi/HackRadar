import * as cheerio from 'cheerio';

import type { RawHackathon } from '../../../pipeline/normalizer';

type JsonRecord = Record<string, unknown>;

const RESERVED_SUBDOMAINS = new Set([
  'www', 'assets', 'api', 'status', 'help', 'guide', 'blog', 'organize',
  'apply', 'applied', 'login', 'logout', 'signin', 'signup', 'dashboard',
  'admin', 'app', 'community', 'careers', 'docs', 'documentation',
]);
const RESERVED_EVENT_SLUGS = new Set([
  'apply', 'applied', 'organize', 'login', 'logout', 'signin', 'signup',
  'dashboard', 'admin', 'about', 'blog', 'help', 'careers', 'docs',
  'documentation', 'community', 'status', 'api',
]);

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function getString(record: JsonRecord, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function getDate(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function normalizeDevfolioEventUrl(href: string | undefined): string | null {
  if (!href) return null;

  const trimmed = href.trim();
  if (!trimmed || /^(javascript|mailto|data):/i.test(trimmed)) return null;

  try {
    const url = new URL(trimmed, 'https://devfolio.co');

    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (url.username || url.password || url.port) return null;

    const host = url.hostname.toLowerCase();

    if (host === 'devfolio.co' || host === 'www.devfolio.co') {
      const match = url.pathname.match(/^\/hackathons\/([a-z0-9-]+)\/?$/i);
      if (!match || RESERVED_EVENT_SLUGS.has(match[1].toLowerCase())) return null;

      return `${url.protocol}//devfolio.co/hackathons/${match[1]}`;
    }

    if (!host.endsWith('.devfolio.co')) return null;

    const subdomain = host.slice(0, -'.devfolio.co'.length);
    if (!subdomain || subdomain.includes('.') || RESERVED_SUBDOMAINS.has(subdomain)) {
      return null;
    }

    if (!/^\/overview\/?$/i.test(url.pathname)) return null;

    return `${url.protocol}//${host}/overview`;
  } catch {
    return null;
  }
}

function extractNextData(html: string): JsonRecord | null {
  const $ = cheerio.load(html);
  const text = $('#__NEXT_DATA__').text();

  if (!text) return null;

  try {
    return asRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

function extractEventRecords(data: JsonRecord): JsonRecord[] {
  const props = asRecord(data.props);
  const pageProps = asRecord(props?.pageProps);

  if (!pageProps) return [];

  const directEvent = asRecord(pageProps.hackathon);
  if (directEvent && getString(directEvent, 'uuid', 'slug', 'name')) {
    return [directEvent];
  }

  const dehydrated = asRecord(pageProps.dehydratedState);
  const queries = Array.isArray(dehydrated?.queries) ? dehydrated.queries : [];
  const events: JsonRecord[] = [];

  for (const queryValue of queries) {
    const query = asRecord(queryValue);
    const state = asRecord(query?.state);
    const queryData = asRecord(state?.data);

    if (!queryData) continue;

    for (const category of [
      'open_hackathons',
      'past_hackathons',
      'upcoming_hackathons',
      'featured_hackathons',
    ]) {
      const records = queryData[category];

      if (!Array.isArray(records)) continue;

      for (const value of records) {
        const event = asRecord(value);

        if (
          event &&
          getString(event, 'type') === 'HACKATHON' &&
          getString(event, 'uuid') &&
          getString(event, 'slug') &&
          getString(event, 'name')
        ) {
          events.push(event);
        }
      }
    }
  }

  return events;
}

function toRawHackathon(
  event: JsonRecord,
  isDetailPage: boolean,
  pageUrl: string,
): RawHackathon | null {
  const slug = getString(event, 'slug');
  const title = getString(event, 'name');
  const uuid = getString(event, 'uuid');

  if (!slug || !title) return null;
  if (getString(event, 'type') && getString(event, 'type') !== 'HACKATHON') return null;
  if (!/^[a-z0-9-]+$/i.test(slug)) return null;

  const canonicalUrl = `https://devfolio.co/hackathons/${slug}`;
  const settings = asRecord(event.settings);
  const rawCover = getString(event, 'cover_img')
    ?? getString(settings ?? {}, 'featured_cover_img_v2', 'featured_cover_img');
  const cover = rawCover ? resolveCoverUrl(rawCover, pageUrl) : undefined;

  const description =
    getString(event, 'desc', 'description', 'tagline') ??
    `${title} is a hackathon listed on Devfolio.`;

  const city = getString(event, 'city');
  const country = getString(event, 'country');
  const location = getString(event, 'location')
    ?? [city, country].filter(Boolean).join(', ');

  const themes = Array.isArray(event.themes)
    ? event.themes
        .map((value) => asRecord(value))
        .map((value) => getString(value ?? {}, 'theme'))
        .filter((value): value is string => Boolean(value))
    : [];

  const isOnline = event.is_online === true;

  const raw: RawHackathon = {
    title,
    description,
    sourceUrl: canonicalUrl,
    sourceId: canonicalUrl,
    source: 'devfolio',
    ...(cover ? { imageUrl: cover } : {}),
    organizerName: getString(event, 'organizer_name'),
    registrationDeadline: getDate(settings?.reg_ends_at),
    startDate: getDate(event.starts_at),
    endDate: getDate(event.ends_at),
    locationText: location || undefined,
    country: country || undefined,
    participantCount: typeof event.participants_count === 'number'
      ? event.participants_count
      : undefined,
    mode: isOnline ? 'online' : location ? 'in_person' : 'unknown',
    themeText: themes.join(', ') || undefined,
    applicationUrl: getString(settings ?? {}, 'external_apply_url') ?? canonicalUrl,
    rawData: {
      devfolioUuid: uuid ?? null,
      devfolioSlug: slug,
      ...(isDetailPage ? { detailPage: true } : {}),
    },
  };

  // A detail page with no cover explicitly records null.
  if (isDetailPage && !cover) {
    raw.imageUrl = null;
  }

  return raw;
}

function resolveCoverUrl(value: string, pageUrl: string): string | undefined {
  try {
    const url = new URL(value, pageUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function parseAnchorFallback(html: string): RawHackathon[] {
  const $ = cheerio.load(html);
  const items: RawHackathon[] = [];
  const seen = new Set<string>();

  $('a[href]').each((_, element) => {
    const normalizedUrl = normalizeDevfolioEventUrl($(element).attr('href'));
    if (!normalizedUrl || seen.has(normalizedUrl)) return;

    // Only apex listing links are accepted as fallback event records.
    if (!new URL(normalizedUrl).hostname.endsWith('devfolio.co')) return;
    if (!normalizedUrl.includes('/hackathons/')) return;

    const title = (
      $(element).text().trim() ||
      $(element).attr('aria-label') ||
      ''
    ).trim();

    if (!title || title.length > 120) return;

    seen.add(normalizedUrl);

    items.push({
      title,
      description: `${title} is listed on Devfolio.`,
      sourceUrl: normalizedUrl,
      sourceId: normalizedUrl,
      source: 'devfolio',
      rawData: { href: normalizedUrl },
    });
  });

  return items;
}

export function parseDevfolioPayload(
  html: string,
  pageUrl = 'https://devfolio.co/hackathons',
): RawHackathon[] {
  if (typeof html !== 'string' || !html.trim()) return [];

  const nextData = extractNextData(html);

  if (nextData) {
    const records = extractEventRecords(nextData);
    const pageProps = asRecord(asRecord(nextData.props)?.pageProps);
    const isDetailPage = Boolean(asRecord(pageProps?.hackathon));

    const items = records
      .map((record) => toRawHackathon(record, isDetailPage, pageUrl))
      .filter((item): item is RawHackathon => Boolean(item));

    if (items.length > 0 || isDetailPage) {
      const seen = new Set<string>();
      return items.filter((item) => {
        if (seen.has(item.sourceId)) return false;
        seen.add(item.sourceId);
        return true;
      });
    }
  }

  return parseAnchorFallback(html);
}
