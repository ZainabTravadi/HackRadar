import { resolveImageUrl } from '../core/imageUrl';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';

import { db } from '../../db';
import { hackathons } from '../../db/schema';
import { normalize, type RawHackathon } from '../../pipeline/normalizer';
import { Deduplicator } from '../core/deduplicator';
import { Fetcher, FetchRetryError } from '../core/fetcher';
import { Parser, type AdapterUrlPatterns } from '../core/parser';
import { Validator, type EvidenceScore } from '../core/validator';
import { classifyPage, isEventPage, type ClassificationResult } from '../core/pageClassifier';
import { storeRawCrawl } from '../core/rawCrawlStore';
import { crawlStateService } from '../core/crawlState';
import type { AdapterConfig, CrawlResult, RawResponseSnapshot, SourceAdapter } from '../core/types';
import type { NewHackathon } from '../../db/schema';

export interface QualityMetrics {
  pagesFetched: number;
  linksDiscovered: number;
  candidateEvents: number;
  rejectedNavigationLinks: number;
  rejectedAssets: number;
  rejectedDuplicates: number;
  rejectedInvalidPages: number;
  rejectedMalformedDates: number;
  rejectedInsufficientEvidence: number;
  rejectedBlockedTitles: number;
  rejectedBlockedUrls: number;
  rejectedBlockedExtensions: number;
  rejectedCanonicalUrl: number;
  rejectedExpiredEvent: number;
  rejectedHtmlArtifacts: number;
  acceptedEvents: number;
  // Page classification tracking
  pageClassifications: Record<string, number>;
}

export abstract class BaseAdapter implements SourceAdapter {
  public abstract id: string;
  public abstract name: string;

  protected readonly fetcher = new Fetcher();
  protected readonly parser = new Parser();
  protected readonly validator = new Validator();
  protected readonly deduplicator = new Deduplicator();

  protected readonly config: AdapterConfig;
  protected parsedItems: RawHackathon[] = [];
  protected normalizedItems: NewHackathon[] = [];
  protected rawResponses: RawResponseSnapshot[] = [];
  protected qualityMetrics: QualityMetrics = this.initQualityMetrics();

  protected constructor(config: AdapterConfig) {
    this.config = config;
  }

  private initQualityMetrics(): QualityMetrics {
    return {
      pagesFetched: 0,
      linksDiscovered: 0,
      candidateEvents: 0,
      rejectedNavigationLinks: 0,
      rejectedAssets: 0,
      rejectedDuplicates: 0,
      rejectedInvalidPages: 0,
      rejectedMalformedDates: 0,
      rejectedInsufficientEvidence: 0,
      rejectedBlockedTitles: 0,
      rejectedBlockedUrls: 0,
      rejectedBlockedExtensions: 0,
      rejectedCanonicalUrl: 0,
      rejectedExpiredEvent: 0,
      rejectedHtmlArtifacts: 0,
      acceptedEvents: 0,
      pageClassifications: {},
    };
  }

  protected resetCrawlState(): void {
    this.rawResponses = [];
    this.parsedItems = [];
    this.normalizedItems = [];
    this.qualityMetrics = this.initQualityMetrics();
  }

