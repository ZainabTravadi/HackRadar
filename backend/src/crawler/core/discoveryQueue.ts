import { eq, sql } from 'drizzle-orm';
import * as cheerio from 'cheerio';

import { db } from '../../db';
import { discoveryQueue } from '../../db/schema';

export interface DiscoveryCandidate {
  sourceUrl: string;
  canonicalUrl: string;
  ownerAdapter: string;
}

export interface DiscoveryMetrics {
  urlsFound: number;
  canonicalUrls: number;
  duplicates: number;
  queued: number;
  ignored: number;
}

let tableInitPromise: Promise<void> | null = null;

export async function ensureDiscoveryQueueTable(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (!tableInitPromise) {
    tableInitPromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS discovery_queue (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          source text NOT NULL,
          discovered_url text NOT NULL,
          canonical_url text NOT NULL,
          owner_adapter text NOT NULL,
          status text NOT NULL DEFAULT 'queued',
          discovered_at timestamptz NOT NULL DEFAULT now(),
          last_seen_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS discovery_queue_canonical_url_idx ON discovery_queue (canonical_url)`);
    })().catch((err) => {
      tableInitPromise = null;
      throw err;
    });
  }
  await tableInitPromise;
  signal?.throwIfAborted();
}

export async function hasDiscoveryQueueEntry(canonicalUrl: string): Promise<boolean> {
  const existing = await db.select({ id: discoveryQueue.id }).from(discoveryQueue).where(eq(discoveryQueue.canonicalUrl, canonicalUrl)).limit(1);
  return existing.length > 0;
}

export async function enqueueDiscoveryCandidate(source: string, discoveredUrl: string, canonicalUrl: string, ownerAdapter: string, signal?: AbortSignal): Promise<void> {
  await ensureDiscoveryQueueTable(signal);
  signal?.throwIfAborted();
  await db.insert(discoveryQueue).values({
    source,
    discoveredUrl,
    canonicalUrl,
    ownerAdapter,
    status: 'queued',
  }).onConflictDoNothing();
}

export async function collectDiscoveryMetrics(html: string, sourceUrl: string, source: string, signal?: AbortSignal): Promise<DiscoveryMetrics> {
  signal?.throwIfAborted();
  const $ = cheerio.load(html);
  const anchors = $('a[href]').toArray();
  const metrics: DiscoveryMetrics = {
    urlsFound: anchors.length,
    canonicalUrls: 0,
    duplicates: 0,
    queued: 0,
    ignored: 0,
  };

  const uniqueCandidates = new Map<string, DiscoveryCandidate>();

  for (const element of anchors) {
    signal?.throwIfAborted();
    const href = $(element).attr('href');
    if (!href) {
      metrics.ignored += 1;
      continue;
    }

    const normalized = normalizeUrl(href, sourceUrl);
    if (!normalized) {
      metrics.ignored += 1;
      continue;
    }

    const owner = classifyCanonicalUrl(normalized);
    if (!owner) {
      metrics.ignored += 1;
      continue;
    }

    metrics.canonicalUrls += 1;
    if (uniqueCandidates.has(owner.canonicalUrl)) {
      metrics.duplicates += 1;
      continue;
    }
    uniqueCandidates.set(owner.canonicalUrl, {
      sourceUrl: normalized,
      canonicalUrl: owner.canonicalUrl,
      ownerAdapter: owner.ownerAdapter,
    });
  }

  if (uniqueCandidates.size === 0) {
    return metrics;
  }

  await ensureDiscoveryQueueTable(signal);
  signal?.throwIfAborted();

  const rows = Array.from(uniqueCandidates.values()).map((candidate) => ({
    source,
    discoveredUrl: candidate.sourceUrl,
    canonicalUrl: candidate.canonicalUrl,
    ownerAdapter: candidate.ownerAdapter,
    status: 'queued' as const,
  }));

  const inserted = await db.insert(discoveryQueue)
    .values(rows)
    .onConflictDoNothing({ target: discoveryQueue.canonicalUrl })
    .returning({ canonicalUrl: discoveryQueue.canonicalUrl });

  metrics.queued = inserted.length;
  metrics.duplicates += uniqueCandidates.size - inserted.length;

  return metrics;
}

export function extractDiscoveryCandidates(html: string, sourceUrl: string): DiscoveryCandidate[] {
  const $ = cheerio.load(html);
  const results = new Map<string, DiscoveryCandidate>();

  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    if (!href) {
      return;
    }

    const normalized = normalizeUrl(href, sourceUrl);
    if (!normalized) {
      return;
    }

    const owner = classifyCanonicalUrl(normalized);
    if (!owner) {
      return;
    }

    results.set(normalized, {
      sourceUrl: normalized,
      canonicalUrl: owner.canonicalUrl,
      ownerAdapter: owner.ownerAdapter,
    });
  });

  return Array.from(results.values());
}

function normalizeUrl(href: string, sourceUrl: string): string | null {
  try {
    const parsed = new URL(href, sourceUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

function classifyCanonicalUrl(url: string): { canonicalUrl: string; ownerAdapter: string } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (matchesDomain(host, 'devpost.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'devpost' };
    }

    if (matchesDomain(host, 'mlh.io')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'mlh' };
    }

    if (matchesDomain(host, 'devfolio.co')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'devfolio' };
    }

    if (matchesDomain(host, 'unstop.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'unstop' };
    }

    if (matchesDomain(host, 'dorahacks.io')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'dorahacks' };
    }

    if (matchesDomain(host, 'taikai.network')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'taikai' };
    }

    if (matchesDomain(host, 'hackerearth.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'hackerearth' };
    }

    if (matchesDomain(host, 'hack2skill.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'hack2skill' };
    }

    if (matchesDomain(host, 'reskilll.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'reskilll' };
    }

    if (matchesDomain(host, 'ethglobal.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'ethglobal' };
    }

    if (matchesDomain(host, 'lablab.ai') || matchesDomain(host, 'lablab.build')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'lablab' };
    }

    if (
      host === 'starfieldlabs.ai' &&
      /^\/ai-hackathons\/[^/]+\/?$/.test(parsed.pathname)
    ) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'lablab' };
    }

    if (matchesDomain(host, 'angelhack.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'angelhack' };
    }

    if (matchesDomain(host, 'eventbrite.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'eventbrite' };
    }

    if (matchesDomain(host, 'meetup.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'meetup' };
    }

    const lumaEvent = /^\/([a-z0-9-]+)\/?$/i.exec(parsed.pathname);
    if (['lu.ma', 'www.lu.ma', 'luma.com', 'www.luma.com'].includes(host) &&
      lumaEvent && !RESERVED_LUMA_PATHS.has(lumaEvent[1].toLowerCase())) {
      return { canonicalUrl: `https://luma.com/${lumaEvent[1].toLowerCase()}`, ownerAdapter: 'luma' };
    }

    if (matchesDomain(host, 'hackclub.com')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'hackclub' };
    }

    if (matchesDomain(host, 'hackathon.cornell.edu')) {
      return { canonicalUrl: parsed.toString(), ownerAdapter: 'university' };
    }

    return null;
  } catch {
    return null;
  }
}

const RESERVED_LUMA_PATHS = new Set([
  'discover', 'communities', 'creators', 'pricing', 'app', 'search', 'explore',
  'city', 'calendar', 'organize', 'create', 'help', 'about', 'blog', 'careers',
  'press', 'privacy', 'terms', 'cookies', 'guidelines', 'safety', 'api',
  'developers', 'partners', 'affiliates', 'referral', 'login', 'signup',
  'signin', 'logout', 'settings', 'profile', 'notifications', 'messages',
  'saved', 'history', 'activity',
]);

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}
