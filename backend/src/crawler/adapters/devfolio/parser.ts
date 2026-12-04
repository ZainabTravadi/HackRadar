import * as cheerio from 'cheerio';

import type { RawHackathon } from '../../../pipeline/normalizer';

const DEVFOLIO_HOSTS = new Set(['devfolio.co', 'www.devfolio.co']);
const DEVFOLIO_EVENT_PATH = /^\/hackathons\/[a-z0-9-]+\/?$/i;

export function normalizeDevfolioEventUrl(href: string | undefined): string | null {
  if (!href) return null;

  const trimmed = href.trim();
  if (!trimmed || /^(javascript|mailto|data):/i.test(trimmed)) return null;

  try {
    const url = new URL(trimmed, 'https://devfolio.co');

    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (!DEVFOLIO_HOSTS.has(url.hostname.toLowerCase())) return null;
    if (url.username || url.password || url.port) return null;
    if (!DEVFOLIO_EVENT_PATH.test(url.pathname)) return null;
    const slug = url.pathname.split('/')[2] ?? '';
    if (/^(applied|apply)/i.test(slug)) return null;

    const canonicalPath = url.pathname.replace(/\/+$/, '');

    // The full URL is stored as the source ID, including its original protocol.
    return `${url.protocol}//devfolio.co${canonicalPath}`;
  } catch {
    return null;
  }
}

function extractOrganizer(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '';
  }

  const match = normalized.match(/(?:hosted by|organized by|organised by|presented by|powered by|by)\s+([^•|:.-]{2,80}?)(?=$|[•|:.-]\s|,|\(|\)|\d{4}\b)/i);
  return match?.[1]?.trim() ?? '';
}

export function parseDevfolioPayload(html: string): RawHackathon[] {
  const $ = cheerio.load(html);
  const items: RawHackathon[] = [];
  const seen = new Set<string>();

  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    const title = $(element).text().trim() || $(element).attr('aria-label') || '';
    const normalizedUrl = normalizeDevfolioEventUrl(href);

    if (!normalizedUrl || seen.has(normalizedUrl)) {
      return;
    }

    seen.add(normalizedUrl);

    const cleanTitle = title.length > 80 ? title.slice(0, 77) + '...' : title || 'Devfolio hackathon';

    const surroundingText = $(element).closest('li, div, article, section, p').text().trim();
    const organizerText = extractOrganizer(surroundingText);
    const description = surroundingText && surroundingText.length > 12
      ? surroundingText.replace(/\s+/g, ' ').slice(0, 220)
      : `Devfolio event from ${normalizedUrl}`;

    items.push({
      title: cleanTitle,
      description,
      sourceUrl: normalizedUrl,
      sourceId: normalizedUrl,
      source: 'devfolio',
      organizerName: organizerText || undefined,
      rawData: { html: html.slice(0, 1400), href: normalizedUrl, surroundingText, organizerText },
    });
  });

  return items.slice(0, 25);
}
