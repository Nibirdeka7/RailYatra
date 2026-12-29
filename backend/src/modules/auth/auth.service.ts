import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { redisDel, redisGet, redisIncrWithExpiry, redisSet } from '../../config/redis.js';
import { prisma } from '../../db/prisma.js';
import { UserRole } from '../../generated/prisma/client.js';
import {
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../shared/errors.js';
import * as authRepo from './auth.repository.js';
import type {
  CreateMcpTokenInput,
  EvalTokenBody,
  LoginInput,
  SendOtpInput,
  UpdateProfileInput,
  VerifyOtpInput,
} from './auth.schemas.js';
import {
  computeOtpHmac,
  generateAccessToken,
  generateMcpPat,
  generateNumericOtp,
  generateRefreshToken,
  parseDurationToMs,
  verifyOtpHmac,
  verifyRefreshToken,
} from './auth.utils.js';

const USER_CACHE_TTL_SEC = 300;
const OTP_RATE_WINDOW_SEC = 3600;

function getRefreshTtlSec(): number {
  return Math.max(60, Math.ceil(parseDurationToMs(env.REFRESH_TOKEN_EXP) / 1000));
}

function toSafeUser(user: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}): authRepo.SafeUser {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function parseOtpMetadata(raw: unknown): authRepo.OtpSessionMetadata | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj['firstName'] !== 'string' ||
    typeof obj['lastName'] !== 'string' ||
    typeof obj['email'] !== 'string' ||
    typeof obj['hashedPassword'] !== 'string'
  ) {
    return null;
  }
  return {
    firstName: obj['firstName'],
    lastName: obj['lastName'],
    email: obj['email'],
    hashedPassword: obj['hashedPassword'],
  };
}

export async function sendOtp(
  input: SendOtpInput,
  correlationId?: string,
): Promise<{ otpSessionId: string }> {
  const existing = await authRepo.findUserByEmail(input.email);
  if (existing) {
    throw new ConflictError('User with this email already exists', ERROR_CODES.ACCOUNT_ALREADY_EXISTS);
  }

  const rateKey = `otp:rate:${input.email}`;
  const redisRate = await redisIncrWithExpiry(rateKey, OTP_RATE_WINDOW_SEC);
  if (redisRate !== null && redisRate > env.OTP_RATE_MAX_PER_HOUR) {
    throw new TooManyRequestsError(
      'Too many OTP requests. Please try again later.',
      OTP_RATE_WINDOW_SEC,
      ERROR_CODES.OTP_RATE_LIMITED,
    );
  }

  if (redisRate === null) {
    const oneHourAgo = new Date(Date.now() - OTP_RATE_WINDOW_SEC * 1000);
    const recentCount = await authRepo.countRecentOtpSessions(input.email, oneHourAgo);
    if (recentCount >= env.OTP_RATE_MAX_PER_HOUR) {
      throw new TooManyRequestsError(
        'Too many OTP requests. Please try again later.',
        OTP_RATE_WINDOW_SEC,
        ERROR_CODES.OTP_RATE_LIMITED,
      );
    }
  }

  const hashedPassword = await bcrypt.hash(input.password, 12);
  const otp = generateNumericOtp();
  const hashedOtp = computeOtpHmac(input.email, otp);
  const expiresAt = new Date(Date.now() + env.OTP_TTL * 1000);
  const metadata: authRepo.OtpSessionMetadata = {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    hashedPassword,
  };

  const session = await prisma.$transaction(async (tx) => {
    const createdSession = await authRepo.createOtpSession(
      {
        email: input.email,
        hashedOtp,
        metadata,
        expiresAt,
      },
      tx,
    );

    await authRepo.enqueueJob(
      {
        type: 'SEND_OTP_EMAIL',
        payload: {
          email: input.email,
          firstName: input.firstName,
          otp,
          ttlMinutes: Math.max(1, Math.ceil(env.OTP_TTL / 60)),
        },
        ...(correlationId ? { correlationId } : {}),
      },
      tx,
    );

    return createdSession;
  });

  // Optional Redis mirror for fast lookups when Redis is configured
  await redisSet(
    `otp:session:${session.id}`,
    JSON.stringify({ hashedOtp, metadata }),
    env.OTP_TTL,
  );

  logger.info({ email: input.email, correlationId }, 'OTP session created and email job queued');
  return { otpSessionId: session.id };
}