  async crawlListings(signal?: AbortSignal): Promise<CrawlResult> {
    signal?.throwIfAborted();
    this.resetCrawlState();
    const startedAt = Date.now();
    let requests = 0;
    let pages = 0;
    let itemsFound = 0;
    let newItems = 0;
    let updatedItems = 0;
    let duplicates = 0;
    let failed = 0;
    let invalidPages = 0;
    let parserErrors = 0;
    let totalResponseTime = 0;
    let exhaustedFetchError: FetchRetryError | undefined;
    const seen = new Set<string>();

    for (const url of this.listingUrls()) {
      try {
        const response = await this.fetchWithRetry(url, undefined, signal);
        requests += 1;
        pages += 1;
        totalResponseTime += response.responseTimeMs;
        this.rawResponses.push(response);
        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
        await storeRawCrawl({
          source: this.id,
          url: response.url,
          html: response.rawHtml ?? null,
          json: response.rawJson ?? null,
          headers: response.headers,
          statusCode: response.statusCode,
          responseTimeMs: response.responseTimeMs,
          timestamp: response.timestamp,
        }, signal);
        signal?.throwIfAborted();

        const parsed = await Promise.all(this.parseResponse(response).map(async (item) => ({
          ...item,
          imageUrl: await this.validateImageCandidate(item.imageUrl, response.url, signal),
        })));
        this.parsedItems.push(...parsed);
        itemsFound += parsed.length;
        this.qualityMetrics.linksDiscovered += parsed.length;

        for (const item of parsed) {
          this.qualityMetrics.candidateEvents += 1;

          const validationIssues = this.validator.validate(item);
          if (validationIssues.length > 0) {
            failed += 1;
            for (const issue of validationIssues) {
              this.categorizeRejection(issue.reason);
            }
            invalidPages += validationIssues.filter((issue) =>
              issue.reason.includes('page') ||
              issue.reason.includes('asset') ||
              issue.reason.includes('evidence')
            ).length;
            continue;
          }

          const normalized = normalize(item);
          const identity = JSON.stringify([normalized.source, normalized.sourceId]);
          if (seen.has(identity)) {
            duplicates += 1;
            this.qualityMetrics.rejectedDuplicates += 1;
            continue;
          }
          if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
          const outcome = await this.persistListing(normalized, signal, item);
          seen.add(identity);
          if (outcome === 'new') newItems += 1;
          else updatedItems += 1;
          this.qualityMetrics.acceptedEvents += 1;
        }
      } catch (error: unknown) {
        if (signal?.aborted) throw error;
        if (error instanceof FetchRetryError) exhaustedFetchError = error;
        failed += 1;
        parserErrors += 1;
        console.error(JSON.stringify({ event: 'crawler_listing_fetch_failed', source: this.id }));
      }

      await this.delay(this.config.delayMs, signal);
    }

    if (pages === 0 && exhaustedFetchError) throw exhaustedFetchError;
    this.qualityMetrics.pagesFetched = pages;

    const accepted = newItems + updatedItems + duplicates;
    const rejected = failed + invalidPages;
    const qualityScore = itemsFound > 0 ? Math.round((accepted / Math.max(1, itemsFound)) * 100) : 0;

    const acceptanceRate = this.qualityMetrics.candidateEvents > 0
      ? Math.round((this.qualityMetrics.acceptedEvents / this.qualityMetrics.candidateEvents) * 100)
      : 0;
    const rejectionRate = this.qualityMetrics.candidateEvents > 0
      ? Math.round(((this.qualityMetrics.candidateEvents - this.qualityMetrics.acceptedEvents) / this.qualityMetrics.candidateEvents) * 100)
      : 0;

    console.info(
      `[${this.name}] quality accepted=${accepted} rejected=${rejected} duplicates=${duplicates} invalidPages=${invalidPages} parserErrors=${parserErrors} score=${qualityScore}% ` +
      `acceptanceRate=${acceptanceRate}% rejectionRate=${rejectionRate}% ` +
      `pagesFetched=${this.qualityMetrics.pagesFetched} linksDiscovered=${this.qualityMetrics.linksDiscovered} candidates=${this.qualityMetrics.candidateEvents} ` +
      `rejected: nav=${this.qualityMetrics.rejectedNavigationLinks} assets=${this.qualityMetrics.rejectedAssets} dup=${this.qualityMetrics.rejectedDuplicates} ` +
      `invalid=${this.qualityMetrics.rejectedInvalidPages} dates=${this.qualityMetrics.rejectedMalformedDates} evidence=${this.qualityMetrics.rejectedInsufficientEvidence} ` +
      `blockedTitle=${this.qualityMetrics.rejectedBlockedTitles} blockedUrl=${this.qualityMetrics.rejectedBlockedUrls} blockedExt=${this.qualityMetrics.rejectedBlockedExtensions} ` +
      `canonical=${this.qualityMetrics.rejectedCanonicalUrl} expired=${this.qualityMetrics.rejectedExpiredEvent} htmlArtifacts=${this.qualityMetrics.rejectedHtmlArtifacts} ` +
      `pageClassifications=${JSON.stringify(this.qualityMetrics.pageClassifications)}`
    );

    return {
      source: this.id,
      pages,
      itemsFound,
      newItems,
      updatedItems,
      duplicates,
      failed,
      durationMs: Date.now() - startedAt,
      requests,
      averageResponseTimeMs: requests > 0 ? Math.round(totalResponseTime / requests) : 0,
      accepted,
      rejected,
      invalidPages,
      parserErrors,
      qualityScore,
    };
  }

