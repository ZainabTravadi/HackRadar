import { normalize } from '../../../pipeline/normalizer';
import type { RawResponseSnapshot, CrawlResult } from '../../core/types';
import { BaseAdapter } from '../baseAdapter';
import { devfolioConfig } from './config';
import { parseDevfolioPayload } from './parser';

export class DevfolioAdapter extends BaseAdapter {
  public readonly id = devfolioConfig.id;
  public readonly name = devfolioConfig.name;

  constructor() {
    super({
      ...devfolioConfig,
      baseUrl: devfolioConfig.baseUrl,
      userAgent: devfolioConfig.userAgent,
      headers: devfolioConfig.headers,
    });
  }

  protected override listingUrls(): string[] {
    return [devfolioConfig.listingUrl];
  }

  protected override detailUrls(): string[] {
    const limit = devfolioConfig.detailPageLimit ?? 25;

    return [...new Set(
      this.parsedItems
        .map((item) => {
          const slug = item.rawData.devfolioSlug;
          return typeof slug === 'string'
            ? `https://${slug}.devfolio.co/overview`
            : null;
        })
        .filter((url): url is string => Boolean(url)),
    )].slice(0, limit);
  }

  protected override parseResponse(snapshot: RawResponseSnapshot) {
    return parseDevfolioPayload(snapshot.rawHtml ?? '', snapshot.url);
  }

  protected override createRawHackathons(
    payload: unknown,
  ): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload === 'string') {
      return parseDevfolioPayload(payload);
    }

    return [];
  }

  public override async crawlDetails(signal?: AbortSignal): Promise<CrawlResult> {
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
        this.rawResponses.push(response);

        const details = parseDevfolioPayload(response.rawHtml ?? '', response.url);
        itemsFound += details.length;

        for (const detail of details) {
          signal?.throwIfAborted();

          const index = this.parsedItems.findIndex(
            (item) => item.sourceId === detail.sourceId,
          );

          if (index === -1) continue;

          const listing = this.parsedItems[index];

          const merged = {
            ...listing,
            ...detail,
            imageUrl: detail.imageUrl ?? null,
            rawData: {
              ...listing.rawData,
              ...detail.rawData,
              devfolioUuid: detail.rawData.devfolioUuid ?? listing.rawData.devfolioUuid,
            },
          };

          this.parsedItems[index] = merged;

          await this.persistListing(
            normalize(merged),
            signal,
            merged,
          );

          updatedItems += 1;
        }
      } catch (error: unknown) {
        if (signal?.aborted) throw error;

        failed += 1;
        console.error(JSON.stringify({
          event: 'crawler_detail_fetch_failed',
          source: this.id,
        }));
      }

      await this.delay(this.config.delayMs, signal);
    }

    return {
      source: this.id,
      pages,
      itemsFound,
      newItems: 0,
      updatedItems,
      duplicates: 0,
      failed,
      durationMs: Date.now() - startedAt,
      requests,
      averageResponseTimeMs: requests > 0
        ? Math.round(totalResponseTime / requests)
        : 0,
      accepted: updatedItems,
      rejected: failed,
      invalidPages: 0,
      parserErrors: 0,
      qualityScore: itemsFound > 0
        ? Math.round((updatedItems / itemsFound) * 100)
        : 0,
    };
  }
}
