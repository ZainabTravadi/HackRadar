import { BaseAdapter } from './baseAdapter';
import { collectDiscoveryMetrics, type DiscoveryMetrics } from '../core/discoveryQueue';

export class FacebookAdapter extends BaseAdapter {
  public readonly id = 'facebook';
  public readonly name = 'Facebook Events';
  public discoveryMetrics: DiscoveryMetrics = { urlsFound: 0, canonicalUrls: 0, duplicates: 0, queued: 0, ignored: 0 };

  constructor() {
    super({
      id: 'facebook',
      name: 'Facebook Events',
      baseUrl: 'https://www.facebook.com',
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
    return ['https://www.facebook.com/events/search/'];
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (typeof payload === 'string') {
      return [];
    }

    return [];
  }

  protected override async fetchWithRetry(url: string, _conditionalHeaders?: { etag?: string; lastModified?: string }, signal?: AbortSignal): Promise<any> {
    const response = await super.fetchWithRetry(url, undefined, signal);
    if (typeof response.rawHtml === 'string') {
      this.discoveryMetrics = await collectDiscoveryMetrics(response.rawHtml, response.url, this.id, signal);
    }
    return response;
  }
}