  // Insert against the database identity first so concurrent crawls cannot both
  // count the same listing as new. Preserve unrelated fields on existing listings.
  protected async persistListing(item: NewHackathon, signal?: AbortSignal, sourceItem?: RawHackathon): Promise<'new' | 'updated'> {
    const insert = (value: NewHackathon) => {
      signal?.throwIfAborted();
      return db.insert(hackathons).values(value).onConflictDoNothing({
        target: [hackathons.source, hackathons.sourceId],
      }).returning({ id: hackathons.id });
    };
    let inserted: { id: string }[];
    try {
      inserted = await insert(item.imageUrl === undefined ? { ...item, imageUrl: null } : item);
    } catch (error: unknown) {
      // Slugs use only the last six ID characters, so different identities may
      // collide even though the source identity is unique. Preserve normal URLs
      // and disambiguate only a conflicting slug.
      const cause = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
      const violation = cause.cause ?? cause;
      if (violation.code !== '23505' || violation.constraint !== 'hackathons_slug_unique') throw error;
      const suffix = createHash('sha256').update(JSON.stringify([item.source, item.sourceId])).digest('hex').slice(0, 16);
      inserted = await insert({ ...(item.imageUrl === undefined ? { ...item, imageUrl: null } : item), slug: `${item.slug}-${suffix}` });
    }
    if (inserted.length) return 'new';

    // Refresh only fields owned by the upstream source. An explicit null clears
    // nullable source data, while undefined means the partial scrape omitted it.
    // Keep identity, locally curated, deduplication, and crawl metadata untouched.
    const sourceOwnedFields = [
      'sourceUrl',
      'title',
      'description',
      'imageUrl',
      'organizerName',
      'registrationDeadline',
      'submissionDeadline',
      'startDate',
      'endDate',
      'mode',
      'status',
      'themes',
      'location',
      'prizePool',
      'prizeType',
      'prizeDescription',
      'participantCount',
    ] as const satisfies readonly (keyof NewHackathon)[];
    const sourceFieldByColumn: Partial<Record<keyof NewHackathon, keyof RawHackathon>> = {
      imageUrl: 'imageUrl',
      organizerName: 'organizerName',
      registrationDeadline: 'registrationDeadline',
      submissionDeadline: 'submissionDeadline',
      startDate: 'startDate',
      endDate: 'endDate',
      location: 'locationText',
      prizePool: 'prizeText',
      prizeType: 'prizeText',
      prizeDescription: 'prizeText',
      participantCount: 'participantCount',
    };
    const refresh: Partial<NewHackathon> = {};
    for (const field of sourceOwnedFields) {
      const sourceField = sourceFieldByColumn[field];
      if (sourceItem && sourceField && sourceItem[sourceField] === undefined) {
        if (item.source === 'unstop' && field === 'registrationDeadline') {
          refresh.registrationDeadline = null;
        }
        continue;
      }
      if (item[field] !== undefined) {
        Object.assign(refresh, { [field]: item[field] });
      } else if (item.source === 'unstop' && field === 'registrationDeadline') {
        refresh.registrationDeadline = null;
      }
    }

    // Refresh eligibility only when a source supplies a supported explicit value.
    if (sourceItem?.eligibility && sourceItem.eligibility !== 'unknown' && item.eligibility !== 'unknown') {
      refresh.eligibility = item.eligibility;
    }

    signal?.throwIfAborted();
    await db.update(hackathons)
      .set({ ...refresh, updatedAt: new Date(), rawData: item.rawData ?? null })
      .where(and(eq(hackathons.source, item.source), eq(hackathons.sourceId, item.sourceId)));
    return 'updated';
  }

