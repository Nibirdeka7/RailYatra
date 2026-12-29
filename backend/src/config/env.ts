import 'dotenv/config';
import { z } from 'zod/v4';

// AWS SDK v3 checks for the presence of AWS_BEARER_TOKEN_BEDROCK even when empty,
// which breaks SigV4 credential signing for Bedrock when .env has a blank placeholder.
if (
  typeof process.env['AWS_BEARER_TOKEN_BEDROCK'] === 'string' &&
  process.env['AWS_BEARER_TOKEN_BEDROCK'].trim() === ''
) {
  delete process.env['AWS_BEARER_TOKEN_BEDROCK'];
}

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.url().optional(),
);

const envSchema = z
  .object({
    // Server
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    // Database (Neon Postgres)
    DATABASE_URL: z.url({ error: 'DATABASE_URL must be a valid PostgreSQL connection URL' }),
    DIRECT_DATABASE_URL: z.url({
      error: 'DIRECT_DATABASE_URL must be a valid PostgreSQL connection URL',
    }),

    // Optional Redis
    REDIS_URL: optionalUrl,

    // CORS / Host Security
    ALLOWED_ORIGINS: z.string().default(''),
    ALLOWED_HOSTS: optionalNonEmptyString,
    FRONTEND_URL: z.url({ error: 'FRONTEND_URL must be a valid URL' }),

    // Authentication & JWT — no hardcoded fallback secrets
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, { error: 'JWT_ACCESS_SECRET must be at least 32 characters' }),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, { error: 'JWT_REFRESH_SECRET must be at least 32 characters' }),
    ACCESS_TOKEN_EXP: z.string().min(1).default('15m'),
    REFRESH_TOKEN_EXP: z.string().min(1).default('7d'),

    // OTP
    OTP_TTL: z.coerce.number().int().positive().default(300),
    OTP_HMAC_SECRET: z
      .string()
      .min(32, { error: 'OTP_HMAC_SECRET must be at least 32 characters' }),
    OTP_RATE_MAX_PER_HOUR: z.coerce.number().int().positive().default(5),
    OTP_MAX_VERIFY_ATTEMPTS: z.coerce.number().int().positive().default(5),

    // Google OAuth
    GOOGLE_CLIENT_ID: optionalNonEmptyString,

    // Email
    EMAIL_PROVIDER: z.enum(['console', 'sendgrid']).default('console'),
    SENDGRID_API_KEY: optionalNonEmptyString,
    MAIL_FROM: optionalNonEmptyString,

    // Payments
    PAYMENT_GATEWAY: z.enum(['razorpay', 'sandbox']).default('sandbox'),
    RAZORPAY_KEY_ID: optionalNonEmptyString,
    RAZORPAY_KEY_SECRET: optionalNonEmptyString,
    RAZORPAY_WEBHOOK_SECRET: optionalNonEmptyString,
    ALLOW_SANDBOX_PAYMENT: booleanString.default(false),

    // Eval / Testing
    ENABLE_EVAL_TOKEN_ROUTE: booleanString.default(false),

    // AWS Bedrock (LangGraph.js AI Agent)
    BEDROCK_AWS_REGION: optionalNonEmptyString,
    BEDROCK_MODEL_ID: optionalNonEmptyString,
    BEDROCK_INFERENCE_PROFILE_ARN: optionalNonEmptyString,
    AWS_ACCESS_KEY_ID: optionalNonEmptyString,
    AWS_SECRET_ACCESS_KEY: optionalNonEmptyString,
    AWS_BEARER_TOKEN_BEDROCK: optionalNonEmptyString,

    // Bookings & Worker
    BOOKING_TTL_SECONDS: z.coerce.number().int().positive().default(600),
    BOOKING_EXPIRY_CHECK_INTERVAL_MS: z.coerce.number().int().positive().default(30000),

    // MCP
    MCP_TOKEN_DEFAULT_TTL_DAYS: z.coerce.number().int().positive().default(30),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }

    if (data.EMAIL_PROVIDER === 'sendgrid') {
      if (!data.SENDGRID_API_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['SENDGRID_API_KEY'],
          message: 'SENDGRID_API_KEY is required when EMAIL_PROVIDER is "sendgrid"',
        });
      }
      if (!data.MAIL_FROM) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_FROM'],
          message: 'MAIL_FROM is required when EMAIL_PROVIDER is "sendgrid"',
        });
      }
    }

    if (data.PAYMENT_GATEWAY === 'razorpay') {
      if (!data.RAZORPAY_KEY_ID) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_ID'],
          message: 'RAZORPAY_KEY_ID is required when PAYMENT_GATEWAY is "razorpay"',
        });
      }
      if (!data.RAZORPAY_KEY_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_KEY_SECRET'],
          message: 'RAZORPAY_KEY_SECRET is required when PAYMENT_GATEWAY is "razorpay"',
        });
      }
      if (!data.RAZORPAY_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['RAZORPAY_WEBHOOK_SECRET'],
          message: 'RAZORPAY_WEBHOOK_SECRET is required when PAYMENT_GATEWAY is "razorpay"',
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (data.ALLOW_SANDBOX_PAYMENT) {
        ctx.addIssue({
          code: 'custom',
          path: ['ALLOW_SANDBOX_PAYMENT'],
          message: 'ALLOW_SANDBOX_PAYMENT must be false in production',
        });
      }
      if (data.PAYMENT_GATEWAY === 'sandbox') {
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_GATEWAY'],
          message: 'PAYMENT_GATEWAY cannot be "sandbox" in production',
        });
      }
      if (data.ENABLE_EVAL_TOKEN_ROUTE) {
        ctx.addIssue({
          code: 'custom',
          path: ['ENABLE_EVAL_TOKEN_ROUTE'],
          message: 'ENABLE_EVAL_TOKEN_ROUTE must be false in production',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formatted = z.prettifyError(result.error);
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  return result.data;
}

export const env: Env = validateEnv(process.env);
