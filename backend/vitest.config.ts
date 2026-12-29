import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/rail_genie_test',
      DIRECT_DATABASE_URL: 'postgresql://test:test@localhost:5432/rail_genie_test',
      FRONTEND_URL: 'http://localhost:5173',
      ALLOWED_ORIGINS: 'http://localhost:5173',
      JWT_ACCESS_SECRET: 'test-jwt-access-secret-at-least-32-characters-long',
      JWT_REFRESH_SECRET: 'test-jwt-refresh-secret-at-least-32-characters-long',
      OTP_HMAC_SECRET: 'test-otp-hmac-secret-at-least-32-characters-long',
      PAYMENT_GATEWAY: 'sandbox',
      EMAIL_PROVIDER: 'console',
      ALLOW_SANDBOX_PAYMENT: 'false',
      ENABLE_EVAL_TOKEN_ROUTE: 'false',
    },
  },
});