  private categorizeRejection(reason: string): void {
    const r = reason.toLowerCase();
    if (r.includes('navigation') || r.includes('category') || r.includes('listing')) {
      this.qualityMetrics.rejectedNavigationLinks += 1;
    } else if (r.includes('asset') || r.includes('api') || r.includes('static') || r.includes('image')) {
      this.qualityMetrics.rejectedAssets += 1;
    } else if (r.includes('invalid') || r.includes('page') || r.includes('evidence')) {
      this.qualityMetrics.rejectedInvalidPages += 1;
    } else if (r.includes('date') || r.includes('malformed')) {
      this.qualityMetrics.rejectedMalformedDates += 1;
    } else if (r.includes('insufficient') || r.includes('evidence')) {
      this.qualityMetrics.rejectedInsufficientEvidence += 1;
    } else if (r.includes('blocked') && r.includes('title')) {
      this.qualityMetrics.rejectedBlockedTitles += 1;
    } else if (r.includes('blocked') && r.includes('url')) {
      this.qualityMetrics.rejectedBlockedUrls += 1;
    } else if (r.includes('blocked') && r.includes('extension')) {
      this.qualityMetrics.rejectedBlockedExtensions += 1;
    } else if (r.includes('canonical') || r.includes('non-canonical')) {
      this.qualityMetrics.rejectedCanonicalUrl += 1;
    } else if (r.includes('expired') || r.includes('ended')) {
      this.qualityMetrics.rejectedExpiredEvent += 1;
    } else if (r.includes('html') || r.includes('artifact') || r.includes('<span') || r.includes('<div') || r.includes('&nbsp;') || r.includes('&') || r.includes('<') || r.includes('>')) {
      this.qualityMetrics.rejectedHtmlArtifacts += 1;
    }
  }

