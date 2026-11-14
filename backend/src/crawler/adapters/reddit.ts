import { DiscoveryAdapter } from './discoveryAdapter';
import type { NewHackathon } from '../../db/schema';

export class RedditAdapter extends DiscoveryAdapter {
  public readonly id = 'reddit';
  public readonly name = 'Reddit';

  constructor() {
    super({
      id: 'reddit',
      name: 'Reddit',
      baseUrl: 'https://www.reddit.com',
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
    return ['https://www.reddit.com/r/hackathons/'];
  }

  async normalize(): Promise<NewHackathon[]> {
    return [];
  }
}
