import * as cheerio from 'cheerio';
import { chromium } from 'playwright';

import { BaseAdapter } from './baseAdapter';
import type { RawResponseSnapshot } from '../core/types';

export class LablabAdapter extends BaseAdapter {
  public readonly id = 'lablab';
  public readonly name = 'lablab.ai';

  constructor() {
    super({
      id: 'lablab',
      name: 'lablab.ai',
      baseUrl: 'https://lablab.ai',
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
    return ['https://lablab.ai/event'];
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload !== 'string') {
      return [];
    }

    const $ = cheerio.load(payload);
    const items: ReturnType<BaseAdapter['createRawHackathons']> = [];
    const seen = new Set<string>();

    $('a[href^="/ai-hackathons/"]').each((_, element) => {
      const card = $(element);
      const href = card.attr('href')?.trim();
      const sourceUrl = normalizeUrl(href);
      const title = extractTitle(card, sourceUrl);
      const description = card.find('p').first().text().trim().replace(/\s+/g, ' ');
      const imageUrl = card.find('img').first().attr('src')?.trim() || card.find('img').first().attr('srcset')?.split(' ').shift() || undefined;
      const startDate = parseDate(card.find('time').first().attr('datetime') ?? '');

      if (!sourceUrl || !title || seen.has(sourceUrl)) {
        return;
      }

      seen.add(sourceUrl);
      items.push({
        title,
        description: description || title,
        sourceUrl,
        sourceId: sourceUrl,
        source: 'lablab',
        imageUrl,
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

  protected override async fetchWithRetry(url: string, _conditionalHeaders?: { etag?: string; lastModified?: string }, signal?: AbortSignal): Promise<RawResponseSnapshot> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
      let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
      let closing: Promise<void> | undefined;
      const closeBrowser = () => {
        if (!browser) return;
        closing ??= browser.close().catch(() => {
          console.warn(JSON.stringify({ event: 'crawler_browser_close_failed', source: this.id }));
        });
        return closing;
      };
      signal?.addEventListener('abort', closeBrowser, { once: true });
      try {
        const startedAt = Date.now();
        browser = await chromium.launch({
          headless: true,
          executablePath: process.env.CHROME_BIN || (process.env.NODE_ENV === 'production' ? 'chrome' : undefined),
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
          timeout: this.config.timeoutMs,
        });
        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
        const context = await browser.newContext({
          userAgent: this.config.userAgent,
        });
        const page = await context.newPage();
        page.setDefaultTimeout(this.config.timeoutMs);
        page.setDefaultNavigationTimeout(this.config.timeoutMs);

        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
        await page.goto('https://lablab.ai/ai-hackathons', { waitUntil: 'domcontentloaded', timeout: this.config.timeoutMs });
        const rawHtml = await page.content();
        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');

        return {
          url: page.url(),
          method: 'GET',
          statusCode: 200,
          responseTimeMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
          headers: {},
          rawHtml,
        };
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        lastError = error;
      } finally {
        signal?.removeEventListener('abort', closeBrowser);
        await closeBrowser();
      }
      if (attempt < 3) {
        await this.delay(this.config.retryAfterMs * attempt, signal);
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
    return new URL(href, 'https://lablab.ai').toString();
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

function extractTitle(card: cheerio.Cheerio<any>, sourceUrl: string | null): string {
  const candidates = [
    card.attr('aria-label'),
    card.attr('title'),
    card.find('h1, h2, h3').first().text(),
    sourceUrl ? new URL(sourceUrl).pathname.split('/').filter(Boolean).pop() : '',
  ];

  for (const candidate of candidates) {
    const cleaned = (candidate ?? '').replace(/\s+/g, ' ').trim();
    if (cleaned && !looksLikeCount(cleaned)) {
      return cleaned;
    }
  }

  return sourceUrl ? new URL(sourceUrl).pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ').trim() ?? 'lablab.ai event' : 'lablab.ai event';
}

function looksLikeCount(value: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(value) || /participant|participants|people|members/i.test(value);
}
