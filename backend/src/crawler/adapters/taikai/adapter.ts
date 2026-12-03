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

  public override async crawlListings(): Promise<CrawlResult> {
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
    const seen = new Set<string>();

    const snapshots: RawResponseSnapshot[] = [];

    try {
      snapshots.push(await this.fetchPage(0));
    } catch {
      console.error(JSON.stringify({
        event: 'taikai_graphql_request_failed',
        source: this.id,
        page: 0,
      }));
      failed += 1;
      invalidPages += 1;
      requests += 1;
      pages += 1;
    }

    const firstPayload = snapshots[0]?.rawJson
      ? this.parseResponseJson(snapshots[0].rawJson)
      : null;
    const firstData = this.getGraphqlData(firstPayload);
    const pageInfo = firstData?.challengesPageInfo as
      | { pageCount?: number }
      | undefined;
    const pageCount = Math.max(1, Number(pageInfo?.pageCount ?? 1));
    const pagesToProcess = Math.min(pageCount, this.config.maxPages ?? pageCount);

    for (let page = 1; page < pagesToProcess; page += 1) {
      try {
        snapshots.push(await this.fetchPage(page));
      } catch {
        console.error(JSON.stringify({
          event: 'taikai_graphql_request_failed',
          source: this.id,
          page,
        }));
        failed += 1;
        invalidPages += 1;
        requests += 1;
        pages += 1;
      }
    }

    for (const snapshot of snapshots) {
      requests += 1;
      pages += 1;
      totalResponseTime += snapshot.responseTimeMs;
      this.rawResponses.push(snapshot);

      await this.saveRawCrawl(snapshot);

      if (snapshot.statusCode < 200 || snapshot.statusCode >= 300) {
        failed += 1;
        invalidPages += 1;
        console.error(JSON.stringify({
          event: 'taikai_graphql_http_failure',
          source: this.id,
          statusCode: snapshot.statusCode,
        }));
        continue;
      }

      const payload = snapshot.rawJson
        ? this.parseResponseJson(snapshot.rawJson)
        : null;
      const data = this.getGraphqlData(payload);
      const hasGraphqlErrors = this.hasGraphqlErrors(payload);

      if (!data) {
        failed += 1;
        invalidPages += 1;
        parserErrors += 1;
        console.error(JSON.stringify({
          event: 'taikai_graphql_invalid_response',
          source: this.id,
          statusCode: snapshot.statusCode,
        }));
        continue;
      }

      if (hasGraphqlErrors) {
        failed += 1;
        console.error(JSON.stringify({
          event: 'taikai_graphql_partial_failure',
          source: this.id,
          statusCode: snapshot.statusCode,
        }));
      }

      const parsed = this.createRawHackathons(payload);
      this.parsedItems.push(...parsed);
      itemsFound += parsed.length;

      for (const item of parsed) {
        const validationIssues = this.validator.validate(item);
        if (validationIssues.length > 0) {
          failed += 1;
          continue;
        }

        const normalized = normalize(item);
        const identity = JSON.stringify([normalized.source, normalized.sourceId]);
        if (seen.has(identity)) {
          duplicates += 1;
          continue;
        }
        const outcome = await this.persistListing(normalized);
        seen.add(identity);
        if (outcome === 'new') newItems += 1;
        else updatedItems += 1;
      }

      await this.delay(this.config.delayMs);
    }

    const accepted = newItems + updatedItems;
    const rejected = failed;
    const qualityScore = itemsFound > 0 ? Math.round((accepted / Math.max(1, itemsFound)) * 100) : 0;

    console.info(`[${this.name}] quality accepted=${accepted} rejected=${rejected} duplicates=${duplicates} invalidPages=${invalidPages} parserErrors=${parserErrors} score=${qualityScore}%`);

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

  protected async saveRawCrawl(snapshot: RawResponseSnapshot): Promise<void> {
    await storeRawCrawl({
      source: this.id,
      url: snapshot.url,
      html: snapshot.rawHtml ?? null,
      json: snapshot.rawJson ?? null,
      headers: snapshot.headers,
      statusCode: snapshot.statusCode,
      responseTimeMs: snapshot.responseTimeMs,
      timestamp: snapshot.timestamp,
    });
  }

  private parseResponseJson(rawJson: string): Record<string, unknown> | null {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }

  private getGraphqlData(payload: Record<string, unknown> | null): Record<string, unknown> | null {
    const data = payload?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    const graphqlData = data as Record<string, unknown>;
    return Array.isArray(graphqlData.challenges) ? graphqlData : null;
  }

  private hasGraphqlErrors(payload: Record<string, unknown> | null): boolean {
    return Array.isArray(payload?.errors) && payload.errors.length > 0;
  }

  private async fetchPage(page: number): Promise<RawResponseSnapshot> {
    const startedAt = Date.now();
    const response = await axios.request({
      method: 'POST',
      url: TAIKAI_GRAPHQL_URL,
      timeout: this.config.timeoutMs,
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