export async function verifyOtp(
  input: VerifyOtpInput,
  correlationId?: string,
): Promise<authRepo.SafeUser> {
  const session = await authRepo.findOtpSessionById(input.otpSessionId);
  if (!session) {
    throw new BadRequestError('Invalid or expired OTP', ERROR_CODES.OTP_INVALID);
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await authRepo.deleteOtpSessionById(session.id);
    await redisDel(`otp:session:${session.id}`);
    throw new BadRequestError('OTP session has expired', ERROR_CODES.OTP_EXPIRED);
  }

  if (session.attempts >= env.OTP_MAX_VERIFY_ATTEMPTS) {
    throw new TooManyRequestsError(
      'Maximum OTP verification attempts exceeded',
      env.OTP_TTL,
      ERROR_CODES.OTP_MAX_ATTEMPTS,
    );
  }

  const metadata = parseOtpMetadata(session.metadata);
  if (!metadata) {
    throw new BadRequestError('Invalid OTP session metadata', ERROR_CODES.OTP_INVALID);
  }

  const isValid = verifyOtpHmac(metadata.email, input.otp, session.hashedOtp);
  if (!isValid) {
    const updated = await authRepo.incrementOtpSessionAttempts(session.id);
    if (updated.attempts >= env.OTP_MAX_VERIFY_ATTEMPTS) {
      throw new TooManyRequestsError(
        'Maximum OTP verification attempts exceeded',
        env.OTP_TTL,
        ERROR_CODES.OTP_MAX_ATTEMPTS,
      );
    }
    throw new BadRequestError('Invalid OTP code', ERROR_CODES.OTP_INVALID);
  }

  const user = await prisma.$transaction(async (tx) => {
    const existing = await authRepo.findUserByEmail(metadata.email, tx);
    if (existing) {
      await authRepo.deleteOtpSessionById(session.id, tx);
      throw new ConflictError('User with this email already exists', ERROR_CODES.ACCOUNT_ALREADY_EXISTS);
    }

    const createdUser = await authRepo.createUser(
      {
        firstName: metadata.firstName,
        lastName: metadata.lastName,
        email: metadata.email,
        password: metadata.hashedPassword,
        emailVerified: true,
        role: UserRole.USER,
      },
      tx,
    );

    await authRepo.deleteOtpSessionById(session.id, tx);

    await authRepo.enqueueJob(
      {
        type: 'SEND_WELCOME_EMAIL',
        payload: {
          email: createdUser.email,
          firstName: createdUser.firstName,
        },
        ...(correlationId ? { correlationId } : {}),
      },
      tx,
    );

    return createdUser;
  });

  await redisDel(`otp:session:${session.id}`, `otp:rate:${metadata.email}`);
  logger.info({ userId: user.id, correlationId }, 'user verified via OTP and welcome job queued');
  return user;
}

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  user: authRepo.SafeUser;
}

async function issueSessionTokens(
  user: authRepo.SafeUser,
  deviceId: string,
): Promise<AuthSessionResult> {
  const accessToken = generateAccessToken(user.id, user.role);
  const refresh = generateRefreshToken(user.id);

  await authRepo.createRefreshTokenRecord({
    userId: user.id,
    deviceId,
    tokenJti: refresh.jti,
    expiresAt: refresh.expiresAt,
  });

  await Promise.all([
    redisSet(`refresh:${user.id}:${deviceId}`, refresh.jti, getRefreshTtlSec()),
    redisSet(`user:${user.id}`, JSON.stringify(user), USER_CACHE_TTL_SEC),
  ]);

  return {
    accessToken,
    refreshToken: refresh.token,
    user,
  };
}