  async crawlListingsIncremental(signal?: AbortSignal): Promise<CrawlResult> {
    signal?.throwIfAborted();
    this.resetCrawlState();
    const state = await crawlStateService.getState(this.id);
    if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
    const conditionalHeaders = state ? { etag: state.etag, lastModified: state.lastModified?.toISOString() } : undefined;

    const startedAt = Date.now();
    let requests = 0;
    let pages = 0;
    let itemsFound = 0;
    let newItems = 0;
    let updatedItems = 0;
    let duplicates = 0;
    let failed = 0;
    let invalidPages = 0;
    let parserErrors = 0;
    let totalResponseTime = 0;
    let skippedUnchanged = 0;
    let exhaustedFetchError: FetchRetryError | undefined;
    const seen = new Set<string>();

    for (const url of this.listingUrls()) {
      try {
        const response = await this.fetchWithRetry(url, conditionalHeaders, signal);
        requests += 1;
        pages += 1;
        totalResponseTime += response.responseTimeMs;
        this.rawResponses.push(response);
        if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
        await storeRawCrawl({
          source: this.id,
          url: response.url,
          html: response.rawHtml ?? null,
          json: response.rawJson ?? null,
          headers: response.headers,
          statusCode: response.statusCode,
          responseTimeMs: response.responseTimeMs,
          timestamp: response.timestamp,
        }, signal);
        signal?.throwIfAborted();

        if (response.statusCode === 304) {
          skippedUnchanged += 1;
          continue;
        }

        const parsed = await Promise.all(this.parseResponse(response).map(async (item) => ({
          ...item,
          imageUrl: await this.validateImageCandidate(item.imageUrl, response.url, signal),
        })));
        this.parsedItems.push(...parsed);
        itemsFound += parsed.length;
        this.qualityMetrics.linksDiscovered += parsed.length;

        for (const item of parsed) {
          this.qualityMetrics.candidateEvents += 1;

          const validationIssues = this.validator.validate(item);
          if (validationIssues.length > 0) {
            failed += 1;
            for (const issue of validationIssues) {
              this.categorizeRejection(issue.reason);
            }
            invalidPages += validationIssues.filter((issue) =>
              issue.reason.includes('page') || issue.reason.includes('asset') || issue.reason.includes('evidence')
            ).length;
            continue;
          }

          const normalized = normalize(item);
          const identity = JSON.stringify([normalized.source, normalized.sourceId]);
          if (seen.has(identity)) {
            duplicates += 1;
            this.qualityMetrics.rejectedDuplicates += 1;
            continue;
          }
          if (signal?.aborted) throw signal.reason ?? new Error('Crawl cancelled');
          const outcome = await this.persistListing(normalized, signal, item);
          seen.add(identity);
          if (outcome === 'new') newItems += 1;
          else updatedItems += 1;
          this.qualityMetrics.acceptedEvents += 1;
        }
      } catch (error: unknown) {
        if (signal?.aborted) throw error;
        if (error instanceof FetchRetryError) exhaustedFetchError = error;
        failed += 1;
        parserErrors += 1;
        console.error(JSON.stringify({ event: 'crawler_listing_fetch_failed', source: this.id }));
      }

      await this.delay(this.config.delayMs, signal);
    }

    if (pages === 0 && exhaustedFetchError) throw exhaustedFetchError;
    this.qualityMetrics.pagesFetched = pages;

    const accepted = newItems + updatedItems + duplicates;
    const rejected = failed + invalidPages;
    const qualityScore = itemsFound > 0 ? Math.round((accepted / Math.max(1, itemsFound)) * 100) : 0;

    const acceptanceRate = this.qualityMetrics.candidateEvents > 0
      ? Math.round((this.qualityMetrics.acceptedEvents / this.qualityMetrics.candidateEvents) * 100)
      : 0;
    const rejectionRate = this.qualityMetrics.candidateEvents > 0
      ? Math.round(((this.qualityMetrics.candidateEvents - this.qualityMetrics.acceptedEvents) / this.qualityMetrics.candidateEvents) * 100)
      : 0;

    console.info(
      `[${this.name}] incremental quality accepted=${accepted} rejected=${rejected} duplicates=${duplicates} invalidPages=${invalidPages} parserErrors=${parserErrors} skippedUnchanged=${skippedUnchanged} score=${qualityScore}% ` +
      `acceptanceRate=${acceptanceRate}% rejectionRate=${rejectionRate}% ` +
      `pagesFetched=${this.qualityMetrics.pagesFetched} linksDiscovered=${this.qualityMetrics.linksDiscovered} candidates=${this.qualityMetrics.candidateEvents} ` +
      `rejected: nav=${this.qualityMetrics.rejectedNavigationLinks} assets=${this.qualityMetrics.rejectedAssets} dup=${this.qualityMetrics.rejectedDuplicates} ` +
      `invalid=${this.qualityMetrics.rejectedInvalidPages} dates=${this.qualityMetrics.rejectedMalformedDates} evidence=${this.qualityMetrics.rejectedInsufficientEvidence} ` +
      `blockedTitle=${this.qualityMetrics.rejectedBlockedTitles} blockedUrl=${this.qualityMetrics.rejectedBlockedUrls} blockedExt=${this.qualityMetrics.rejectedBlockedExtensions} ` +
      `canonical=${this.qualityMetrics.rejectedCanonicalUrl} expired=${this.qualityMetrics.rejectedExpiredEvent} htmlArtifacts=${this.qualityMetrics.rejectedHtmlArtifacts} ` +
      `pageClassifications=${JSON.stringify(this.qualityMetrics.pageClassifications)}`
    );

    return {
      source: this.id,
      pages,
      itemsFound,
      newItems,
      updatedItems,
      duplicates,
      failed,
      durationMs: Date.now() - startedAt,
      requests,
      averageResponseTimeMs: requests > 0 ? Math.round(totalResponseTime / requests) : 0,
      accepted,
      rejected,
      invalidPages,
      parserErrors,
      qualityScore,
    };
  }

