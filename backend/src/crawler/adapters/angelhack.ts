import * as cheerio from 'cheerio';

import { BaseAdapter } from './baseAdapter';

export class AngelHackAdapter extends BaseAdapter {
  public readonly id = 'angelhack';
  public readonly name = 'AngelHack';

  constructor() {
    super({
      id: 'angelhack',
      name: 'AngelHack',
      baseUrl: 'https://angelhack.com',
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
    return ['https://angelhack.com/events'];
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload !== 'string') {
      return [];
    }

    const $ = cheerio.load(payload);
    const items: ReturnType<BaseAdapter['createRawHackathons']> = [];
    const seen = new Set<string>();

    $('a[href^="https://angelhack.com/event/"], a[href^="/event/"]').each((_, element) => {
      const card = $(element);
      const title = card.find('h2').first().text().trim().replace(/\s+/g, ' ');
      const sourceUrl = normalizeUrl(card.attr('href'));
      const cardText = card.text().replace(/\s+/g, ' ').trim();
      const image = card.find('img').first();

      const imageUrl = selectEventImage(
        image.attr('src'),
        image.attr('data-lazy-src'),
        image.attr('data-lazy-srcset'),
      );

      const dates = cardText.match(/\b\d{2}\s+[A-Z][a-z]{2}\s+\d{4}\b/g) ?? [];
      const startDate = parseDate(dates[0]);
      const registrationDeadline = parseDate(dates[1]);

      if (!title || !sourceUrl || seen.has(sourceUrl) || !cardText.toLowerCase().includes('hackathon')) {
        return;
      }

      seen.add(sourceUrl);
      items.push({
        title,
        description: cardText.slice(0, 500),
        sourceUrl,
        sourceId: sourceUrl,
        source: 'angelhack',
        imageUrl,
        registrationDeadline,
        startDate,
        rawData: {
          html: payload.slice(0, 3000),
          title,
          sourceUrl,
        },
      });
    });

    return items;
  }
}

function isPlaceholderImage(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return (
    normalized.startsWith('data:image/svg+xml') ||
    /(?:placeholder|spacer|blank|empty)(?:[-_.\/]|$)/.test(normalized)
  );
}

function normalizeImageUrl(value: string | undefined): string | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  try {
    const url = new URL(value.trim(), 'https://angelhack.com');

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

function getSrcsetCandidate(srcset: string | undefined): string | undefined {
  if (!srcset?.trim()) {
    return undefined;
  }

  const candidates = srcset.split(',').map((entry) => {
    const parts = entry.trim().split(/\s+/);
    const url = parts[0];
    const descriptor = parts[1] ?? '1x';

    const match = descriptor.match(/^(\d+(?:\.\d+)?)(w|x)$/i);
    const score = match
      ? Number(match[1]) * (match[2].toLowerCase() === 'w' ? 1 : 1000)
      : 0;

    return { url, score };
  });

  candidates.sort((a, b) => b.score - a.score);

  for (const candidate of candidates) {
    const normalized = normalizeImageUrl(candidate.url);

    if (normalized && !isPlaceholderImage(candidate.url)) {
      return normalized;
    }
  }

  return undefined;
}

function selectEventImage(
  src: string | undefined,
  lazySrc: string | undefined,
  lazySrcset: string | undefined,
): string | null | undefined {
  const direct = normalizeImageUrl(src);

  if (direct && !isPlaceholderImage(src ?? '')) {
    return direct;
  }

  const lazy = normalizeImageUrl(lazySrc);

  if (lazy && !isPlaceholderImage(lazySrc ?? '')) {
    return lazy;
  }

  const srcset = getSrcsetCandidate(lazySrcset);

  if (srcset) {
    return srcset;
  }

  return src !== undefined || lazySrc !== undefined || lazySrcset !== undefined
    ? null
    : undefined;
}

function normalizeUrl(href: string | undefined): string | null {
  if (!href) {
    return null;
  }

  try {
    return new URL(href, 'https://angelhack.com').toString();
  } catch {
    return null;
  }
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
