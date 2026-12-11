import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { assertSafeExternalUrl } from './mcp-url-guard';

describe('assertSafeExternalUrl', () => {
  it('blocks cloud metadata endpoints and non-http protocols', () => {
    assert.throws(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('http://metadata.google.internal/'), BadRequestException);
    assert.throws(() => assertSafeExternalUrl('file:///etc/passwd'), BadRequestException);
  });

  it('allows valid HTTPS URLs', () => {
    const parsed = assertSafeExternalUrl('https://mcp.example.com/mcp');
    assert.equal(parsed.hostname, 'mcp.example.com');
  });
});