export async function login(input: LoginInput, deviceId: string): Promise<AuthSessionResult> {
  const existingUser = await authRepo.findUserByEmail(input.email);
  if (!existingUser) {
    throw new UnauthorizedError('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
  }

  if (!existingUser.password) {
    throw new BadRequestError(
      'This account was created with Google. Please sign in with Google.',
      ERROR_CODES.OAUTH_ONLY_ACCOUNT,
    );
  }

  const passwordMatches = await bcrypt.compare(input.password, existingUser.password);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
  }

  return issueSessionTokens(toSafeUser(existingUser), deviceId);
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  deviceId: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const payload = verifyRefreshToken(rawRefreshToken);

  const stored = await authRepo.findRefreshTokenByJti(payload.jti);
  if (!stored || stored.userId !== payload.id || stored.deviceId !== deviceId) {
    throw new ForbiddenError('Session expired. Please log in again.', ERROR_CODES.TOKEN_INVALID);
  }

  if (stored.revokedAt !== null) {
    // Reuse detected — revoke every active token for this user & device.
    await authRepo.revokeDeviceRefreshTokens(payload.id, deviceId);
    await redisDel(`refresh:${payload.id}:${deviceId}`);
    logger.warn({ userId: payload.id, deviceId }, 'refresh token reuse detected; device session revoked');
    throw new ForbiddenError('Refresh token reused. Please log in again.', ERROR_CODES.FORBIDDEN);
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    await authRepo.revokeRefreshTokenByJti(payload.jti);
    await redisDel(`refresh:${payload.id}:${deviceId}`);
    throw new ForbiddenError('Session expired. Please log in again.', ERROR_CODES.TOKEN_EXPIRED);
  }

  const cachedJti = await redisGet(`refresh:${payload.id}:${deviceId}`);
  if (cachedJti && cachedJti !== payload.jti) {
    await authRepo.revokeDeviceRefreshTokens(payload.id, deviceId);
    await redisDel(`refresh:${payload.id}:${deviceId}`);
    logger.warn({ userId: payload.id, deviceId }, 'refresh token mismatch vs Redis; device session revoked');
    throw new ForbiddenError('Refresh token reused. Please log in again.', ERROR_CODES.FORBIDDEN);
  }

  const newAccessToken = generateAccessToken(stored.user.id, stored.user.role);
  const newRefresh = generateRefreshToken(stored.user.id);

  await prisma.$transaction(async (tx) => {
    await authRepo.revokeRefreshTokenByJti(payload.jti, tx);
    await authRepo.createRefreshTokenRecord(
      {
        userId: stored.user.id,
        deviceId,
        tokenJti: newRefresh.jti,
        expiresAt: newRefresh.expiresAt,
      },
      tx,
    );
  });

  await redisSet(`refresh:${stored.user.id}:${deviceId}`, newRefresh.jti, getRefreshTtlSec());
  return { accessToken: newAccessToken, refreshToken: newRefresh.token };
}

export async function logout(
  rawRefreshToken: string | undefined,
  userId: string | undefined,
  deviceId: string,
): Promise<void> {
  if (rawRefreshToken) {
    try {
      const payload = verifyRefreshToken(rawRefreshToken);
      await authRepo.revokeRefreshTokenByJti(payload.jti);
      await redisDel(`refresh:${payload.id}:${deviceId}`);
    } catch {
      // Best-effort revocation even if token is expired or invalid
    }
  }

  if (userId) {
    await authRepo.revokeDeviceRefreshTokens(userId, deviceId);
    await redisDel(`refresh:${userId}:${deviceId}`);
  }
}

export async function verifyGoogleAuth(
  idToken: string,
  deviceId: string,
): Promise<AuthSessionResult> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new ServiceUnavailableError(
      'Google OAuth is not configured on this server',
      ERROR_CODES.SERVICE_UNAVAILABLE,
    );
  }

  const client = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: env.GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload.email) {
    throw new UnauthorizedError('Invalid Google token payload', ERROR_CODES.TOKEN_INVALID);
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const firstName = payload.given_name?.trim() || normalizedEmail.split('@')[0] || 'User';
  const lastName = payload.family_name?.trim() || '';

  const user = await prisma.$transaction(async (tx) => {
    const existingProvider = await authRepo.findAuthProvider('google', payload.sub, tx);
    if (existingProvider) {
      return toSafeUser(existingProvider.user);
    }

    const existingUser = await authRepo.findUserByEmail(normalizedEmail, tx);
    if (existingUser) {
      await authRepo.linkAuthProvider(
        {
          userId: existingUser.id,
          provider: 'google',
          providerId: payload.sub,
        },
        tx,
      );
      return toSafeUser(existingUser);
    }

    const created = await authRepo.createUser(
      {
        email: normalizedEmail,
        firstName,
        lastName,
        emailVerified: payload.email_verified ?? false,
        role: UserRole.USER,
      },
      tx,
    );

    await authRepo.linkAuthProvider(
      {
        userId: created.id,
        provider: 'google',
        providerId: payload.sub,
      },
      tx,
    );

    return created;
  });

  return issueSessionTokens(user, deviceId);
}

