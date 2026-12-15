import * as cheerio from 'cheerio';
import type { RawHackathon } from '../../../pipeline/normalizer';

export const RECOVERED_ARTWORK: Record<string, string> = {
  'ibm-bob-hackathon':
    'https://storage.googleapis.com/lablab-static-eu/events/Main_Banner_IBM_BOB_Hackathon_2_vxadtnyaotelzvj2rusn6z8i.jpg',
  'alpaca-ai-trading-agents-hackathon':
    'https://storage.googleapis.com/lablab-static-eu/events/main-banner_fxo90dbt1arkl5tzfnylx4yi.jpg',
};

function absoluteUrl(value: string | undefined, baseUrl: string): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim(), baseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function slugFromUrl(url: string): string {
  return new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
}

function stableSourceId(sourceUrl: string): string {
  const parsed = new URL(sourceUrl);
  if (parsed.hostname === 'starfieldlabs.ai' && parsed.pathname.startsWith('/ai-hackathons/')) {
    parsed.hostname = 'lablab.ai';
  }
  return parsed.toString();
}

function imageFromCard(card: cheerio.Cheerio<any>, baseUrl: string): string | null {
  const image = card.find('[data-slot="media"] img, picture img, img').first();
  const candidate =
    image.attr('src') ||
    image.attr('data-src') ||
    image.attr('srcset')?.split(',')[0]?.trim().split(/\s+/)[0];

  return absoluteUrl(candidate, baseUrl) ?? null;
}

function startDateFromCard(card: cheerio.Cheerio<any>): Date | undefined {
  const value = card.find('time').first().attr('datetime');
  if (!value) return undefined;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function parseLablabPayload(html: string, responseUrl: string): RawHackathon[] {
  if (!html.trim()) return [];

  const $ = cheerio.load(html);
  const results: RawHackathon[] = [];
  const seen = new Set<string>();

  const addCard = (card: cheerio.Cheerio<any>, link: cheerio.Cheerio<any>) => {
    const sourceUrl = absoluteUrl(link.attr('href'), responseUrl);
    if (!sourceUrl) return;

    const slug = slugFromUrl(sourceUrl);
    if (!slug || seen.has(slug)) return;

    const title = (
      card.find('h1, h2, h3').first().text() ||
      card.attr('aria-label') ||
      slug.replace(/[-_]+/g, ' ')
    ).replace(/\s+/g, ' ').trim();

    if (!title) return;
    seen.add(slug);

    const description =
      card.find('p[data-slot="meta"], p').first().text().trim().replace(/\s+/g, ' ') ||
      title;

    const sourceId = stableSourceId(sourceUrl);
    results.push({
      title,
      description,
      sourceUrl,
      sourceId,
      source: 'lablab',
      imageUrl: RECOVERED_ARTWORK[slug] ?? imageFromCard(card, responseUrl),
      startDate: startDateFromCard(card),
      rawData: { html: html.slice(0, 3000), title, sourceUrl, sourceId, listingUrl: responseUrl },
    });
  };

  $('article').each((_, element) => {
    const card = $(element);
    const link = card.find('h2[data-slot="title"] a[href], h2 a[href]').first();
    if (link.length) addCard(card, link);
  });

  if (results.length === 0) {
    $('a[href*="/event/"], a[href*="/ai-hackathons/"]').each((_, element) => {
      const link = $(element);
      const card = link.closest('article, [data-testid*="card"], .event-card');
      addCard(card.length ? card : link, link);
    });
  }

  return results;
}

export function isImageContentType(contentType: string | null | undefined): boolean {
  return Boolean(contentType && /^image\//i.test(contentType.split(';')[0].trim()));
}

type ImageUrlValidation =
  | { status: 'valid' | 'invalid' }
  | { status: 'unavailable'; errorType: string };

function classifyImageResponse(response: Response): ImageUrlValidation {
  const contentType = response.headers.get('content-type');
  if (contentType && !isImageContentType(contentType)) return { status: 'invalid' };
  if (response.ok && isImageContentType(contentType)) return { status: 'valid' };
  if (response.status === 404 || response.status === 410) return { status: 'invalid' };
  return { status: 'unavailable', errorType: `http-${response.status}` };
}

async function validateImageUrl(
  url: string,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<ImageUrlValidation> {
  const timeoutSignal = AbortSignal.timeout(8000);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  try {
    let response = await fetcher(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: requestSignal,
    });

    if (response.status === 403 || response.status === 405 || response.status === 501) {
      response = await fetcher(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        redirect: 'follow',
        signal: requestSignal,
      });
    }

    return classifyImageResponse(response);
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      status: 'unavailable',
      errorType: error instanceof Error ? error.name : 'unknown',
    };
  }
}

export async function isValidImageUrl(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  return (await validateImageUrl(url, fetcher)).status === 'valid';
}

export async function removeInvalidLablabImages(
  html: string,
  responseUrl: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const $ = cheerio.load(html);
  const cards = new Set<any>();

  $('article').each((_, element) => {
    if ($(element).find('h2 a[href*="/ai-hackathons/"], h2 a[href*="/event/"]').length) {
      cards.add(element);
    }
  });

  if (cards.size === 0) {
    $('a[href*="/event/"], a[href*="/ai-hackathons/"]').each((_, element) => {
      const card = $(element).closest('article, [data-testid*="card"], .event-card');
      cards.add(card.length ? card.get(0)! : element);
    });
  }

  const cardElements = [...cards];
  for (let offset = 0; offset < cardElements.length; offset += 8) {
    signal?.throwIfAborted();
    await Promise.all(cardElements.slice(offset, offset + 8).map(async (element) => {
      const image = $(element).find('img').first();
      if (!image.length) return;

      const candidate =
        image.attr('src') ||
        image.attr('data-src') ||
        image.attr('srcset')?.split(',')[0]?.trim().split(/\s+/)[0];

      const imageUrl = absoluteUrl(candidate, responseUrl);
      if (!imageUrl) return;

      const validation = await validateImageUrl(imageUrl, fetcher, signal);
      if (validation.status === 'invalid') {
        image.removeAttr('src');
        image.removeAttr('data-src');
        image.removeAttr('srcset');
      } else if (validation.status === 'unavailable') {
        console.warn(JSON.stringify({
          event: 'crawler_image_validation_unavailable',
          source: 'lablab',
          errorType: validation.errorType,
        }));
      }
    }));
  }

  return $.html();
}
