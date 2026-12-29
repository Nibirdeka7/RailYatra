import type {
  AgentToolCall,
  GateBlockedTrace,
  PendingPaymentArtifact,
  ToolExecutionTrace,
} from '../state/agent.state.js';
import type { TokenUsage } from '../llm/pricing.js';
import type { AgentSseEvent } from './sse.js';

export function mapTokenEvent(text: string): AgentSseEvent {
  return { event: 'token', data: { text } };
}

export function mapToolStartEvent(call: AgentToolCall): AgentSseEvent {
  return { event: 'tool_start', data: { name: call.name, args: call.args } };
}

export function mapBlockedToolEndEvent(blocked: GateBlockedTrace): AgentSseEvent {
  return {
    event: 'tool_end',
    data: {
      name: blocked.call.name,
      args: blocked.call.args,
      latencyMs: 0,
      sanitizedFlag: false,
      blocked: true,
      errorCode: blocked.code,
      reason: blocked.reason,
    },
  };
}

export function mapExecutedToolEndEvent(trace: ToolExecutionTrace): AgentSseEvent {
  return {
    event: 'tool_end',
    data: {
      name: trace.call.name,
      args: trace.call.args,
      latencyMs: trace.latencyMs,
      sanitizedFlag: trace.sanitizedFlag,
      blocked: false,
      isError: trace.result.isError,
      ...(trace.errorCode ? { errorCode: trace.errorCode } : {}),
    },
  };
}

export function mapPreviewReadyEvent(preview: Record<string, unknown>): AgentSseEvent {
  return { event: 'preview_ready', data: preview };
}

export function mapPaymentReadyEvent(payment: PendingPaymentArtifact): AgentSseEvent {
  return { event: 'payment_ready', data: payment };
}

export function mapBookingUpdatedEvent(update: Record<string, unknown>): AgentSseEvent {
  return { event: 'booking_updated', data: update };
}

export function mapUsageEvent(usage: TokenUsage): AgentSseEvent {
  return { event: 'usage', data: usage };
}

export function mapDoneEvent(payload: {
  conversationId: string;
  reply: string;
  toolSteps: number;
}): AgentSseEvent {
  return { event: 'done', data: payload };
}

export function mapErrorEvent(code: string, message: string): AgentSseEvent {
  return { event: 'error', data: { code, message } };
}
