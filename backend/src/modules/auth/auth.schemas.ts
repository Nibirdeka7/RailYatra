import { z } from 'zod/v4';

export const sendOtpSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z
    .string()
    .min(8, { error: 'Password must be at least 8 characters' })
    .max(128, { error: 'Password must be at most 128 characters' }),
});

export const verifyOtpSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, { error: 'OTP must be a 6-digit code' }),
  otpSessionId: z.uuid({ error: 'Invalid otpSessionId' }),
});

export const loginSchema = z.object({
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const googleAuthSchema = z.object({
  idToken: z.string().trim().min(1),
});

export const updateProfileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
  })
  .refine((data) => data.firstName !== undefined || data.lastName !== undefined, {
    message: 'At least one field (firstName or lastName) must be provided',
  });

export const createMcpTokenSchema = z.object({
  name: z.string().trim().min(1).max(100),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
});

export const mcpTokenIdParamsSchema = z.object({
  id: z.uuid({ error: 'Invalid token id' }),
});

export const evalTokenBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    expiresInDays: z.coerce.number().int().min(1).max(30).optional(),
  })
  .optional();

export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateMcpTokenInput = z.infer<typeof createMcpTokenSchema>;
export type McpTokenIdParams = z.infer<typeof mcpTokenIdParamsSchema>;
export type EvalTokenBody = z.infer<typeof evalTokenBodySchema>;
