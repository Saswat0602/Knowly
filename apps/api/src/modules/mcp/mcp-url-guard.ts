import { BadRequestException } from '@nestjs/common';

const METADATA_HOSTNAMES = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '0.0.0.0') {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const match172 = lower.match(/^172\.(\d+)\./);
  if (match172?.[1]) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

/**
 * Validates external HTTP/HTTPS URLs for MCP servers and Data Connectors,
 * unconditionally blocking cloud metadata endpoints and guarding private IPs in production.
 */
export function assertSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException(`Invalid URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException(`Only http/https URLs are supported (got "${parsed.protocol}")`);
  }

  if (METADATA_HOSTNAMES.has(parsed.hostname.toLowerCase()) || parsed.hostname.startsWith('169.254.')) {
    throw new BadRequestException('Cloud metadata URLs are blocked for security reasons');
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const allowPrivate = process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS === 'true';
  if (isProduction && !allowPrivate && isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new BadRequestException('Private/loopback URLs are blocked in production');
  }

  return parsed;
}

