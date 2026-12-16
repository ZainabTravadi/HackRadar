import * as cheerio from 'cheerio';
import { and, eq } from 'drizzle-orm';

import { db } from '../../db';
import { hackathons } from '../../db/schema';
import { BaseAdapter } from './baseAdapter';

const UNIVERSITY_EVENTS = {
  qatar: {
    title: 'Precision Health AI Hackathon - Qatar',
    sourceUrl: 'https://hackathon.cornell.edu/qatar',
  },
  food: {
    title: 'Food Hackathon',
    sourceUrl: 'https://hackathon.cornell.edu/food',
  },
  ai: {
    title: 'AI Hackathon',
    sourceUrl: 'https://hackathon.cornell.edu/ai',
  },
  digitalag: {
    title: 'Digital Agriculture Hackathon',
    sourceUrl: 'https://hackathon.cornell.edu/digitalag',
  },
  animalhealth: {
    title: 'Animal Health Hackathon',
    sourceUrl: 'https://hackathon.cornell.edu/animalhealth',
  },
  health: {
    title: 'AI Health Hackathon',
    sourceUrl: 'https://hackathon.cornell.edu/health',
  },
} as const;

export class UniversityAdapter extends BaseAdapter {
  public readonly id = 'university';
  public readonly name = 'Major University Hackathons';

  constructor() {
    super({
      id: 'university',
      name: 'Major University Hackathons',
      baseUrl: 'https://hackathon.cornell.edu',
      delayMs: 1000,
      concurrency: 1,
      retryAfterMs: 1500,
      timeoutMs: 20_000,
      enableProxy: false,
      userAgent: 'HackRadarBot/1.0 (+https://hackradar-nine.vercel.app/about)',
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      maxPages: 2,
      detailPageLimit: 10,
      crawlType: 'html',
      sourceType: 'generic',
    });
  }

  protected override listingUrls(): string[] {
    return ['https://hackathon.cornell.edu/'];
  }

  protected override detailUrls(): string[] {
    return Object.values(UNIVERSITY_EVENTS).map((event) => event.sourceUrl);
  }


  override async crawlDetails(signal?: AbortSignal) {
    const startedAt = Date.now();
    let requests = 0;
    let pages = 0;
    let itemsFound = 0;
    let updatedItems = 0;
    let failed = 0;
    let totalResponseTime = 0;

    for (const url of this.detailUrls()) {
      signal?.throwIfAborted();
      try {
        const response = await this.fetchWithRetry(url, undefined, signal);
        requests += 1;
        pages += 1;
        totalResponseTime += response.responseTimeMs;
        const parsed = await Promise.all(this.parseResponse(response).map(async (item) => ({ ...item, imageUrl: await this.validateImageCandidate(item.imageUrl, response.url, signal) })));
        itemsFound += parsed.length;
        for (const item of parsed) {
          const event = Object.values(UNIVERSITY_EVENTS).find((candidate) => candidate.sourceUrl === item.sourceId);
          if (!event || item.source !== this.id || !item.imageUrl) continue;
          signal?.throwIfAborted();
          const updated = await db.update(hackathons)
            .set({ imageUrl: item.imageUrl, updatedAt: new Date() })
            .where(and(eq(hackathons.source, this.id), eq(hackathons.sourceId, event.sourceUrl)))
            .returning({ id: hackathons.id });
          if (updated.length > 0) updatedItems += 1;
        }
      } catch (error: unknown) {
        if (signal?.aborted) throw error;
        failed += 1;
        console.error(JSON.stringify({ event: 'crawler_detail_fetch_failed', source: this.id }));
      }
      await this.delay(this.config.delayMs, signal);
    }

    return {
      source: this.id, pages, itemsFound, newItems: 0, updatedItems, duplicates: 0, failed,
      durationMs: Date.now() - startedAt, requests,
      averageResponseTimeMs: requests > 0 ? Math.round(totalResponseTime / requests) : 0,
      accepted: updatedItems, rejected: failed, invalidPages: 0, parserErrors: 0,
      qualityScore: itemsFound > 0 ? Math.round((updatedItems / itemsFound) * 100) : 0,
    };
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload !== 'string') {
      return [];
    }

    const $ = cheerio.load(payload);
    const canonical = $('link[rel="canonical"]').attr('href')?.trim() || '';
    const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || '';
    const ogDescription = $('meta[property="og:description"]').attr('content')?.trim() || '';
    const ogImage = $('meta[property="og:image"]').attr('content')?.trim() || undefined;
    const detailMatch = Object.values(UNIVERSITY_EVENTS).find((event) => canonical === event.sourceUrl || ogTitle === event.title);

    if (detailMatch) {
      return [
        {
          title: detailMatch.title,
          description: ogDescription || $('body').text().replace(/\s+/g, ' ').trim().slice(0, 500),
          sourceUrl: detailMatch.sourceUrl,
          sourceId: detailMatch.sourceUrl,
          source: 'university',
          imageUrl: normalizeArtworkUrl(ogImage),
          rawData: {
            html: payload.slice(0, 3000),
            title: ogTitle || detailMatch.title,
            sourceUrl: canonical || detailMatch.sourceUrl,
          },
        },
      ];
    }

    const items: ReturnType<BaseAdapter['createRawHackathons']> = [];
    const seen = new Set<string>();

