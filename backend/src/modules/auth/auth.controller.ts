import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env.js';
import {
  asyncHandler,
  BadRequestError,
  ERROR_CODES,
  getValidatedBody,
  getValidatedParams,
  isProduction,
  UnauthorizedError,
} from '../../shared/index.js';
import type {
  CreateMcpTokenInput,
  EvalTokenBody,
  GoogleAuthInput,
  LoginInput,
  LogoutInput,
  McpTokenIdParams,
  RefreshInput,
  SendOtpInput,
  UpdateProfileInput,
  VerifyOtpInput,
} from './auth.schemas.js';
import * as authService from './auth.service.js';
import { getDeviceFingerprint, parseDurationToMs } from './auth.utils.js';

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  };
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie('accessToken', accessToken, {
    ...baseCookieOptions(),
    maxAge: parseDurationToMs(env.ACCESS_TOKEN_EXP),
  });
  res.cookie('refreshToken', refreshToken, {
    ...baseCookieOptions(),
    maxAge: parseDurationToMs(env.REFRESH_TOKEN_EXP),
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie('accessToken', baseCookieOptions());
  res.clearCookie('refreshToken', baseCookieOptions());
}

function getAuthenticatedUserId(req: Request): string {
  if (!req.user?.id) {
    throw new UnauthorizedError('Authentication required', ERROR_CODES.UNAUTHORIZED);
  }
  return req.user.id;
}

function getRefreshTokenFromRequest(req: Request, bodyToken?: string): string | undefined {
  if (bodyToken) {
    return bodyToken;
  }
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.['refreshToken'];
  return typeof cookieToken === 'string' && cookieToken.length > 0 ? cookieToken : undefined;
}

export const sendOtp = asyncHandler(async (req, res) => {
  const body = getValidatedBody<SendOtpInput>(req);
  const result = await authService.sendOtp(body, req.correlationId);

  res.status(200).json({
    success: true,
    message: 'OTP sent successfully',
    data: result,
  });
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const body = getValidatedBody<VerifyOtpInput>(req);
  const user = await authService.verifyOtp(body, req.correlationId);

  res.status(201).json({
    success: true,
    message: 'Email verified and account created',
    data: { user },
  });
});

export const login = asyncHandler(async (req, res) => {
  const body = getValidatedBody<LoginInput>(req);
  const deviceId = getDeviceFingerprint(req);
  const session = await authService.login(body, deviceId);

  setAuthCookies(res, session.accessToken, session.refreshToken);

  res.status(200).json({
    success: true,
    message: 'Logged in successfully',
    data: session,
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const body = getValidatedBody<RefreshInput>(req);
  const rawToken = getRefreshTokenFromRequest(req, body.refreshToken);
  if (!rawToken) {
    throw new BadRequestError('Refresh token is required', ERROR_CODES.TOKEN_INVALID);
  }

  const deviceId = getDeviceFingerprint(req);
  const tokens = await authService.rotateRefreshToken(rawToken, deviceId);

  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

  res.status(200).json({
    success: true,
    message: 'Token refreshed',
    data: tokens,
  });
});

export const logout = asyncHandler(async (req, res) => {
  const body = getValidatedBody<LogoutInput>(req);
  const rawToken = getRefreshTokenFromRequest(req, body.refreshToken);
  const deviceId = getDeviceFingerprint(req);

  await authService.logout(rawToken, req.user?.id, deviceId);
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
});

export const googleAuth = asyncHandler(async (req, res) => {
  const body = getValidatedBody<GoogleAuthInput>(req);
  const deviceId = getDeviceFingerprint(req);
  const session = await authService.verifyGoogleAuth(body.idToken, deviceId);

  setAuthCookies(res, session.accessToken, session.refreshToken);

  res.status(200).json({
    success: true,
    message: 'Google authentication successful',
    data: session,
  });
});

export const getProfile = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const user = await authService.getProfile(userId);

  res.status(200).json({
    success: true,
    message: 'Fetched user details',
    data: { user },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const body = getValidatedBody<UpdateProfileInput>(req);
  const user = await authService.updateProfile(userId, body);

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: { user },
  });
});

export const deleteProfile = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await authService.deleteProfile(userId);
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Account deleted successfully',
  });
});

export const createMcpToken = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const body = getValidatedBody<CreateMcpTokenInput>(req);
  const token = await authService.createMcpToken(userId, body);

  res.status(201).json({
    success: true,
    message: 'MCP token created. Save it now — it will not be shown again.',
    data: token,
  });
});

export const listMcpTokens = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const tokens = await authService.listMcpTokens(userId);

  res.status(200).json({
    success: true,
    data: tokens,
  });
});

export const revokeMcpToken = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { id } = getValidatedParams<McpTokenIdParams>(req);
  await authService.revokeMcpToken(userId, id);

  res.status(200).json({
    success: true,
    message: 'MCP token revoked',
  });
});

export const createEvalToken = asyncHandler(async (req, res) => {
  const body = getValidatedBody<EvalTokenBody>(req);
  const result = await authService.createEvalSyntheticUserToken(body);

  res.status(201).json({
    success: true,
    data: result,
  });
});
