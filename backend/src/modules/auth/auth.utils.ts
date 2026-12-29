import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.js';
import type { UserRole } from '../../generated/prisma/client.js';
import { ERROR_CODES, UnauthorizedError } from '../../shared/errors.js';
import { hashMcpToken, MCP_PAT_PREFIX } from '../../shared/middleware/auth.middleware.js';

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Unsupported duration format: "${duration}"`);
  }

  const amount = Number(match[1]);
  const unit = match[2];

  switch (unit) {
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      throw new Error(`Unsupported duration unit: "${unit}"`);
  }
}

export function getDeviceFingerprint(req: Request): string {
  const userAgent = req.headers['user-agent'] ?? '';
  const ip = req.ip ?? req.socket.remoteAddress ?? '';
  const accept = req.headers['accept'] ?? '';

  return createHash('sha256').update(`${userAgent}|${ip}|${accept}`).digest('hex').slice(0, 16);
}

export function generateNumericOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}

export function computeOtpHmac(email: string, otp: string, secret: string = env.OTP_HMAC_SECRET): string {
  return createHmac('sha256', secret)
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest('hex');
}

export function verifyOtpHmac(
  email: string,
  otp: string,
  storedHexHash: string,
  secret: string = env.OTP_HMAC_SECRET,
): boolean {
  const candidateHex = computeOtpHmac(email, otp, secret);
  if (candidateHex.length !== storedHexHash.length) {
    return false;
  }
  try {
    const candidateBuf = Buffer.from(candidateHex, 'hex');
    const storedBuf = Buffer.from(storedHexHash, 'hex');
    if (candidateBuf.length !== storedBuf.length) {
      return false;
    }
    return timingSafeEqual(candidateBuf, storedBuf);
  } catch {
    return false;
  }
}

export function generateAccessToken(userId: string, role: UserRole): string {
  const options: SignOptions = {
    expiresIn: env.ACCESS_TOKEN_EXP as SignOptions['expiresIn'],
  };
  return jwt.sign({ id: userId, role }, env.JWT_ACCESS_SECRET, options);
}

export interface GeneratedRefreshToken {
  token: string;
  jti: string;
  expiresAt: Date;
}

export function generateRefreshToken(userId: string): GeneratedRefreshToken {
  const jti = randomUUID();
  const options: SignOptions = {
    expiresIn: env.REFRESH_TOKEN_EXP as SignOptions['expiresIn'],
  };
  const token = jwt.sign({ id: userId, jti }, env.JWT_REFRESH_SECRET, options);
  const expiresAt = new Date(Date.now() + parseDurationToMs(env.REFRESH_TOKEN_EXP));
  return { token, jti, expiresAt };
}

export interface VerifiedRefreshPayload {
  id: string;
  jti: string;
}

export function verifyRefreshToken(rawToken: string): VerifiedRefreshPayload {
  try {
    const decoded = jwt.verify(rawToken, env.JWT_REFRESH_SECRET) as jwt.JwtPayload;
    if (typeof decoded['id'] !== 'string' || typeof decoded['jti'] !== 'string') {
      throw new UnauthorizedError('Invalid refresh token payload', ERROR_CODES.TOKEN_INVALID);
    }
    return {
      id: decoded['id'],
      jti: decoded['jti'],
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Refresh token expired', ERROR_CODES.TOKEN_EXPIRED);
    }
    if (err instanceof Error && err.name === 'JsonWebTokenError') {
      throw new UnauthorizedError('Invalid refresh token', ERROR_CODES.TOKEN_INVALID);
    }
    throw err;
  }
}

export function generateMcpPat(): { rawToken: string; tokenHash: string } {
  const rawToken = `${MCP_PAT_PREFIX}${randomBytes(32).toString('base64url')}`;
  return {
    rawToken,
    tokenHash: hashMcpToken(rawToken),
  };
}
