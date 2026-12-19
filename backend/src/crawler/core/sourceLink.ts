export interface SourceLinkOptions {
  /** Absolute URL that relative links are resolved against. */
  baseUrl: string;
  /** Registrable domain of the source; the domain itself and its subdomains are accepted. */
  domain: string;
}

/**
 * Resolves a crawled link and returns it only when it points at the source's own host.
 *
 * The host is read from the parsed URL, so a source domain that appears in the path,
 * query, fragment or username of another host is rejected. Links carrying credentials
 * or using a protocol other than http(s) are rejected as well.
 */
export function resolveSourceLink(href: string | undefined, options: SourceLinkOptions): string | null {
  const trimmed = href?.trim();
  if (!trimmed) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed, options.baseUrl);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }

  if (url.username || url.password) {
    return null;
  }

  // A trailing dot is the same host (dorahacks.io. === dorahacks.io), so
  // normalize it off both sides before comparing.
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const domain = options.domain.trim().toLowerCase().replace(/\.$/, '');
  if (!domain || /^\.+$/.test(domain)) {
    return null;
  }
  if (host !== domain && !host.endsWith(`.${domain}`)) {
    return null;
  }

  return url.toString();
}
