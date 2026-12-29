import { ChatBedrockConverse, type ChatBedrockConverseInput } from '@langchain/aws';
import type { BaseMessage } from '@langchain/core/messages';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ERROR_CODES, ServiceUnavailableError } from '../../../shared/errors.js';
import type { AgentToolCall } from '../state/agent.state.js';
import { extractTextContent, type TokenUsage } from './pricing.js';

export interface AgentModelResponse {
  text: string;
  toolCalls: AgentToolCall[];
  inputTokens: number;
  outputTokens: number;
  rawMessage: BaseMessage;
}

export interface AgentChatModelLike {
  modelId: string;
  invokeWithTools(params: {
    messages: BaseMessage[];
    tools: Array<Record<string, unknown>>;
    signal?: AbortSignal;
    onToken?: (token: string) => void;
  }): Promise<AgentModelResponse>;
}

let testModelOverride: AgentChatModelLike | null = null;
let cachedBedrockAdapter: AgentChatModelLike | null = null;

export function setChatModelForTests(model: AgentChatModelLike | null): void {
  testModelOverride = model;
}

export function logTurnUsage(params: {
  conversationId: string;
  userId: string;
  modelId: string;
  usage: TokenUsage;
  correlationId?: string;
}): void {
  logger.info(
    {
      conversationId: params.conversationId,
      userId: params.userId,
      modelId: params.modelId,
      input_tokens: params.usage.inputTokens,
      output_tokens: params.usage.outputTokens,
      estimated_cost_usd: params.usage.estimatedCostUsd,
      correlationId: params.correlationId,
    },
    'agent LLM turn usage',
  );
}

function createBedrockChatModel(): ChatBedrockConverse {
  const region = env.BEDROCK_AWS_REGION;
  const model = env.BEDROCK_MODEL_ID;

  if (!region || !model) {
    throw new ServiceUnavailableError(
      'AWS Bedrock is not configured (BEDROCK_AWS_REGION and BEDROCK_MODEL_ID are required)',
      ERROR_CODES.SERVICE_UNAVAILABLE,
    );
  }

  // Ensure an empty AWS_BEARER_TOKEN_BEDROCK placeholder does not disable SigV4 signing.
  if (
    !env.AWS_BEARER_TOKEN_BEDROCK &&
    typeof process.env['AWS_BEARER_TOKEN_BEDROCK'] === 'string' &&
    process.env['AWS_BEARER_TOKEN_BEDROCK'].trim() === ''
  ) {
    delete process.env['AWS_BEARER_TOKEN_BEDROCK'];
  }

  const input: ChatBedrockConverseInput = {
    region,
    model,
    streaming: true,
    streamUsage: true,
    temperature: 0.2,
    ...(env.BEDROCK_INFERENCE_PROFILE_ARN
      ? { applicationInferenceProfile: env.BEDROCK_INFERENCE_PROFILE_ARN }
      : {}),
    ...(env.AWS_BEARER_TOKEN_BEDROCK
      ? { bedrockBearerToken: env.AWS_BEARER_TOKEN_BEDROCK }
      : env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
        ? {
            credentials: {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            },
          }
        : {}),
  };

  return new ChatBedrockConverse(input);
}

/**
 * Returns the active chat model adapter (`ChatBedrockConverse` in runtime, or
 * a deterministic mock injected via `setChatModelForTests()` in unit tests).
 */
export function getChatModel(): AgentChatModelLike {
  if (testModelOverride) {
    return testModelOverride;
  }
  if (cachedBedrockAdapter) {
    return cachedBedrockAdapter;
  }

  const modelId = env.BEDROCK_MODEL_ID ?? 'unknown';
  const bedrock = createBedrockChatModel();

  const adapter: AgentChatModelLike = {
    modelId,
    async invokeWithTools({ messages, tools, signal, onToken }) {
      const bound = tools.length > 0 ? bedrock.bindTools(tools as never[]) : bedrock;
      const stream = await bound.stream(messages, signal ? { signal } : undefined);

      let aggregated: BaseMessage | null = null;
      let text = '';

      for await (const chunk of stream) {
        const chunkText = extractTextContent(chunk.content);
        if (chunkText.length > 0) {
          text += chunkText;
          onToken?.(chunkText);
        }
        if (aggregated === null) {
          aggregated = chunk;
        } else if (
          'concat' in aggregated &&
          typeof (aggregated as { concat: (other: unknown) => BaseMessage }).concat === 'function'
        ) {
          aggregated = (aggregated as { concat: (other: unknown) => BaseMessage }).concat(chunk);
        }
      }

      if (!aggregated) {
        throw new Error('Bedrock returned an empty stream');
      }

      const meta = aggregated as unknown as {
        tool_calls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
        usage_metadata?: { input_tokens?: number; output_tokens?: number };
      };

      const toolCalls: AgentToolCall[] = (meta.tool_calls ?? []).map((tc) => ({
        ...(tc.id ? { id: tc.id } : {}),
        name: tc.name,
        args: tc.args ?? {},
      }));

      return {
        text: text || extractTextContent(aggregated.content),
        toolCalls,
        inputTokens: meta.usage_metadata?.input_tokens ?? 0,
        outputTokens: meta.usage_metadata?.output_tokens ?? 0,
        rawMessage: aggregated,
      };
    },
  };

  cachedBedrockAdapter = adapter;
  return adapter;
}

export function resetChatModelCache(): void {
  cachedBedrockAdapter = null;
  testModelOverride = null;
}
