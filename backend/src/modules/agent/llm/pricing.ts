import type { BaseMessage } from '@langchain/core/messages';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

/**
 * Rough per-1K-token USD pricing table for common AWS Bedrock models.
 * Used for per-turn observability logging (not billing).
 */
const BEDROCK_PRICING_PER_1K_USD: Array<{
  match: string;
  inputPer1k: number;
  outputPer1k: number;
}> = [
  { match: 'haiku', inputPer1k: 0.0008, outputPer1k: 0.004 },
  { match: 'sonnet', inputPer1k: 0.003, outputPer1k: 0.015 },
  { match: 'opus', inputPer1k: 0.015, outputPer1k: 0.075 },
  { match: 'nova-micro', inputPer1k: 0.000035, outputPer1k: 0.00014 },
  { match: 'nova-lite', inputPer1k: 0.00006, outputPer1k: 0.00024 },
  { match: 'nova-pro', inputPer1k: 0.0008, outputPer1k: 0.0032 },
];

export function estimateBedrockCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const normalized = modelId.toLowerCase();
  const pricing =
    BEDROCK_PRICING_PER_1K_USD.find((entry) => normalized.includes(entry.match)) ?? {
      inputPer1k: 0.003,
      outputPer1k: 0.015,
    };

  const cost = (inputTokens / 1000) * pricing.inputPer1k + (outputTokens / 1000) * pricing.outputPer1k;
  return Number(cost.toFixed(6));
}

export function buildUsageRecord(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
): TokenUsage {
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: estimateBedrockCostUsd(modelId, inputTokens, outputTokens),
  };
}

/**
 * Safely extracts plain text from LangChain message content (string or block array).
 */
export function extractTextContent(content: BaseMessage['content']): string {
  if (typeof content === 'string') {
    return content;
  }
  if (!Array.isArray(content)) {
    return '';
  }

  let text = '';
  for (const rawBlock of content as unknown[]) {
    if (typeof rawBlock === 'string') {
      text += rawBlock;
    } else if (
      typeof rawBlock === 'object' &&
      rawBlock !== null &&
      'type' in rawBlock &&
      rawBlock.type === 'text' &&
      'text' in rawBlock &&
      typeof rawBlock.text === 'string'
    ) {
      text += rawBlock.text;
    }
  }
  return text;
}
