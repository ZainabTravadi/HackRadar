import axios from 'axios';

import { normalize } from '../../../pipeline/normalizer';
import { BaseAdapter } from '../baseAdapter';
import { storeRawCrawl } from '../../core/rawCrawlStore';
import type { CrawlResult, RawResponseSnapshot } from '../../core/types';
import { taikaiConfig } from './config';
import { parseTaikaiPayload } from './parser';

const TAIKAI_GRAPHQL_URL = 'https://api.taikai.network/api/graphql';
const TAIKAI_GRAPHQL_QUERY =
  'query ALL_CHALLENGES_QUERY($sortBy: ChallengeOrderByWithRelationInput, $searchTerm: String, $page: Int, $industries: [String!]) { challenges(where: {publishInfo: {state: {equals: ACTIVE}}, OR: [{name: {contains: $searchTerm, mode: insensitive}}, {slug: {contains: $searchTerm, mode: insensitive}}, {organization: {name: {contains: $searchTerm, mode: insensitive}}}], industries: {some: {title: {in: $industries}}}} page: $page orderBy: $sortBy) { id name isClosed shortDescription logoImageFile { id url __typename } cardImageFile { id url __typename } prize prizeDecimals prizeCurrency { id name __typename } organization { id name slug __typename } steps { id startDate __typename } currentStep { id name startDate __typename } industries { id title title_br title_es title_fr __typename } slug allowedParticipants participantsCount projectMembersCount projectsCount order isPublic publishInfo { id draftToken state __typename } __typename } challengesPageInfo(orderBy: $sortBy where: {publishInfo: {state: {equals: ACTIVE}}, OR: [{name: {contains: $searchTerm, mode: insensitive}}, {slug: {contains: $searchTerm, mode: insensitive}}, {organization: {name: {contains: $searchTerm, mode: insensitive}}}], industries: {some: {title: {in: $industries}}}}) { perPage pageCount recordCount __typename } }';

interface GraphqlPage {
  data: { challenges: unknown[]; challengesPageInfo?: { pageCount?: number | string } };
  errors?: unknown;
}

function parseGraphqlPage(rawJson?: string): GraphqlPage | null {
  if (!rawJson) return null;

  try {
    const payload = JSON.parse(rawJson) as GraphqlPage | null;
    return payload && Array.isArray(payload.data?.challenges) ? payload : null;
  } catch {
    return null;
  }
}

export class TaikaiAdapter extends BaseAdapter {
  public readonly id = taikaiConfig.id;
  public readonly name = taikaiConfig.name;

  constructor() {
    super({
      ...taikaiConfig,
      baseUrl: taikaiConfig.baseUrl,
      userAgent: taikaiConfig.userAgent,
      headers: taikaiConfig.headers,
    });
  }

  protected override listingUrls(): string[] {
    return [taikaiConfig.listingUrl];
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload === 'string') {
      return parseTaikaiPayload(payload);
    }

    if (payload && typeof payload === 'object') {
      return parseTaikaiPayload(payload as Record<string, unknown>);
    }