  async crawlDetails(signal?: AbortSignal): Promise<CrawlResult> {
    const startedAt = Date.now();
    let requests = 0;
    let pages = 0;
    let itemsFound = 0;
    const newItems = 0;
    let updatedItems = 0;
    const duplicates = 0;
    let failed = 0;
    let totalResponseTime = 0;

    for (const url of this.detailUrls()) {
      try {
        const response = await this.fetchWithRetry(url, undefined, signal);
        requests += 1;
        pages += 1;
        totalResponseTime += response.responseTimeMs;
        this.rawResponses.push(response);
        const parsed = await Promise.all(this.parseResponse(response).map(async (item) => ({
          ...item,
          imageUrl: await this.validateImageCandidate(item.imageUrl, response.url, signal),
        })));
        itemsFound += parsed.length;
        this.parsedItems.push(...parsed);

        for (const item of parsed) {
          if (item.source !== this.id || !item.sourceId || !item.imageUrl) continue;

          signal?.throwIfAborted();

          const updated = await db.update(hackathons)
            .set({ imageUrl: item.imageUrl, updatedAt: new Date() })
            .where(and(
              eq(hackathons.source, this.id),
              eq(hackathons.sourceId, item.sourceId),
            ))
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

    const accepted = newItems + updatedItems + duplicates;
    const rejected = failed;
    const qualityScore = itemsFound > 0 ? Math.round((accepted / Math.max(1, itemsFound)) * 100) : 0;

    return {
      source: this.id,
      pages,
      itemsFound,
      newItems,
      updatedItems,
      duplicates,
      failed,
      durationMs: Date.now() - startedAt,
      requests,
      averageResponseTimeMs: requests > 0 ? Math.round(totalResponseTime / requests) : 0,
      accepted,
      rejected,
      invalidPages: 0,
      parserErrors: 0,
      qualityScore,
    };
  }

  async parse(): Promise<unknown[]> {
    return this.parsedItems;
  }

  async normalize(signal?: AbortSignal): Promise<NewHackathon[]> {
    const candidates: NewHackathon[] = [];
    for (const item of this.parsedItems) {
      signal?.throwIfAborted();
      const validationIssues = this.validator.validate(item);
      if (validationIssues.length > 0) {
        continue;
      }

      candidates.push(normalize(item));
    }

    const duplicates = await this.deduplicator.findDuplicates(candidates);
    this.normalizedItems = candidates.filter((_candidate, index) => !duplicates[index]);
    return this.normalizedItems;
  }

  async validate(): Promise<unknown[]> {
    return this.parsedItems.flatMap((item) => this.validator.validate(item));
  }

  protected listingUrls(): string[] {
    return [];
  }

  protected detailUrls(): string[] {
    return [];
  }

  protected buildPaginatedUrls(url: string, pageParam = 'page'): string[] {
    const maxPages = Math.max(1, this.config.maxPages ?? 1);
    const urls: string[] = [];

    for (let page = 1; page <= maxPages; page += 1) {
      try {
        const parsed = new URL(url);
        parsed.searchParams.set(pageParam, String(page));
        urls.push(parsed.toString());
      } catch {
        urls.push(`${url}${url.includes('?') ? '&' : '?'}${pageParam}=${page}`);
      }
    }

    return urls;
  }

  protected parseResponse(snapshot: RawResponseSnapshot): RawHackathon[] {
    // Classify the page first - only parse EVENT pages
    if (snapshot.rawHtml) {
      const classification = classifyPage(snapshot.rawHtml, snapshot.url);

      this.qualityMetrics.pagesFetched += 1;
      this.qualityMetrics.pageClassifications[classification.classification] =
        (this.qualityMetrics.pageClassifications[classification.classification] || 0) + 1;

      // Track page classification metrics
      const isLumaDiscoveryListing = this.id === 'luma' && (() => {
        try {
          const url = new URL(snapshot.url);
          return ['luma.com', 'www.luma.com', 'lu.ma', 'www.lu.ma'].includes(url.hostname) &&
            url.pathname.replace(/\/$/, '') === '/discover';
        } catch {
          return false;
        }
      })();

      if (!isEventPage(classification) && !isLumaDiscoveryListing) {
        console.info(JSON.stringify({ event: 'crawler_page_classified', source: this.id, classification: classification.classification, skipped: true }));
        this.categorizePageClassification(classification.classification);
        return [];
      }

      console.info(JSON.stringify({ event: 'crawler_page_classified', source: this.id, classification: 'EVENT', skipped: false }));
    }

    if (snapshot.rawJson) {
      try {
        const payload = JSON.parse(snapshot.rawJson);
        return this.createRawHackathons(payload);
      } catch {
        return this.createRawHackathons(snapshot.rawHtml ?? '');
      }
    }

    return this.createRawHackathons(snapshot.rawHtml ?? '');
  }

  private categorizePageClassification(classification: string): void {
    const c = classification.toLowerCase();
    if (c.includes('category') || c.includes('listing')) {
      this.qualityMetrics.rejectedNavigationLinks += 1;
    } else if (c.includes('asset') || c.includes('social')) {
      this.qualityMetrics.rejectedAssets += 1;
    } else if (c.includes('navigation') || c.includes('login') || c.includes('help') || c.includes('pricing') || c.includes('blog') || c.includes('documentation') || c.includes('search') || c.includes('profile') || c.includes('landing')) {
      this.qualityMetrics.rejectedInvalidPages += 1;
    }
  }

  protected createRawHackathons(payload: unknown): RawHackathon[] {
    if (typeof payload === 'string' && payload.trim().length > 0) {
      return this.parser.parseHtml(payload, this.id);
    }

    if (payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).items)) {
      return this.parser.parseHtml(JSON.stringify(payload), this.id);
    }

    return [];
  }

  protected async validateImageCandidate(
    candidate: string | null | undefined,
    baseUrl: string,
    signal?: AbortSignal,
  ): Promise<string | null | undefined> {
    const resolved = resolveImageUrl(candidate, baseUrl);

    if (!resolved || resolved === null) return resolved;

    try {
      signal?.throwIfAborted();

      const response = await this.fetcher.fetch({
        url: resolved,
        method: 'HEAD',
        timeoutMs: this.config.timeoutMs,
        signal,
      });

      if (response.statusCode < 200 || response.statusCode >= 300) {
        return undefined;
      }

      const contentType = Object.entries(response.headers)
        .find(([key]) => key.toLowerCase() === 'content-type')?.[1];

      if (!/^image\/[a-z0-9.+-]+(?:\s*;|$)/i.test(contentType?.trim() ?? '')) {
        return undefined;
      }

      return response.url;
    } catch (error) {
      if (signal?.aborted) throw error;
      return undefined;
    }
  }
  protected async fetchWithRetry(url: string, conditionalHeaders?: { etag?: string; lastModified?: string }, signal?: AbortSignal): Promise<RawResponseSnapshot> {
    const headers: Record<string, string> = {
      'User-Agent': this.config.userAgent,
      ...(this.config.headers ?? {}),
    };
    if (conditionalHeaders?.etag) headers['If-None-Match'] = conditionalHeaders.etag;
    if (conditionalHeaders?.lastModified) headers['If-Modified-Since'] = conditionalHeaders.lastModified;
    return this.fetcher.fetch({ url, timeoutMs: this.config.timeoutMs, retryAfterMs: this.config.retryAfterMs, headers, signal });
  }

  protected delay(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('Crawl cancelled'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason ?? new Error('Crawl cancelled'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  protected formatError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  getQualityMetrics(): QualityMetrics {
    return { ...this.qualityMetrics };
  }
}
