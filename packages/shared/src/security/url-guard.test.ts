import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  UnsafeExternalUrlError,
  assertSafeExternalUrl,
  assertSafeExternalUrlWithDns,
} from './url-guard.js';

describe('assertSafeExternalUrl', () => {
  it('blocks cloud metadata endpoints, internal hostnames, and non-http protocols', () => {
    assert.throws(
      () => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'),
      UnsafeExternalUrlError,
    );
    assert.throws(
      () => assertSafeExternalUrl('http://metadata.google.internal/'),
      UnsafeExternalUrlError,
    );
    assert.throws(() => assertSafeExternalUrl('http://instance-data/latest/'), UnsafeExternalUrlError);
    assert.throws(() => assertSafeExternalUrl('http://localhost:8080/mcp'), UnsafeExternalUrlError);
    assert.throws(() => assertSafeExternalUrl('http://service.internal/api'), UnsafeExternalUrlError);
    assert.throws(() => assertSafeExternalUrl('http://printer.local/'), UnsafeExternalUrlError);
    assert.throws(() => assertSafeExternalUrl('file:///etc/passwd'), UnsafeExternalUrlError);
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
      assert.throws(
        () => assertSafeExternalUrl(url),
        UnsafeExternalUrlError,
        `Expected SSRF block for ${url}`,
      );
    }
  });

  it('allows public HTTPS URLs and public IPs and supports custom error factories', () => {
    const parsed = assertSafeExternalUrl('https://mcp.example.com/mcp');
    assert.equal(parsed.hostname, 'mcp.example.com');

    const publicIp = assertSafeExternalUrl('https://93.184.216.34/docs');
    assert.equal(publicIp.hostname, '93.184.216.34');

    class CustomHttpError extends Error {}
    assert.throws(
      () =>
        assertSafeExternalUrl('http://127.0.0.1/bad', {
          createError: (msg) => new CustomHttpError(msg),
        }),
      CustomHttpError,
    );
  });

  it('respects ALLOW_PRIVATE_NETWORK_CONNECTORS for private hosts while always blocking metadata', () => {
    const prev = process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS;
    try {
      process.env.ALLOW_PRIVATE_NETWORK_CONNECTORS = 'true';
      assert.equal(assertSafeExternalUrl('http://127.0.0.1:11434/v1').hostname, '127.0.0.1');
      assert.throws(
        () => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'),
        UnsafeExternalUrlError,
      );
      assert.throws(() => assertSafeExternalUrl('http://[fe80::1]/'), UnsafeExternalUrlError);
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
      UnsafeExternalUrlError,
    );

    await assert.rejects(
      () =>
        assertSafeExternalUrlWithDns('https://rebind-meta.example/mcp', async () => [
          { address: '169.254.169.254', family: 4 },
        ]),
      UnsafeExternalUrlError,
    );

    await assert.rejects(
      () =>
        assertSafeExternalUrlWithDns('https://rebind-v6.example/mcp', async () => [
          { address: 'fd00::10', family: 6 },
        ]),
      UnsafeExternalUrlError,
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

