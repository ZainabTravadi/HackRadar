/**
 * Resolves and validates image URL candidates from crawler responses.
 * Undefined means omitted/invalid (preserve an existing image).
 * Null means the source explicitly supplied no image.
 */
export function resolveImageUrl(
  candidate: string | null | undefined,
  baseUrl: string,
): string | null | undefined {
  if (candidate === undefined || candidate === null) return candidate;

  const value = candidate.trim();
  if (!value) return undefined;

  // Reject HTML documents, markup, and non-HTTP URL schemes before resolution.
  if (
    value.startsWith('<') ||
    /<!doctype\s+html|<html\b|<head\b|<body\b|<script\b/i.test(value) ||
    /^(?:data|javascript|blob|file):/i.test(value)
  ) {
    return undefined;
  }

  try {
    const url = new URL(value, baseUrl);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }

    // Credentials in a crawled image URL must never be stored or served;
    // resolveSourceLink rejects them for page links, so do the same here.
    if (url.username || url.password) {
      return undefined;
    }

    // Reject common transparent pixels and placeholder artwork.
    if (
      /(?:transparent|placeholder|spacer|no[-_]?image|default[-_]?image|blank[-_]?image|1x1|pixel\.gif)/i
        .test(`${url.pathname} ${url.search}`)
    ) {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}