    $('img[alt]').each((_, element) => {
      const image = $(element);
      const alt = image.attr('alt')?.trim() || '';
      const match = alt.match(/^(Qatar|Food|Ai|DigAg|Digital Ag|Animal|Health|AI Health)\s+'(\d{2})$/i);
      if (!match) {
        return;
      }

      const key = normalizeKey(match[1]);
      const event = UNIVERSITY_EVENTS[key];
      if (!event || seen.has(event.sourceUrl)) {
        return;
      }

      const item = image.closest('.wixui-repeater__item');
      const description = item.find('p').first().text().trim().replace(/\s+/g, ' ');
      const dateText = item.find('h6').first().text().trim().replace(/\s+/g, ' ');
      const locationText = item.find('p').last().text().trim().replace(/\s+/g, ' ');
      const dates = parseDateRange(dateText);

      seen.add(event.sourceUrl);
      items.push({
        title: event.title,
        description: description || event.title,
        sourceUrl: event.sourceUrl,
        sourceId: event.sourceUrl,
        source: 'university',
        imageUrl: selectCardArtwork(item, image),
        startDate: dates?.startDate,
        endDate: dates?.endDate,
        locationText: locationText || undefined,
        rawData: {
          html: payload.slice(0, 3000),
          title: event.title,
          sourceUrl: event.sourceUrl,
        },
      });
    });

    return items;
  }
}


function normalizeArtworkUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const candidate = value.trim();
  if (!candidate.startsWith('//') &&
      !candidate.startsWith('/') &&
      !/^https?:\/\//i.test(candidate)) {
    return undefined;
  }
  try {
    const url = new URL(candidate, 'https://hackathon.cornell.edu');
    return (url.protocol === 'https:' || url.protocol === 'http:') && !isWixLowQualityImage(url.toString()) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function isWixLowQualityImage(value: string): boolean {
  if (!/wixstatic\.com|wixmp\.com/i.test(value)) return false;
  let path = value;
  try { path = decodeURIComponent(value); } catch { /* keep original URL */ }
  const dimensions = path.match(/(?:^|[,/_])w_(\d+)[,/_].*?h_(\d+)/i);
  if (dimensions && Number(dimensions[1]) <= 128 && Number(dimensions[2]) <= 80) return true;
  return /blur_\d+/i.test(path) && /w_\d+.*h_\d+/i.test(path);
}

function selectCardArtwork(item: cheerio.Cheerio<any>, image: cheerio.Cheerio<any>): string | undefined {
  const candidates: Array<{ url: string; score: number }> = [];
  const add = (raw: string | undefined, descriptor = '') => {
    if (!raw) return;
    const url = normalizeArtworkUrl(raw.trim());
    if (!url || isWixLowQualityImage(url)) return;
    const dimensions = url.match(/(?:^|[,/_])w_(\d+)[,/_].*?h_(\d+)/i);
    const width = dimensions ? Number(dimensions[1]) : Number(descriptor.match(/(\d+)w/)?.[1] ?? 0);
    const height = dimensions ? Number(dimensions[2]) : 1;
    candidates.push({ url, score: width * height });
  };

  item.find('img').each((index) => {
    const node = item.find('img').eq(index);
    add(node.attr('src'));
    add(node.attr('data-src'));
    for (const attribute of ['srcset', 'data-srcset']) {
      const srcset = node.attr(attribute);
      if (!srcset) continue;
      for (const entry of srcset.split(/,\s*(?=(?:https?:)?\/\/|\/)/)) {
        const [url, descriptor] = entry.trim().split(/\s+/, 2);
        add(url, descriptor);
      }
    }
  });
  add(image.attr('src'));
  add(image.attr('data-src'));
  return candidates.sort((a, b) => b.score - a.score)[0]?.url;
}

function normalizeKey(value: string): keyof typeof UNIVERSITY_EVENTS {
  const normalized = value.toLowerCase().replace(/\s+/g, '');
  if (normalized === 'qatar') {
    return 'qatar';
  }
  if (normalized === 'food') {
    return 'food';
  }
  if (normalized === 'ai') {
    return 'ai';
  }
  if (normalized === 'digitalag') {
    return 'digitalag';
  }
  if (normalized === 'digag') {
    return 'digitalag';
  }
  if (normalized === 'animal') {
    return 'animalhealth';
  }
  return 'health';
}

function parseDateRange(value: string): { startDate?: Date; endDate?: Date } {
  const compact = value.replace(/\s+/g, ' ').trim();
  const match = compact.match(/^([A-Za-z]+)\s+(\d{1,2})(?:-([A-Za-z]+)?\s*(\d{1,2}))?,\s*(\d{4})$/);
  if (!match) {
    return {};
  }

  const [, startMonth, startDay, endMonthRaw, endDayRaw, year] = match;
  const endMonth = endMonthRaw || startMonth;
  const endDay = endDayRaw || startDay;
  const startDate = new Date(`${startMonth} ${startDay}, ${year}`);
  const endDate = new Date(`${endMonth} ${endDay}, ${year}`);

  return {
    startDate: Number.isNaN(startDate.getTime()) ? undefined : startDate,
    endDate: Number.isNaN(endDate.getTime()) ? undefined : endDate,
  };
}
