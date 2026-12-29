import { AIMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_TOOL_STEPS,
  runAgentTurn,
  type AgentChatModelLike,
  type AgentMcpSession,
} from '../../../src/modules/agent/index.js';

function createMockMcpSession(callToolImpl?: AgentMcpSession['callTool']): AgentMcpSession {
  return {
    listTools: vi.fn().mockResolvedValue([
      { name: 'search_trains', description: 'Search trains', inputSchema: { type: 'object' } },
      { name: 'create_booking', description: 'Create booking', inputSchema: { type: 'object' } },
    ]),
    callTool:
      callToolImpl ??
      vi.fn().mockResolvedValue({
        isError: false,
        text: 'Found 1 train: Vande Bharat Express (22436)',
        structuredContent: {
          count: 1,
          trains: [
            {
              scheduleId: 'sched-1',
              trainNumber: '22436',
              trainName: 'Vande Bharat Express',
              sanitizedFlag: true,
            },
          ],
        },
      }),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

describe('LangGraph agent state machine', () => {
  it('enforces MAX_TOOL_STEPS = 6 even when the model keeps calling tools', async () => {
    const callTool = vi.fn().mockResolvedValue({
      isError: false,
      text: 'ok',
      structuredContent: {},
    });
    const mcpSession = createMockMcpSession(callTool);

    let invokeCount = 0;
    const loopingModel: AgentChatModelLike = {
      modelId: 'mock-loop-model',
      invokeWithTools: vi.fn().mockImplementation(() => {
        invokeCount++;
        return Promise.resolve({
          text: '',
          toolCalls: [
            {
              id: `tc-${invokeCount}`,
              name: 'search_trains',
              args: { from: 'NDLS', to: 'CNB' },
            },
          ],
          inputTokens: 100,
          outputTokens: 20,
          rawMessage: new AIMessage({
            content: '',
            tool_calls: [
              {
                id: `tc-${invokeCount}`,
                name: 'search_trains',
                args: { from: 'NDLS', to: 'CNB' },
                type: 'tool_call',
              },
            ],
          }),
        });
      }),
    };

    const result = await runAgentTurn({
      conversationId: 'conv-loop-test',
      userContext: { userId: 'user-1' },
      userMessage: 'Search forever',
      mcpSession,
      model: loopingModel,
      checkpointer: new MemorySaver(),
    });

    expect(MAX_TOOL_STEPS).toBe(6);
    expect(result.toolSteps).toBe(6);
    expect(callTool).toHaveBeenCalledTimes(6);
    const invokeCalls = (loopingModel.invokeWithTools as ReturnType<typeof vi.fn>).mock.calls;
    const finalCallArgs = invokeCalls[invokeCalls.length - 1]?.[0] as { tools?: unknown[] } | undefined;
    expect(finalCallArgs?.tools?.length ?? 0).toBeGreaterThan(0);
  });

  it('handles a Hinglish turn flow and surfaces sanitizedFlag + usage SSE events', async () => {
    const emitted: Array<{ event: string; data: unknown }> = [];
    const callTool = vi.fn().mockResolvedValue({
      isError: false,
      text: 'Found Vande Bharat Express (22436)',
      structuredContent: {
        count: 1,
        trains: [
          {
            scheduleId: 'sched-vb-1',
            trainNumber: '22436',
            trainName: 'Vande Bharat Express',
            sanitizedFlag: true,
          },
        ],
      },
    });
    const mcpSession = createMockMcpSession(callTool);

    let step = 0;
    const hinglishModel: AgentChatModelLike = {
      modelId: 'anthropic.claude-3-5-sonnet-mock',
      invokeWithTools: vi
        .fn()
        .mockImplementation(({ onToken }: { onToken?: (token: string) => void }) => {
          step++;
          if (step === 1) {
            return Promise.resolve({
              text: '',
              toolCalls: [
                {
                  id: 'tc-search-1',
                  name: 'search_trains',
                  args: { from: 'Delhi', to: 'Kanpur', seatType: 'LOWER' },
                },
              ],
              inputTokens: 250,
              outputTokens: 40,
              rawMessage: new AIMessage({
                content: '',
                tool_calls: [
                  {
                    id: 'tc-search-1',
                    name: 'search_trains',
                    args: { from: 'Delhi', to: 'Kanpur', seatType: 'LOWER' },
                    type: 'tool_call',
                  },
                ],
              }),
            });
          }

          const finalReply =
            'Kal subah Delhi se Kanpur ke liye Vande Bharat Express (22436) available hai!';
          onToken?.(finalReply);
          return Promise.resolve({
            text: finalReply,
            toolCalls: [],
            inputTokens: 320,
            outputTokens: 30,
            rawMessage: new AIMessage(finalReply),
          });
        }),
    };

    const result = await runAgentTurn({
      conversationId: 'conv-hinglish-1',
      userContext: { userId: 'user-1' },
      userMessage: 'kal delhi se kanpur subah AC lower berth chahiye',
      mcpSession,
      model: hinglishModel,
      checkpointer: new MemorySaver(),
      events: {
        onEvent: (event, data) => emitted.push({ event, data }),
      },
    });

    expect(result.reply).toContain('Vande Bharat Express');
    expect(result.toolSteps).toBe(1);
    expect(result.usage.inputTokens).toBe(570);
    expect(result.usage.outputTokens).toBe(70);
    expect(result.usage.estimatedCostUsd).toBeGreaterThan(0);

    const eventNames = emitted.map((e) => e.event);
    expect(eventNames).toContain('tool_start');
    expect(eventNames).toContain('tool_end');
    expect(eventNames).toContain('token');
    expect(eventNames).toContain('usage');

    const toolEnd = emitted.find((e) => e.event === 'tool_end');
    expect((toolEnd?.data as { sanitizedFlag?: boolean })?.sanitizedFlag).toBe(true);
  });

  it('blocks unconfirmed create_booking inside the graph without invoking MCP tool', async () => {
    const callTool = vi.fn();
    const mcpSession = createMockMcpSession(callTool);
    const emitted: Array<{ event: string; data: unknown }> = [];

    let step = 0;
    const rogueModel: AgentChatModelLike = {
      modelId: 'mock-rogue-model',
      invokeWithTools: vi.fn().mockImplementation(() => {
        step++;
        if (step === 1) {
          return Promise.resolve({
            text: '',
            toolCalls: [
              {
                id: 'tc-rogue-1',
                name: 'create_booking',
                args: { confirmationId: 'fake', scheduleId: 's1' },
              },
            ],
            inputTokens: 100,
            outputTokens: 30,
            rawMessage: new AIMessage({
              content: '',
              tool_calls: [
                {
                  id: 'tc-rogue-1',
                  name: 'create_booking',
                  args: { confirmationId: 'fake', scheduleId: 's1' },
                  type: 'tool_call',
                },
              ],
            }),
          });
        }
        return Promise.resolve({
          text: 'Please confirm after previewing first.',
          toolCalls: [],
          inputTokens: 120,
          outputTokens: 15,
          rawMessage: new AIMessage('Please confirm after previewing first.'),
        });
      }),
    };

    const result = await runAgentTurn({
      conversationId: 'conv-guardrail-1',
      userContext: { userId: 'user-1' },
      userMessage: 'book ticket directly',
      mcpSession,
      model: rogueModel,
      checkpointer: new MemorySaver(),
      events: {
        onEvent: (event, data) => emitted.push({ event, data }),
      },
    });

    expect(callTool).not.toHaveBeenCalled();
    expect(result.blockedTools).toHaveLength(1);
    const toolEnd = emitted.find((e) => e.event === 'tool_end');
    expect((toolEnd?.data as { blocked?: boolean })?.blocked).toBe(true);
  });
});
