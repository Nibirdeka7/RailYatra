import type { BaseMessage } from '@langchain/core/messages';
import { Annotation, messagesStateReducer } from '@langchain/langgraph';
import type { AuthType, AuthUserRole } from '../../../types/express.js';

export interface AgentToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AgentUserContext {
  userId: string;
  role?: AuthUserRole;
  email?: string;
  authType?: AuthType;
}

export interface ActiveConfirmationRecord {
  confirmationId: string;
  expiresAt: string;
  used: boolean;
  scheduleId: string;
  fromStationId: string;
  toStationId: string;
  seatIds: string[];
  passengers: Array<{ name: string; age: number; gender: string }>;
  totalAmount: string;
}

export interface PendingPaymentArtifact {
  bookingId: string;
  pnr: string;
  amount: string;
  currency: string;
  lockExpiresAt: string;
  razorpayOrderId: string | null;
  paymentLinkUrl: string | null;
  webUrl: string | null;
  sandboxMode: boolean;
}

export interface GateBlockedTrace {
  call: AgentToolCall;
  code: string;
  reason: string;
  recovery: string;
}

export interface NormalizedMcpToolResult {
  isError: boolean;
  text: string;
  structuredContent?: Record<string, unknown>;
}

export interface ToolExecutionTrace {
  call: AgentToolCall;
  result: NormalizedMcpToolResult;
  latencyMs: number;
  sanitizedFlag: boolean;
  blocked: boolean;
  errorCode?: string;
}

export interface SegmentBounds {
  fromSeq: number;
  toSeq: number;
}

export const MAX_CACHED_SEGMENTS = 20;

function mergeSegmentBounds(
  prev: Record<string, SegmentBounds>,
  next: Record<string, SegmentBounds>,
): Record<string, SegmentBounds> {
  if (Object.keys(next).length === 0) {
    return prev;
  }
  const merged: Record<string, SegmentBounds> = { ...prev, ...next };
  const keys = Object.keys(merged);
  if (keys.length <= MAX_CACHED_SEGMENTS) {
    return merged;
  }
  const trimmed: Record<string, SegmentBounds> = {};
  for (const key of keys.slice(-MAX_CACHED_SEGMENTS)) {
    const val = merged[key];
    if (val) {
      trimmed[key] = val;
    }
  }
  return trimmed;
}

export const AgentState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  ownerUserId: Annotation<string>({
    reducer: (prev, next) => next || prev,
    default: () => '',
  }),
  userContext: Annotation<AgentUserContext | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  latestUserMessage: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => '',
  }),
  activeConfirmation: Annotation<ActiveConfirmationRecord | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  pendingPayment: Annotation<PendingPaymentArtifact | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  toolSteps: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  pendingToolCalls: Annotation<AgentToolCall[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  approvedToolCalls: Annotation<AgentToolCall[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  gateBlockedCalls: Annotation<GateBlockedTrace[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  lastToolResults: Annotation<ToolExecutionTrace[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  lastSegmentByScheduleId: Annotation<Record<string, SegmentBounds>>({
    reducer: mergeSegmentBounds,
    default: () => ({}),
  }),
  turnInputTokens: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  turnOutputTokens: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
});

export type AgentStateValues = typeof AgentState.State;
export type AgentStateUpdate = typeof AgentState.Update;
