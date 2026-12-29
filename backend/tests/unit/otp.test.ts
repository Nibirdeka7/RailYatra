import { describe, expect, it } from 'vitest';
import {
  computeOtpHmac,
  generateNumericOtp,
  verifyOtpHmac,
} from '../../src/modules/auth/auth.utils.js';

describe('OTP HMAC verification', () => {
  const secret = 'unit-test-otp-hmac-secret-value-123456';

  it('generates 6-digit numeric OTP strings', () => {
    for (let i = 0; i < 20; i++) {
      const otp = generateNumericOtp();
      expect(otp).toMatch(/^\d{6}$/);
    }
  });

  it('verifies matching HMAC-SHA256 OTP case-insensitively on email', () => {
    const otp = '482910';
    const hash = computeOtpHmac('User@Example.COM', otp, secret);

    expect(verifyOtpHmac('user@example.com', otp, hash, secret)).toBe(true);
    expect(verifyOtpHmac('  USER@example.com  ', otp, hash, secret)).toBe(true);
  });

  it('rejects wrong OTP, wrong email, wrong secret, or malformed hash', () => {
    const hash = computeOtpHmac('alice@example.com', '123456', secret);

    expect(verifyOtpHmac('alice@example.com', '654321', hash, secret)).toBe(false);
    expect(verifyOtpHmac('bob@example.com', '123456', hash, secret)).toBe(false);
    expect(verifyOtpHmac('alice@example.com', '123456', hash, 'different-secret-value-12345678')).toBe(
      false,
    );
    expect(verifyOtpHmac('alice@example.com', '123456', 'short', secret)).toBe(false);
    expect(verifyOtpHmac('alice@example.com', '123456', 'z'.repeat(64), secret)).toBe(false);
  });
});
