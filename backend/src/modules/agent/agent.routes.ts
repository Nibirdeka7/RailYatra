import { Router } from 'express';
import { requireAuth, userRouteRateLimit, validate } from '../../shared/index.js';
import * as agentController from './agent.controller.js';
import {
  bookingEventsParamsSchema,
  chatRequestSchema,
  conversationIdParamsSchema,
} from './agent.schemas.js';

export const agentRouter = Router();

agentRouter.use(requireAuth);

agentRouter.post(
  '/',
  userRouteRateLimit({ max: 40, windowMs: 15 * 60 * 1000, keyPrefix: 'agent-chat' }),
  validate({ body: chatRequestSchema }),
  agentController.streamChat,
);

agentRouter.get(
  '/:conversationId',
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000, keyPrefix: 'agent-history' }),
  validate({ params: conversationIdParamsSchema }),
  agentController.getChatHistory,
);

export const bookingEventsRouter = Router();

bookingEventsRouter.get(
  '/:bookingId/events',
  requireAuth,
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-events' }),
  validate({ params: bookingEventsParamsSchema }),
  agentController.streamBookingEvents,
);