export async function getProfile(userId: string): Promise<authRepo.SafeUser> {
  const cached = await redisGet(`user:${userId}`);
  if (cached) {
    try {
      return JSON.parse(cached) as authRepo.SafeUser;
    } catch {
      await redisDel(`user:${userId}`);
    }
  }

  const user = await authRepo.findSafeUserById(userId);
  if (!user) {
    throw new NotFoundError('User not found', ERROR_CODES.NOT_FOUND);
  }

  await redisSet(`user:${userId}`, JSON.stringify(user), USER_CACHE_TTL_SEC);
  return user;
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<authRepo.SafeUser> {
  const existing = await authRepo.findSafeUserById(userId);
  if (!existing) {
    throw new NotFoundError('User not found', ERROR_CODES.NOT_FOUND);
  }

  const updated = await authRepo.updateUserById(userId, {
    ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
    ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
  });

  await redisSet(`user:${userId}`, JSON.stringify(updated), USER_CACHE_TTL_SEC);
  return updated;
}

export async function deleteProfile(userId: string): Promise<void> {
  const existing = await authRepo.findSafeUserById(userId);
  if (!existing) {
    throw new NotFoundError('User not found', ERROR_CODES.NOT_FOUND);
  }

  const bookingCount = await authRepo.countUserBookings(userId);
  if (bookingCount > 0) {
    throw new ConflictError(
      'Cannot delete account while booking history exists. Cancel active bookings or contact support.',
      ERROR_CODES.CONFLICT,
    );
  }

  await authRepo.deleteUserById(userId);
  await redisDel(`user:${userId}`);
}

export async function createMcpToken(userId: string, input: CreateMcpTokenInput) {
  const ttlDays = input.expiresInDays ?? env.MCP_TOKEN_DEFAULT_TTL_DAYS;
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const { rawToken, tokenHash } = generateMcpPat();

  const record = await authRepo.createMcpTokenRecord({
    userId,
    name: input.name,
    tokenHash,
    expiresAt,
  });

  return {
    ...record,
    token: rawToken,
  };
}

export async function listMcpTokens(userId: string) {
  return authRepo.listMcpTokensForUser(userId);
}

export async function revokeMcpToken(userId: string, tokenId: string): Promise<void> {
  const result = await authRepo.revokeMcpTokenForUser(tokenId, userId);
  if (result.count === 0) {
    throw new NotFoundError('MCP token not found or already revoked', ERROR_CODES.NOT_FOUND);
  }
}

export async function createEvalSyntheticUserToken(input?: EvalTokenBody) {
  if (!env.ENABLE_EVAL_TOKEN_ROUTE || env.NODE_ENV === 'production') {
    throw new NotFoundError('Route not found', ERROR_CODES.NOT_FOUND);
  }

  const syntheticId = randomUUID();
  const email = `eval+${syntheticId}@rail-genie.local`;
  const ttlDays = input?.expiresInDays ?? 1;
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const { rawToken, tokenHash } = generateMcpPat();

  const result = await prisma.$transaction(async (tx) => {
    const user = await authRepo.createUser(
      {
        firstName: 'Eval',
        lastName: 'Synthetic',
        email,
        emailVerified: true,
        role: UserRole.USER,
      },
      tx,
    );

    const tokenRecord = await authRepo.createMcpTokenRecord(
      {
        userId: user.id,
        name: input?.name ?? `eval-${syntheticId.slice(0, 8)}`,
        tokenHash,
        expiresAt,
      },
      tx,
    );

    return { user, tokenRecord };
  });

  return {
    userId: result.user.id,
    email: result.user.email,
    tokenId: result.tokenRecord.id,
    expiresAt: result.tokenRecord.expiresAt,
    token: rawToken,
  };
}
