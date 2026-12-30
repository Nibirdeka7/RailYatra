import { prisma } from '../../db/prisma.js';
import type { Prisma, User, UserRole } from '../../generated/prisma/client.js';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export const safeUserSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  emailVerified: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type SafeUser = Pick<
  User,
  'id' | 'firstName' | 'lastName' | 'email' | 'emailVerified' | 'role' | 'createdAt' | 'updatedAt'
>;

export interface OtpSessionMetadata {
  firstName: string;
  lastName: string;
  email: string;
  hashedPassword: string;
}

export async function findUserByEmail(email: string, db: DbClient = prisma) {
  return db.user.findUnique({ where: { email } });
}

export async function findSafeUserById(id: string, db: DbClient = prisma): Promise<SafeUser | null> {
  return db.user.findUnique({
    where: { id },
    select: safeUserSelect,
  });
}

export async function createUser(
  data: {
    firstName: string;
    lastName: string;
    email: string;
    password?: string | null;
    emailVerified: boolean;
    role?: UserRole;
  },
  db: DbClient = prisma,
): Promise<SafeUser> {
  return db.user.create({
    data,
    select: safeUserSelect,
  });
}

export async function updateUserById(
  id: string,
  data: { firstName?: string; lastName?: string },
  db: DbClient = prisma,
): Promise<SafeUser> {
  return db.user.update({
    where: { id },
    data,
    select: safeUserSelect,
  });
}

export async function countUserBookings(userId: string, db: DbClient = prisma): Promise<number> {
  return db.booking.count({ where: { userId } });
}

export async function deleteUserById(id: string, db: DbClient = prisma): Promise<void> {
  await db.user.delete({ where: { id } });
}

export async function findAuthProvider(
  provider: string,
  providerId: string,
  db: DbClient = prisma,
) {
  return db.authProvider.findUnique({
    where: { provider_providerId: { provider, providerId } },
    include: { user: true },
  });
}

export async function linkAuthProvider(
  data: { userId: string; provider: string; providerId: string },
  db: DbClient = prisma,
) {
  return db.authProvider.create({ data });
}

export async function countRecentOtpSessions(
  email: string,
  since: Date,
  db: DbClient = prisma,
): Promise<number> {
  return db.otpSession.count({
    where: {
      email,
      createdAt: { gte: since },
    },
  });
}

export async function createOtpSession(
  data: {
    email: string;
    hashedOtp: string;
    metadata: OtpSessionMetadata;
    expiresAt: Date;
  },
  db: DbClient = prisma,
) {
  return db.otpSession.create({
    data: {
      email: data.email,
      hashedOtp: data.hashedOtp,
      metadata: data.metadata as unknown as Prisma.InputJsonValue,
      expiresAt: data.expiresAt,
    },
  });
}

export async function findOtpSessionById(id: string, db: DbClient = prisma) {
  return db.otpSession.findUnique({ where: { id } });
}

export async function incrementOtpSessionAttempts(id: string, db: DbClient = prisma) {
  return db.otpSession.update({
    where: { id },
    data: { attempts: { increment: 1 } },
  });
}

export async function deleteOtpSessionById(id: string, db: DbClient = prisma): Promise<void> {
  await db.otpSession.deleteMany({ where: { id } });
}

export async function createRefreshTokenRecord(
  data: { userId: string; deviceId: string; tokenJti: string; expiresAt: Date },
  db: DbClient = prisma,
) {
  return db.refreshToken.create({ data });
}

export async function findRefreshTokenByJti(tokenJti: string, db: DbClient = prisma) {
  return db.refreshToken.findUnique({
    where: { tokenJti },
    include: { user: { select: { id: true, role: true } } },
  });
}

export async function revokeRefreshTokenByJti(tokenJti: string, db: DbClient = prisma) {
  return db.refreshToken.updateMany({
    where: { tokenJti, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeDeviceRefreshTokens(
  userId: string,
  deviceId: string,
  db: DbClient = prisma,
) {
  return db.refreshToken.updateMany({
    where: { userId, deviceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function enqueueJob(
  data: { type: string; payload: Prisma.InputJsonValue; correlationId?: string },
  db: DbClient = prisma,
) {
  return db.job.create({
    data: {
      type: data.type,
      payload: data.payload,
      ...(data.correlationId ? { correlationId: data.correlationId } : {}),
    },
  });
}

export async function createMcpTokenRecord(
  data: { userId: string; name: string; tokenHash: string; expiresAt: Date | null },
  db: DbClient = prisma,
) {
  return db.mcpToken.create({
    data,
    select: {
      id: true,
      name: true,
      expiresAt: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });
}

export async function createUserWithMcpToken(
  data: {
    firstName: string;
    lastName: string;
    email: string;
    emailVerified: boolean;
    role: UserRole;
    token: {
      name: string;
      tokenHash: string;
      expiresAt: Date | null;
    };
  },
  db: DbClient = prisma,
) {
  return db.user.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      emailVerified: data.emailVerified,
      role: data.role,
      mcpTokens: {
        create: {
          name: data.token.name,
          tokenHash: data.token.tokenHash,
          expiresAt: data.token.expiresAt,
        },
      },
    },
    select: {
      id: true,
      email: true,
      mcpTokens: {
        select: {
          id: true,
          expiresAt: true,
        },
        take: 1,
      },
    },
  });
}

export async function listMcpTokensForUser(userId: string, db: DbClient = prisma) {
  return db.mcpToken.findMany({
    where: { userId },
    select: {
      id: true,
      name: true,
      expiresAt: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function revokeMcpTokenForUser(
  tokenId: string,
  userId: string,
  db: DbClient = prisma,
) {
  return db.mcpToken.updateMany({
    where: {
      id: tokenId,
      userId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}
