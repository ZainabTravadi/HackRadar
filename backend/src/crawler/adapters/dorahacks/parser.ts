import * as cheerio from 'cheerio';

import type { RawHackathon } from '../../../pipeline/normalizer';
import { resolveSourceLink } from '../../core/sourceLink';

export function parseDoraHacksPayload(html: string): RawHackathon[] {
  const $ = cheerio.load(html);
  const items: RawHackathon[] = [];
  const seen = new Set<string>();
  const rejectPatterns = [
    /dorahacks\.io\/blog/i,
    /dorahacks\.io\/guides?/i,
    /dorahacks\.io\/news/i,
  ];

  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    const title = $(element).text().trim() || $(element).attr('aria-label') || '';
    const normalizedUrl = normalizeUrl(href);

    if (!normalizedUrl || rejectPatterns.some((pattern) => pattern.test(normalizedUrl)) || !looksLikeHackathon(title, normalizedUrl)) {
      return;
    }

    if (seen.has(normalizedUrl)) {
      return;
    }

    seen.add(normalizedUrl);
    const surroundingText = $(element).closest('li, div, article, section, p').text().trim();
    const description = surroundingText && surroundingText.length > 12
      ? surroundingText.replace(/\s+/g, ' ').slice(0, 220)
      : `DoraHacks event from ${normalizedUrl}`;

    items.push({
      title: title.length > 80 ? title.slice(0, 77) + '...' : title || 'DoraHacks event',
      description,
      sourceUrl: normalizedUrl,
      sourceId: normalizedUrl,
      source: 'dorahacks',
      rawData: { html: html.slice(0, 1400), href: normalizedUrl },
    });
  });

  return items.slice(0, 25);
}

function normalizeUrl(href: string | undefined): string | null {
  return resolveSourceLink(href, { baseUrl: 'https://dorahacks.io', domain: 'dorahacks.io' });
}

function looksLikeHackathon(title: string, url: string): boolean {
  const lowerTitle = title.toLowerCase();
  const lowerUrl = url.toLowerCase();
  return lowerTitle.includes('hack') || lowerUrl.includes('/hackathons/') || lowerUrl.includes('/hackathon/');
}
