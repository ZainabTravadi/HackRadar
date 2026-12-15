import { and, eq, isNull, ne, or } from 'drizzle-orm';
import { parseLablabPayload, RECOVERED_ARTWORK, removeInvalidLablabImages } from './lablab/parser';
import { classifyPage, isEventPage } from '../core/pageClassifier';
import { chromium } from 'playwright';

import { db } from '../../db';
import { hackathons } from '../../db/schema';
import { BaseAdapter } from './baseAdapter';
import type { CrawlResult, RawResponseSnapshot } from '../core/types';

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
    if (typeof payload !== 'string') return [];
    return parseLablabPayload(payload, 'https://lablab.ai/event');
  }

  protected override parseResponse(snapshot: RawResponseSnapshot) {
    if (!snapshot.rawHtml) return [];

    const classification = classifyPage(snapshot.rawHtml, snapshot.url);

    this.qualityMetrics.pagesFetched += 1;
    this.qualityMetrics.pageClassifications[classification.classification] =
      (this.qualityMetrics.pageClassifications[classification.classification] || 0) + 1;

    const parsedUrl = new URL(snapshot.url);
    const isStarfieldListing =
      parsedUrl.hostname === 'starfieldlabs.ai' &&
      parsedUrl.pathname.replace(/\/+$/, '') === '/ai-hackathons';

    if (!isEventPage(classification) && !isStarfieldListing) {
      console.info(JSON.stringify({
        event: 'crawler_page_classified',
        source: this.id,
        classification: classification.classification,
        skipped: true,
      }));
      return [];
    }

    console.info(JSON.stringify({
      event: 'crawler_page_classified',
      source: this.id,
      classification: classification.classification,
      acceptedAsListing: isStarfieldListing,
      skipped: false,
    }));

    return parseLablabPayload(snapshot.rawHtml, snapshot.url);
  }

  override async crawlDetails(signal?: AbortSignal): Promise<CrawlResult> {
    const startedAt = Date.now();
    let updatedItems = 0;

    for (const [slug, imageUrl] of Object.entries(RECOVERED_ARTWORK)) {
      signal?.throwIfAborted();
      const sourceId = `https://lablab.ai/ai-hackathons/${slug}`;
      const updated = await db.update(hackathons)
        .set({ imageUrl, updatedAt: new Date() })
        .where(and(
          eq(hackathons.source, this.id),
          eq(hackathons.sourceId, sourceId),
          or(isNull(hackathons.imageUrl), ne(hackathons.imageUrl, imageUrl)),
        ))
        .returning({ id: hackathons.id });
      updatedItems += updated.length;
    }

    return {
      source: this.id,
      pages: 0,
      itemsFound: updatedItems,
      newItems: 0,
      updatedItems,
      duplicates: 0,
      failed: 0,
      durationMs: Date.now() - startedAt,
      requests: 0,
      averageResponseTimeMs: 0,
      accepted: updatedItems,
      rejected: 0,
      invalidPages: 0,
      parserErrors: 0,
      qualityScore: updatedItems > 0 ? 100 : 0,
    };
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
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.config.timeoutMs });
        const rawHtml = await page.content();
        const validatedHtml = await removeInvalidLablabImages(rawHtml, page.url(), fetch, signal);
        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');

        return {
          url: page.url(),
          method: 'GET',
          statusCode: 200,
          responseTimeMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
          headers: {},
          rawHtml: validatedHtml,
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
