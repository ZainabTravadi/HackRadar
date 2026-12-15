import * as cheerio from 'cheerio';

import { normalize, type RawHackathon } from '../../pipeline/normalizer';
import type { CrawlResult, RawResponseSnapshot } from '../core/types';
import { BaseAdapter } from './baseAdapter';
import { parseGenericListingHtml } from './genericEventParser';

const LUMA_BASE_URL = 'https://luma.com';
const LEGACY_LUMA_BASE_URL = 'https://lu.ma';
const LUMA_HOST_PATTERN = '(?:www\\.)?(?:lu\\.ma|luma\\.com)';
const LUMA_EVENT_URL_PATTERN = new RegExp(
  `^https?:\\/\\/${LUMA_HOST_PATTERN}\\/[a-z0-9-]+\\/?(?:[?#].*)?$`,
  'i',
);
const LUMA_NON_EVENT_PATH_PATTERN = new RegExp(
  `^https?:\\/\\/${LUMA_HOST_PATTERN}\\/(?:discover|communities|creators|pricing|app|search|explore|city|calendar|organize|create|help|about|blog|careers|press|privacy|terms|cookies|guidelines|safety|api|developers|partners|affiliates|referral|login|signup|signin|logout|settings|profile|notifications|messages|saved|history|activity)(?:\\/|[?#]|$)`,
  'i',
);
const RESERVED_EVENT_SLUGS = new Set([
  'discover', 'communities', 'creators', 'pricing', 'app', 'search', 'explore',
  'city', 'calendar', 'organize', 'create', 'help', 'about', 'blog', 'careers',
  'press', 'privacy', 'terms', 'cookies', 'guidelines', 'safety', 'api',
  'developers', 'partners', 'affiliates', 'referral', 'login', 'signup',
  'signin', 'logout', 'settings', 'profile', 'notifications', 'messages',
  'saved', 'history', 'activity',
]);

export class LumaAdapter extends BaseAdapter {
  public readonly id = 'luma';
  public readonly name = 'Luma';

  constructor() {
    super({
      id: 'luma',
      name: 'Luma',
      baseUrl: LUMA_BASE_URL,
      delayMs: 1000,
      concurrency: 1,
      retryAfterMs: 1500,
      timeoutMs: 20_000,
      enableProxy: false,
      userAgent: 'HackRadarBot/1.0 (+https://hackradar-nine.vercel.app/about)',
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      maxPages: 3,
      detailPageLimit: 25,
      crawlType: 'html',
      sourceType: 'generic',
    });
  }

  protected override listingUrls(): string[] {
    return [`${LUMA_BASE_URL}/discover`];
  }

  protected override detailUrls(): string[] {
    const seen = new Set<string>();
    return this.parsedItems.flatMap((item) => {
      const slug = getLumaEventSlug(item.sourceUrl);
      if (!slug || seen.has(slug)) return [];
      seen.add(slug);
      return [item.sourceUrl];
    }).slice(0, this.config.detailPageLimit ?? this.parsedItems.length);
  }

  protected override createRawHackathons(payload: unknown): RawHackathon[] {
    const items = parseGenericListingHtml(payload, 'luma', {
      baseUrl: LUMA_BASE_URL,
      sourceName: 'Luma',
      urlPatterns: [LUMA_EVENT_URL_PATTERN],
      rejectPatterns: [
        LUMA_NON_EVENT_PATH_PATTERN,
        /\/(?:assets|static)\//i,
      ],
      maxItems: 12,
      extractEventImage: true,
    });

    const seen = new Set<string>();
    return items.flatMap((item) => {
      const eventUrl = normalizeLumaEventUrl(item.sourceUrl);
      const slug = eventUrl && getLumaEventSlug(eventUrl);
      if (!eventUrl || !slug || seen.has(slug)) return [];
      seen.add(slug);
      item.sourceUrl = eventUrl;
      item.sourceId = `${LEGACY_LUMA_BASE_URL}/${slug}`;
      return [item];
    });
  }

  protected override parseResponse(snapshot: RawResponseSnapshot): RawHackathon[] {
    if (isLumaDiscoveryUrl(snapshot.url)) {
      return super.parseResponse(snapshot);
    }

    super.parseResponse(snapshot);
    this.enrichEventArtwork(snapshot);
    return [];
  }

  override async crawlDetails(signal?: AbortSignal): Promise<CrawlResult> {
    const imagesBeforeDetails = new Map(
      this.parsedItems.map((item) => [item.sourceId, item.imageUrl]),
    );
    const result = await super.crawlDetails(signal);

    for (const item of this.parsedItems) {
      if (item.imageUrl && item.imageUrl !== imagesBeforeDetails.get(item.sourceId)) {
        await this.persistListing(normalize(item), signal, item);
      }
    }

    return result;
  }

  private enrichEventArtwork(snapshot: RawResponseSnapshot): void {
    if (!snapshot.rawHtml) return;

    const eventSlug = getLumaEventSlug(snapshot.url);
    if (!eventSlug) return;

    const $ = cheerio.load(snapshot.rawHtml);
    const declaredUrls = [
      ...$('meta[property="og:url"], meta[property="twitter:url"], meta[name="twitter:url"]')
        .toArray()
        .map((element) => $(element).attr('content'))
        .filter((value): value is string => Boolean(value?.trim())),
      ...$('link[rel="canonical"]')
        .toArray()
        .map((element) => $(element).attr('href'))
        .filter((value): value is string => Boolean(value?.trim())),
    ];

    if (declaredUrls.some((url) => getLumaEventSlug(resolveUrl(url, snapshot.url) ?? '') !== eventSlug)) {
      return;
    }

    const item = this.parsedItems.find((candidate) =>
      getLumaEventSlug(candidate.sourceUrl) === eventSlug,
    );
    if (!item) return;

    const imageUrl = getEventArtwork($, snapshot.url);
    if (imageUrl) item.imageUrl = imageUrl;
  }
}

function isLumaDiscoveryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return isLumaHost(url.hostname) && url.pathname.replace(/\/$/, '') === '/discover';
  } catch {
    return false;
  }
}

function getLumaEventSlug(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !isLumaHost(url.hostname)) return undefined;
    const slug = url.pathname.match(/^\/([a-z0-9-]+)\/?$/i)?.[1]?.toLowerCase();
    return slug && !RESERVED_EVENT_SLUGS.has(slug) ? slug : undefined;
  } catch {
    return undefined;
  }
}

function isLumaHost(hostname: string): boolean {
  return ['lu.ma', 'www.lu.ma', 'luma.com', 'www.luma.com'].includes(hostname.toLowerCase());
}

function normalizeLumaEventUrl(value: string): string | undefined {
  const slug = getLumaEventSlug(value);
  if (!slug) return undefined;

  try {
    const url = new URL(value);
    url.pathname = `/${slug}`;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

function resolveUrl(value: string, baseUrl: string): string | undefined {
  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return undefined;
  }
}

function getEventArtwork($: cheerio.CheerioAPI, pageUrl: string): string | undefined {
  const candidates = $(
    'meta[property="og:image"], meta[property="og:image:url"], meta[name="twitter:image"], meta[name="twitter:image:src"]',
  )
    .toArray()
    .map((element) => $(element).attr('content'))
    .filter((value): value is string => Boolean(value?.trim()));

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, pageUrl);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
    } catch {
      continue;
    }
  }

  return undefined;
}
