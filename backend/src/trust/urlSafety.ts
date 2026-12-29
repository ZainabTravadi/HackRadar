import type { UrlSafetyResult } from './types';

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '::1' || lower === '[::1]') return true;
  if (/^127\./.test(lower)) return true;
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  return false;
}

export function analyzeRegistrationUrl(rawUrl?: string | null): UrlSafetyResult {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      valid: false,
      usesHttps: false,
      hostname: null,
      isBlockedIpOrHost: false,
      warnings: ['No registration URL was provided.'],
    };
  }

  try {
    const parsed = new URL(rawUrl.trim());
    const warnings: string[] = [];

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        usesHttps: false,
        hostname: parsed.hostname || null,
        isBlockedIpOrHost: true,
        warnings: [`Unsupported protocol "${parsed.protocol}". Only http/https are permitted.`],
      };
    }

    if (parsed.username || parsed.password) {
      warnings.push('URL contains embedded credentials, which is a suspicious pattern.');
    }

    const blocked = isPrivateOrLoopbackHost(parsed.hostname);
    if (blocked) {
      warnings.push('URL points to a loopback, private, or link-local address and is blocked for safety.');
    }

    const usesHttps = parsed.protocol === 'https:';
    if (!usesHttps) {
      warnings.push('URL does not use HTTPS. Note: HTTPS alone does not guarantee legitimacy.');
    }

    if (/\.(zip|mov|tk|ml|ga|cf)$/i.test(parsed.hostname)) {
      warnings.push('Domain uses a top-level domain frequently associated with low-trust links; verify independently.');
    }

    return {
      valid: !blocked,
      usesHttps,
      hostname: parsed.hostname,
      isBlockedIpOrHost: blocked,
      warnings,
    };
  } catch {
    return {
      valid: false,
      usesHttps: false,
      hostname: null,
      isBlockedIpOrHost: false,
      warnings: ['Registration URL syntax is invalid.'],
    };
  }
}
