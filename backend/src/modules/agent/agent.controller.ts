import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { prisma } from '../../db/prisma.js';
import {
  asyncHandler,
  ERROR_CODES,
  getValidatedBody,
  getValidatedParams,
  UnauthorizedError,
} from '../../shared/index.js';
import * as bookingService from '../booking/booking.service.js';
import { bookingEvents } from '../booking/bookingEvents.js';
import type {
  BookingEventsParams,
  ChatRequestInput,
  ConversationIdParams,
} from './agent.schemas.js';
import { getConversationHistory, runAgentTurn } from './agent.service.js';
import { createAgentMcpSession } from './mcp/mcpClient.js';
import { mapBookingUpdatedEvent, mapDoneEvent, mapErrorEvent } from './streaming/eventMapper.js';
import { initSseResponse, startSseKeepAlive, writeSseEvent } from './streaming/sse.js';

function extractBearerOrCookieToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.['accessToken'];
  return typeof cookieToken === 'string' ? cookieToken : '';
}

function getAuthenticatedUserId(req: Request): string {
  if (!req.user?.id) {
    throw new UnauthorizedError('Authentication required', ERROR_CODES.UNAUTHORIZED);
  }
  return req.user.id;
}

export const streamChat = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const body = getValidatedBody<ChatRequestInput>(req);
  const conversationId = body.conversationId ?? randomUUID();

  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, email: true },
  });
  if (!userRecord) {
    throw new UnauthorizedError('User account not found', ERROR_CODES.UNAUTHORIZED);
  }

  initSseResponse(res);
  writeSseEvent(res, 'session', { conversationId });

  const abortController = new AbortController();
  const stopKeepAlive = startSseKeepAlive(res);

  const onDisconnect = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', onDisconnect);

  let mcpSession: Awaited<ReturnType<typeof createAgentMcpSession>> | null = null;
  try {
    mcpSession = await createAgentMcpSession({
      userId: userRecord.id,
      role: userRecord.role,
      email: userRecord.email,
      authType: req.user?.authType ?? 'jwt',
      bearerToken: extractBearerOrCookieToken(req),
      correlationId: req.correlationId,
    });

    const result = await runAgentTurn({
      conversationId,
      userContext: {
        userId: userRecord.id,
        role: userRecord.role,
        email: userRecord.email,
        authType: req.user?.authType ?? 'jwt',
      },
      userMessage: body.message,
      mcpSession,
      signal: abortController.signal,
      correlationId: req.correlationId,
      events: {
        onEvent: (event, data) => {
          writeSseEvent(res, event, data);
        },
      },
    });

    const doneEvt = mapDoneEvent({
      conversationId: result.conversationId,
      reply: result.reply,
      toolSteps: result.toolSteps,
    });
    writeSseEvent(res, doneEvt.event, doneEvt.data);
  } catch (err) {
    if (!abortController.signal.aborted) {
      const errorEvt = mapErrorEvent(
        ERROR_CODES.AGENT_ERROR,
        err instanceof Error ? err.message : 'Agent execution failed',
      );
      writeSseEvent(res, errorEvt.event, errorEvt.data);
    }
  } finally {
    res.off('close', onDisconnect);
    stopKeepAlive();
    if (mcpSession) {
      await mcpSession.close().catch(() => undefined);
    }
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
});

export const getChatHistory = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { conversationId } = getValidatedParams<ConversationIdParams>(req);
  const history = await getConversationHistory(conversationId, userId);

  res.status(200).json({
    success: true,
    data: history,
  });
});

export const streamBookingEvents = asyncHandler(async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { bookingId } = getValidatedParams<BookingEventsParams>(req);

  const initialBooking = await bookingService.getBooking(bookingId, userId);

  initSseResponse(res);
  const initialEvt = mapBookingUpdatedEvent({
    bookingId: initialBooking.id,
    pnr: initialBooking.pnr,
    status: initialBooking.status,
    lockExpiresInSeconds: initialBooking.lockExpiresInSeconds,
    timestamp: new Date().toISOString(),
  });
  writeSseEvent(res, initialEvt.event, initialEvt.data);

  const unsubscribe = bookingEvents.subscribeBooking(bookingId, (event) => {
    if (event.userId !== userId) {
      return;
    }
    const evt = mapBookingUpdatedEvent({ ...event });
    writeSseEvent(res, evt.event, evt.data);
  });

  const stopKeepAlive = startSseKeepAlive(res);

  res.on('close', () => {
    stopKeepAlive();
    unsubscribe();
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  });
});
