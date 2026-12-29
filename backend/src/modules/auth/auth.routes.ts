import { Router } from 'express';
import {
  ipRateLimit,
  requireAuth,
  userRouteRateLimit,
  validate,
} from '../../shared/index.js';
import * as authController from './auth.controller.js';
import {
  createMcpTokenSchema,
  evalTokenBodySchema,
  googleAuthSchema,
  loginSchema,
  logoutSchema,
  mcpTokenIdParamsSchema,
  refreshSchema,
  sendOtpSchema,
  updateProfileSchema,
  verifyOtpSchema,
} from './auth.schemas.js';

export const authRouter = Router();

// Public auth endpoints (IP-keyed rate limits)
authRouter.post(
  '/auth/send-otp',
  ipRateLimit({ max: 10, windowMs: 60 * 60 * 1000, keyPrefix: 'auth-otp' }),
  validate({ body: sendOtpSchema }),
  authController.sendOtp,
);

authRouter.post(
  '/auth/verify-otp',
  ipRateLimit({ max: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-verify' }),
  validate({ body: verifyOtpSchema }),
  authController.verifyOtp,
);

authRouter.post(
  '/auth/login',
  ipRateLimit({ max: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-login' }),
  validate({ body: loginSchema }),
  authController.login,
);

authRouter.post(
  '/auth/refresh',
  ipRateLimit({ max: 30, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-refresh' }),
  validate({ body: refreshSchema }),
  authController.refresh,
);

authRouter.post(
  '/auth/logout',
  ipRateLimit({ max: 30, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-logout' }),
  validate({ body: logoutSchema }),
  authController.logout,
);

authRouter.post(
  '/auth/google-auth',
  ipRateLimit({ max: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-google' }),
  validate({ body: googleAuthSchema }),
  authController.googleAuth,
);

// Authenticated user & MCP token endpoints ((userId, route) rate limits)
authRouter.get(
  '/user/profile',
  requireAuth,
  userRouteRateLimit({ max: 120, windowMs: 15 * 60 * 1000 }),
  authController.getProfile,
);

authRouter.patch(
  '/user/profile',
  requireAuth,
  userRouteRateLimit({ max: 30, windowMs: 15 * 60 * 1000 }),
  validate({ body: updateProfileSchema }),
  authController.updateProfile,
);

authRouter.delete(
  '/user/profile',
  requireAuth,
  userRouteRateLimit({ max: 10, windowMs: 60 * 60 * 1000 }),
  authController.deleteProfile,
);

authRouter.post(
  '/user/mcp-tokens',
  requireAuth,
  userRouteRateLimit({ max: 20, windowMs: 60 * 60 * 1000 }),
  validate({ body: createMcpTokenSchema }),
  authController.createMcpToken,
);

authRouter.get(
  '/user/mcp-tokens',
  requireAuth,
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000 }),
  authController.listMcpTokens,
);

authRouter.delete(
  '/user/mcp-tokens/:id',
  requireAuth,
  userRouteRateLimit({ max: 30, windowMs: 15 * 60 * 1000 }),
  validate({ params: mcpTokenIdParamsSchema }),
  authController.revokeMcpToken,
);

export const evalTokenRouter = Router();

evalTokenRouter.post(
  '/token',
  validate({ body: evalTokenBodySchema }),
  authController.createEvalToken,
);
