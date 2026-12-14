import { BadRequestException } from '@nestjs/common';
import * as dns from 'node:dns';
import * as net from 'node:net';

const UNCONDITIONAL_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const INTERNAL_EXACT_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
]);

const INTERNAL_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain'];

export interface ResolvedIpRecord {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<ResolvedIpRecord[]>;

const defaultDnsLookup: DnsLookupFn = (hostname) =>
  dns.promises.lookup(hostname, { all: true, verbatim: true });

function stripBracketsAndZone(rawHost: string): string {
  const unbracketed =
    rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  const zoneIdx = unbracketed.indexOf('%');
  return (zoneIdx >= 0 ? unbracketed.slice(0, zoneIdx) : unbracketed).toLowerCase();
}

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToUint32(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function extractMappedIpv4(normalizedIpv6: string): string | null {
  if (!normalizedIpv6.startsWith('::ffff:')) return null;
  const tail = normalizedIpv6.slice('::ffff:'.length);
  if (net.isIPv4(tail)) {
    return tail;
  }
  const hexPair = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!hexPair?.[1] || !hexPair[2]) return null;
  const high = parseInt(hexPair[1], 16);
  const low = parseInt(hexPair[2], 16);
  return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
}

function expandFirstIpv6Group(ipv6: string): number | null {
  if (ipv6.startsWith('::')) return 0;
  const firstPart = ipv6.split(':')[0];
  if (!firstPart || !/^[0-9a-f]{1,4}$/i.test(firstPart)) return null;
  return parseInt(firstPart, 16);
}

function isMetadataIpAddress(rawIp: string): boolean {
  const clean = stripBracketsAndZone(rawIp);
  if (net.isIPv4(clean)) {
    const ipInt = ipv4ToUint32(clean);
    return ipInt !== null && inIpv4Cidr(ipInt, '169.254.0.0', 16);
  }
  if (net.isIPv6(clean)) {
    const mappedV4 = extractMappedIpv4(clean);
    if (mappedV4) return isMetadataIpAddress(mappedV4);
    const firstWord = expandFirstIpv6Group(clean);
    return firstWord !== null && (firstWord & 0xffc0) === 0xfe80;
  }
  return false;
}

function isPrivateOrReservedIpAddress(rawIp: string): boolean {
  const clean = stripBracketsAndZone(rawIp);

  if (net.isIPv4(clean)) {
    const ipInt = ipv4ToUint32(clean);
    if (ipInt === null) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '10.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '100.64.0.0', 10) ||
      inIpv4Cidr(ipInt, '127.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '169.254.0.0', 16) ||
      inIpv4Cidr(ipInt, '172.16.0.0', 12) ||
      inIpv4Cidr(ipInt, '192.168.0.0', 16) ||
      inIpv4Cidr(ipInt, '224.0.0.0', 4) ||
      inIpv4Cidr(ipInt, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(clean)) {
    const mappedV4 = extractMappedIpv4(clean);
    if (mappedV4) {
      return isPrivateOrReservedIpAddress(mappedV4);
    }

    const compact = clean.toLowerCase();
    if (compact === '::' || compact === '::1' || compact === '0:0:0:0:0:0:0:1') {
      return true;
    }

    const firstWord = expandFirstIpv6Group(compact);
    if (firstWord === null) return false;
    // fc00::/7 (Unique Local Addresses), fe80::/10 (Link-Local), ff00::/8 (Multicast)
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    return false;
  }

  return false;
}

function isInternalHostname(hostname: string): boolean {
  const clean = stripBracketsAndZone(hostname);
  if (UNCONDITIONAL_METADATA_HOSTS.has(clean)) return true;
  if (INTERNAL_EXACT_HOSTS.has(clean)) return true;
  return INTERNAL_HOST_SUFFIXES.some((suffix) => clean.endsWith(suffix));
}

function assertIpIsPermitted(ip: string, allowPrivate: boolean): void {
  if (isMetadataIpAddress(ip)) {
    throw new BadRequestException('Cloud metadata / link-local IP addresses are blocked for security reasons');
  }
  if (!allowPrivate && isPrivateOrReservedIpAddress(ip)) {
    throw new BadRequestException(`Private or reserved IP address (${ip}) is blocked by SSRF guard`);
  }
}

/**
 * Synchronously validates external HTTP/HTTPS URLs for MCP servers and Data Connectors,
 * blocking cloud metadata endpoints unconditionally and guarding private/internal networks.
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

  const host = stripBracketsAndZone(parsed.hostname);
  if (!host) {
    throw new BadRequestException('URL hostname is required');
  }

  if (
    UNCONDITIONAL_METADATA_HOSTS.has(host) ||
    isMetadataIpAddress(host) ||
    host.startsWith('169.254.')
  ) {
    throw new BadRequestException('Cloud metadata URLs are blocked for security reasons');
  }

  const allowPrivate = process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS === 'true';
  if (!allowPrivate && isInternalHostname(host)) {
    throw new BadRequestException(`Internal hostname "${host}" is blocked by SSRF guard`);
  }

  if (net.isIP(host) !== 0) {
    assertIpIsPermitted(host, allowPrivate);
  }

  return parsed;
}

/**
 * Resolves a validated URL's hostname via DNS and verifies every returned IP record
 * against private/reserved CIDRs and metadata ranges to prevent DNS rebinding attacks.
 */
export async function assertSafeResolvedAddress(
  parsedUrl: URL,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<void> {
  const host = stripBracketsAndZone(parsedUrl.hostname);
  const allowPrivate = process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS === 'true';

  if (net.isIP(host) !== 0) {
    assertIpIsPermitted(host, allowPrivate);
    return;
  }

  let records: ResolvedIpRecord[];
  try {
    records = await lookupFn(host);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new BadRequestException(`DNS resolution failed for "${host}": ${msg}`);
  }

  if (records.length === 0) {
    throw new BadRequestException(`DNS resolution returned no records for "${host}"`);
  }

  for (const record of records) {
    assertIpIsPermitted(record.address, allowPrivate);
  }
}

/**
 * Combines URL syntax validation and async DNS resolution SSRF verification.
 */
export async function assertSafeExternalUrlWithDns(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<URL> {
  const parsed = assertSafeExternalUrl(rawUrl);
  await assertSafeResolvedAddress(parsed, lookupFn);
  return parsed;
}
