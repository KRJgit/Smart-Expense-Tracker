// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '@/lib/security/encryption';
import { checkRateLimit, resetRateLimitsForTest } from '@/lib/security/rate-limit';

describe('Phase 2 Security & Auth Primitives', () => {
  beforeEach(() => {
    resetRateLimitsForTest();
    process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  it('encrypts and decrypts OAuth tokens using AES-256-GCM with unique IVs', () => {
    const token = 'ya29.a0AfH6SMC_secret_oauth_token';
    const enc1 = encryptSecret(token);
    const enc2 = encryptSecret(token);

    expect(enc1).not.toBe(token);
    expect(enc1).not.toBe(enc2);
    expect(decryptSecret(enc1)).toBe(token);
    expect(decryptSecret(enc2)).toBe(token);
  });

  it('rejects tampered ciphertexts', () => {
    const enc = encryptSecret('sensitive_refresh_token');
    const parts = enc.split(':');
    parts[2] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('enforces sliding-window rate limits per key', () => {
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit('user:1:ai', 3, 60_000).allowed).toBe(true);
    }
    const blocked = checkRateLimit('user:1:ai', 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(checkRateLimit('user:2:ai', 3, 60_000).allowed).toBe(true);
  });
});
