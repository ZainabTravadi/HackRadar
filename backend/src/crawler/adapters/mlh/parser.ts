import { load } from 'cheerio';
import type { RawHackathon } from '../../../pipeline/normalizer';

// events.mlh.io redirects to events.mlh.com. Keep the existing database key.
function canonicalizeMlhUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
    if (!/^(?:www\.)?events\.mlh\.(?:io|com)$/.test(url.hostname)) return null;
    const path = url.pathname.replace(/\/+$/, '');
    return /^\/events\/[a-z0-9-]+$/i.test(path) ? `https://events.mlh.io${path}` : null;
  } catch {
    return null;
  }
}

// Prefer the wide card background, then the event logo. Ignore page metadata,
// signed detail images and shared site assets outside MLH's event CDN paths.
function cardArtwork(candidates: string[]): string | null {
  let logo: string | null = null;
  for (const value of candidates) {
    if (!URL.canParse(value)) continue;
    const url = new URL(value);
    if (url.origin !== 'https://mlhusercontent.com' || url.username || url.password) continue;
    if (Array.from(url.searchParams.keys()).some((key) => /^(x-amz-|expires$|signature$)/i.test(key))) continue;
    if (url.pathname.startsWith('/backgrounds/events/')) return url.href;
    if (url.pathname.startsWith('/logos/events/')) logo ??= url.href;
  }
  return logo;
}

function extractTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    const eventSlug = pathParts[pathParts.length - 1];
    if (eventSlug) {
      return eventSlug.replace(/-/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
    }
  } catch {
    // ignore
  }
  return 'MLH event';
}

export function parseMlhPayload(html: string): RawHackathon[] {
  const $ = load(html);
  const artwork = new Map<string, string | null>();
  $('a[href]').each((_, element) => {
    const link = $(element);
    const url = canonicalizeMlhUrl(link.attr('href') ?? '');
    if (!url) return;

    const card = link.closest('.event, [itemtype="https://schema.org/Event"]');
    const scope = card.length && card.find('a[href]').length <= 1 ? card : link;
    const candidates = scope.find('img[src], meta[itemprop="image"]').map((_, image) =>
      $(image).attr('src') ?? $(image).attr('content'),
    ).get();
    const image = cardArtwork(candidates);
    if (image) artwork.set(url, image);
  });

  // Keep discovery order and support plain-text listings as before.
  const organizerName = extractOrganizerFromHtml(html);
  const items: RawHackathon[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/https?:\/\/[^"'\s<>]+/gi)) {
    const url = canonicalizeMlhUrl(match[0].replace(/[.,;)]+$/, ''));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = extractTitleFromUrl(url);
    items.push({
      title: title.length > 120 ? title.slice(0, 117) + '...' : title,
      description: `MLH event: ${title}`,
      sourceUrl: url,
      sourceId: url,
      imageUrl: artwork.get(url) ?? null,
      source: 'mlh',
      organizerName: organizerName || undefined,
      rawData: { html: html.slice(0, 1200), url, organizerName },
    });
  }

  return items.slice(0, 25);
}

function extractOrganizerFromHtml(html: string): string {
  if (/Major League Hacking/i.test(html)) {
    return 'Major League Hacking';
  }

  const organizerMatch = html.match(/(?:hosted by|organized by|organised by|presented by)\s+([^<]{2,80}?)(?=<|$)/i);
  return organizerMatch?.[1]?.trim() ?? '';
}
