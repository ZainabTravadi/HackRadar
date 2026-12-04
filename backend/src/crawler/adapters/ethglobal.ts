import * as cheerio from 'cheerio';

import { BaseAdapter } from './baseAdapter';
import type { RawResponseSnapshot } from '../core/types';

export class EthGlobalAdapter extends BaseAdapter {
  public readonly id = 'ethglobal';
  public readonly name = 'ETHGlobal';

  constructor() {
    super({
      id: 'ethglobal',
      name: 'ETHGlobal',
      baseUrl: 'https://ethglobal.com',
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
    return ['https://ethglobal.com/events'];
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload !== 'string') {
      return [];
    }

    const $ = cheerio.load(payload);
    const items: ReturnType<BaseAdapter['createRawHackathons']> = [];
    const seen = new Set<string>();

    $('a[href^="/events/"], a[href^="https://ethglobal.com/events/"]').each((_, element) => {
      const card = $(element);
      const title = card.find('h2').first().text().trim().replace(/\s+/g, ' ');
      const href = card.attr('href')?.trim();
      const sourceUrl = normalizeUrl(href);
      const location = card.find('span').filter((__, span) => $(span).text().includes(',')).first().text().trim().replace(/\s+/g, ' ');
      const eventType = card.find('span').filter((__, span) => {
        const text = $(span).text().trim();
        return text === 'IRL Hackathon' || text === 'Conference' || text === 'Meetup' || text === 'Co-Working' || text === 'Hackathon';
      }).first().text().trim();
      const startDate = parseDate(card.find('time').first().attr('datetime') ?? '');
      const description = [location, eventType, card.text().trim()].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 500);
      const imageUrl = card.find('img').first().attr('src')?.trim() || undefined;

      if (!title || !sourceUrl || seen.has(sourceUrl) || !title.toLowerCase().includes('ethglobal') && !title.toLowerCase().includes('pragma')) {
        return;
      }

      seen.add(sourceUrl);
      items.push({
        title,
        description: description || title,
        sourceUrl,
        sourceId: sourceUrl,
        source: 'ethglobal',
        imageUrl,
        startDate,
        locationText: location || undefined,
        rawData: {
          html: payload.slice(0, 3000),
          title,
          sourceUrl,
        },
      });
    });

    return items;
  }

  protected override async fetchWithRetry(url: string, _conditionalHeaders?: { etag?: string; lastModified?: string }, signal?: AbortSignal): Promise<RawResponseSnapshot> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
      try {
        const startedAt = Date.now();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

        try {
          const response = await fetch(url, {
            method: 'GET',
            headers: {
              'User-Agent': this.config.userAgent,
              ...(this.config.headers ?? {}),
            },
            signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal,
          });

          const rawHtml = await response.text();
          const headers = Object.fromEntries(response.headers.entries());

          return {
            url: response.url || url,
            method: 'GET',
            statusCode: response.status,
            responseTimeMs: Date.now() - startedAt,
            timestamp: new Date().toISOString(),
            headers,
            rawHtml,
          };
        } finally {
          clearTimeout(timeout);
        }
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        lastError = error;
        if (attempt < 3) {
          await this.delay(this.config.retryAfterMs * attempt, signal);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }
}

function normalizeUrl(href: string | undefined): string | null {
  if (!href) {
    return null;
  }

  try {
    return new URL(href, 'https://ethglobal.com').toString();
  } catch {
    return null;
  }
}

function parseDate(value: string): Date | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
