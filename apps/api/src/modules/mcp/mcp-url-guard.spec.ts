import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { assertSafeExternalUrl, assertSafeExternalUrlWithDns } from './mcp-url-guard';

describe('assertSafeExternalUrl', () => {
  it('blocks cloud metadata endpoints, internal hostnames, and non-http protocols', () => {
    assert.throws(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://metadata.google.internal/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://instance-data/latest/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://localhost:8080/mcp'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://service.internal/api'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://printer.local/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('file:///etc/passwd'), BadRequestException);
  });

  it('blocks private IPv4 CIDRs, CGNAT, and private/loopback IPv6 ranges', () => {
    const blockedUrls = [
      'http://127.0.0.1:4000/',
      'http://10.0.5.12/admin',
      'http://172.16.0.1/',
      'http://172.31.255.254/',
      'http://192.168.1.1/',
      'http://100.64.0.5/',
      'http://0.0.0.0/',
      'http://[::1]:8000/',
      'http://[fc00::1]/',
      'http://[fd12:3456::1]/',
      'http://[fe80::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:169.254.169.254]/',
    ];

    for (const url of blockedUrls) {
      assert.throws(() => assertSafeExternalUrl(url), BadRequestException, `Expected SSRF block for ${url}`);
    }
  });

  it('allows public HTTPS URLs and public IPs', () => {
    const parsed = assertSafeExternalUrl('https://mcp.example.com/mcp');
    assert.equal(parsed.hostname, 'mcp.example.com');

    const publicIp = assertSafeExternalUrl('https://93.184.216.34/docs');
    assert.equal(publicIp.hostname, '93.184.216.34');
  });

  it('respects ALLOW_PRIVATE_NETWORK_CONNECTORS for private hosts while always blocking metadata', () => {
    const prev = process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS;
    try {
      process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS = 'true';
      assert.equal(assertSafeExternalUrl('http://127.0.0.1:11434/v1').hostname, '127.0.0.1');
      assert.throws(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), BadRequestException);
      assert.throws(() => assertSafeExternalUrl('http://[fe80::1]/'), BadRequestException);
    } finally {
      if (prev === undefined) {
        delete process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS;
      } else {
        process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS = prev;
      }
    }
  });
});

describe('assertSafeExternalUrlWithDns', () => {
  it('blocks DNS rebinding responses pointing to private or metadata IPs', async () => {
    await assert.rejects(
      () =>
        assertSafeExternalUrlWithDns('https://rebind.attacker.example/mcp', async () => [
          { address: '127.0.0.1', family: 4 },
        ]),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        assertSafeExternalUrlWithDns('https://rebind-meta.example/mcp', async () => [
          { address: '169.254.169.254', family: 4 },
        ]),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        assertSafeExternalUrlWithDns('https://rebind-v6.example/mcp', async () => [
          { address: 'fd00::10', family: 6 },
        ]),
      BadRequestException,
    );
  });

  it('allows URLs whose DNS resolves strictly to public IP addresses', async () => {
    const resolved = await assertSafeExternalUrlWithDns(
      'https://mcp.example.com/sse',
      async () => [{ address: '93.184.216.34', family: 4 }],
    );
    assert.equal(resolved.hostname, 'mcp.example.com');
  });
});