    return [];
  }

  public override async crawlListings(signal?: AbortSignal): Promise<CrawlResult> {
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
    let pagesToProcess = 1;
    let successfulStage = false;
    const seen = new Set<string>();

    for (let page = 0; page < pagesToProcess; page += 1) {
      if (page > 0) await this.delay(this.config.delayMs, signal);
      signal?.throwIfAborted();
      requests += 1;

      let snapshot: RawResponseSnapshot;
      try {
        snapshot = await this.fetchPage(page, signal);
      } catch {
        signal?.throwIfAborted();
        failed += 1;
        invalidPages += 1;
        console.error(JSON.stringify({ event: 'taikai_page_request_failed', source: this.id, page }));
        continue;
      }

      signal?.throwIfAborted();
      pages += 1;
      totalResponseTime += snapshot.responseTimeMs;
      this.rawResponses.push(snapshot);

      try {
        await this.saveRawCrawl(snapshot, signal);
        signal?.throwIfAborted();

        if (snapshot.statusCode < 200 || snapshot.statusCode >= 300) {
          failed += 1;
          invalidPages += 1;
          console.error(JSON.stringify({
            event: 'taikai_page_http_failure', source: this.id, page, statusCode: snapshot.statusCode,
          }));
          continue;
        }

        const payload = parseGraphqlPage(snapshot.rawJson);
        if (!payload) {
          failed += 1;
          invalidPages += 1;
          parserErrors += 1;
          console.error(JSON.stringify({ event: 'taikai_page_invalid_response', source: this.id, page }));
          continue;
        }

        if (page === 0) {
          const pageCount = Number(payload.data.challengesPageInfo?.pageCount ?? 1);
          const availablePages = Number.isFinite(pageCount) ? Math.max(1, Math.floor(pageCount)) : 1;
          pagesToProcess = Math.min(availablePages, this.config.maxPages ?? availablePages);
        }

        const failedBeforePage = failed;
        if (Array.isArray(payload.errors) && payload.errors.length > 0) {
          failed += 1;
          console.error(JSON.stringify({ event: 'taikai_page_graphql_failure', source: this.id, page }));
        }

        const parsed = await Promise.all(this.createRawHackathons(payload).map(async (item) => ({
          ...item,
          imageUrl: await this.validateImageCandidate(item.imageUrl, snapshot.url, signal),
        })));
        this.parsedItems.push(...parsed);
        itemsFound += parsed.length;

        for (const item of parsed) {
          if (this.validator.validate(item).length > 0) {
            failed += 1;
            continue;
          }

          const normalized = normalize(item);
          const identity = JSON.stringify([normalized.source, normalized.sourceId]);
          if (seen.has(identity)) {
            duplicates += 1;
            continue;
          }

          const outcome = await this.persistListing(normalized, signal, item);
          seen.add(identity);
          if (outcome === 'new') newItems += 1;
          else updatedItems += 1;
        }

        successfulStage ||= failed === failedBeforePage;
      } catch {
        signal?.throwIfAborted();
        failed += 1;
        invalidPages += 1;
        console.error(JSON.stringify({ event: 'taikai_page_processing_failed', source: this.id, page }));
      }
    }

    signal?.throwIfAborted();
    const accepted = newItems + updatedItems;
    const rejected = failed;
    const qualityScore = itemsFound > 0 ? Math.round((accepted / itemsFound) * 100) : 0;

    console.info(
      `[${this.name}] quality accepted=${accepted} rejected=${rejected} duplicates=${duplicates} invalidPages=${invalidPages} parserErrors=${parserErrors} score=${qualityScore}%`,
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
      averageResponseTimeMs: pages > 0 ? Math.round(totalResponseTime / pages) : 0,
      accepted,
      rejected,
      invalidPages,
      parserErrors,
      qualityScore,
      successfulStage,
    };
  }

  protected async saveRawCrawl(snapshot: RawResponseSnapshot, signal?: AbortSignal): Promise<void> {
    await storeRawCrawl({
      source: this.id,
      url: snapshot.url,
      html: snapshot.rawHtml ?? null,
      json: snapshot.rawJson ?? null,
      headers: snapshot.headers,
      statusCode: snapshot.statusCode,
      responseTimeMs: snapshot.responseTimeMs,
      timestamp: snapshot.timestamp,
    }, signal);
  }

  private async fetchPage(page: number, signal?: AbortSignal): Promise<RawResponseSnapshot> {
    const startedAt = Date.now();
    const response = await axios.request({
      method: 'POST',
      url: TAIKAI_GRAPHQL_URL,
      timeout: this.config.timeoutMs,
      signal,
      headers: {
        'User-Agent': this.config.userAgent,
        'Content-Type': 'application/json',
        Accept: 'application/json,text/plain,*/*',
      },
      data: {
        operationName: 'ALL_CHALLENGES_QUERY',
        variables: {
          sortBy: { order: 'desc' },
          searchTerm: '%%',
          page,
        },
        query: TAIKAI_GRAPHQL_QUERY,
      },
      validateStatus: () => true,
    });

    const elapsed = Date.now() - startedAt;
    const headers = Object.fromEntries(Object.entries(response.headers ?? {}).map(([key, value]) => [key, String(value)]));

    return {
      url: response.config.url ?? TAIKAI_GRAPHQL_URL,
      method: 'POST',
      statusCode: response.status,
      responseTimeMs: elapsed,
      timestamp: new Date().toISOString(),
      headers,
      rawJson: typeof response.data === 'string'
        ? response.data
        : typeof response.data === 'object'
          ? JSON.stringify(response.data)
          : undefined,
      rawHtml: typeof response.data === 'string' ? response.data : undefined,
    };
  }
}
