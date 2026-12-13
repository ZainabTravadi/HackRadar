import { BaseAdapter } from '../baseAdapter';
import { devpostConfig } from './config';
import { parseDevpostPayload } from './parser';
import type { RawResponseSnapshot } from '../../core/types';
import type { RawHackathon } from '../../../pipeline/normalizer';

export class DevpostAdapter extends BaseAdapter {
  public readonly id = devpostConfig.id;
  public readonly name = devpostConfig.name;

  constructor() {
    super({
      ...devpostConfig,
      baseUrl: devpostConfig.baseUrl,
      userAgent: devpostConfig.userAgent,
      headers: devpostConfig.headers,
    });
  }

  protected override listingUrls(): string[] {
    return [devpostConfig.listingUrl];
  }

  protected override detailUrls(): string[] {
    return [];
  }

  protected override parseResponse(snapshot: RawResponseSnapshot): RawHackathon[] {
    if (snapshot.rawJson) {
      try {
        const payload: unknown = JSON.parse(snapshot.rawJson);
        if (payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).hackathons)) {
          return parseDevpostPayload(payload, snapshot.url);
        }
      } catch {
        // Fall through to the shared parser for malformed or non-JSON responses.
      }
    }

    return super.parseResponse(snapshot);
  }

  protected override createRawHackathons(payload: unknown): ReturnType<BaseAdapter['createRawHackathons']> {
    if (payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).hackathons)) {
      return parseDevpostPayload(payload);
    }

    return [];
  }
}
