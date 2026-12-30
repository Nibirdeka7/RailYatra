import { ToolMessage } from '@langchain/core/messages';
import { logger } from '../../../config/logger.js';
import {
  buildLoopLimitFallbackMessage,
  hasReachedToolStepLimit,
} from '../guardrails/loop.guard.js';
import type { AgentMcpSession } from '../mcp/mcpClient.js';
import {
  detectSanitizedFlag,
  extractErrorCodeFromMcpResult,
  formatToolResultForModel,
} from '../mcp/toolAdapter.js';
import type {
  AgentStateValues,
  AgentToolCall,
  SegmentBounds,
  ToolExecutionTrace,
} from '../state/agent.state.js';
import {
  mapBlockedToolEndEvent,
  mapExecutedToolEndEvent,
  mapToolStartEvent,
} from '../streaming/eventMapper.js';
import type { AgentSseEventType } from '../streaming/sse.js';

export interface McpToolExecutorNodeDeps {
  getMcpSession: () => AgentMcpSession;
  maxToolSteps: number;
  correlationId?: string;
  emit: (event: AgentSseEventType, data: unknown) => void;
}

function hydrateSegmentArgsIfMissing(
  call: AgentToolCall,
  lastSegmentByScheduleId: Record<string, SegmentBounds>,
  correlationId?: string,
): AgentToolCall {
  if (call.name !== 'get_available_seats') {
    return call;
  }

  const scheduleId = call.args['scheduleId'];
  if (typeof scheduleId !== 'string') {
    return call;
  }

  const hasFrom = typeof call.args['fromSeq'] === 'number';
  const hasTo = typeof call.args['toSeq'] === 'number';
  if (hasFrom && hasTo) {
    return call;
  }

  const cached = lastSegmentByScheduleId[scheduleId];
  if (!cached) {
    return call;
  }

  logger.debug(
    {
      scheduleId,
      fromSeq: cached.fromSeq,
      toSeq: cached.toSeq,
      correlationId,
    },
    'hydrated missing segment bounds for get_available_seats from search_trains state',
  );

  return {
    ...call,
    args: {
      ...call.args,
      fromSeq: cached.fromSeq,
      toSeq: cached.toSeq,
    },
  };
}

export function createMcpToolExecutorNode(deps: McpToolExecutorNodeDeps) {
  return async (state: AgentStateValues) => {
    const mcpSession = deps.getMcpSession();
    const toolMessages: ToolMessage[] = [];
    const traces: ToolExecutionTrace[] = [];
    let stepsAdded = 0;

    // Emit guardrail blocks immediately without invoking mutating MCP tools
    for (const blocked of state.gateBlockedCalls) {
      const toolCallId = blocked.call.id ?? `blocked_${state.toolSteps + stepsAdded}`;
      const errorText = JSON.stringify({
        error: true,
        blockedByGuardrail: true,
        code: blocked.code,
        message: blocked.reason,
        recovery: blocked.recovery,
      });

      const startEvt = mapToolStartEvent(blocked.call);
      const endEvt = mapBlockedToolEndEvent(blocked);
      deps.emit(startEvt.event, startEvt.data);
      deps.emit(endEvt.event, endEvt.data);

      toolMessages.push(new ToolMessage({ content: errorText, tool_call_id: toolCallId }));
      traces.push({
        call: blocked.call,
        result: { isError: true, text: errorText },
        latencyMs: 0,
        sanitizedFlag: false,
        blocked: true,
        errorCode: blocked.code,
      });
      stepsAdded++;
    }

    // Execute approved tool calls via MCP client wrapper
    for (const rawCall of state.approvedToolCalls) {
      if (hasReachedToolStepLimit(state.toolSteps + stepsAdded, deps.maxToolSteps)) {
        const capId = rawCall.id ?? `cap_${state.toolSteps + stepsAdded}`;
        toolMessages.push(
          new ToolMessage({
            content: JSON.stringify(buildLoopLimitFallbackMessage(deps.maxToolSteps)),
            tool_call_id: capId,
          }),
        );
        break;
      }

      const call = hydrateSegmentArgsIfMissing(
        rawCall,
        state.lastSegmentByScheduleId,
        deps.correlationId,
      );

      const toolCallId = call.id ?? `call_${state.toolSteps + stepsAdded}`;
      const startEvt = mapToolStartEvent(call);
      deps.emit(startEvt.event, startEvt.data);

      const started = performance.now();
      const result = await mcpSession.callTool(call.name, call.args);
      const latencyMs = Number((performance.now() - started).toFixed(2));
      const sanitizedFlag = detectSanitizedFlag(call.name, result.structuredContent);
      const errorCode = extractErrorCodeFromMcpResult(result);

      const trace: ToolExecutionTrace = {
        call,
        result,
        latencyMs,
        sanitizedFlag,
        blocked: false,
        ...(errorCode ? { errorCode } : {}),
      };

      const endEvt = mapExecutedToolEndEvent(trace);
      deps.emit(endEvt.event, endEvt.data);

      toolMessages.push(
        new ToolMessage({
          content: formatToolResultForModel(result),
          tool_call_id: toolCallId,
        }),
      );
      traces.push(trace);
      stepsAdded++;
    }

    return {
      messages: toolMessages,
      lastToolResults: traces,
      toolSteps: state.toolSteps + stepsAdded,
    };
  };
}
