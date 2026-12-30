import type { BaseMessage } from '@langchain/core/messages';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  cacheReadTokens?: number;
}

export interface ModelPricingPer1M {
  match: string;
  label: string;
  inputPer1M: number;
  outputPer1M: number;
  cacheReadPer1M: number;
}

export interface ResolvedModelPricing {
  label: string;
  inputPer1M: number;
  outputPer1M: number;
  cacheReadPer1M: number;
  isFallback: boolean;
}

/**
 * AWS Bedrock US/global standard on-demand rates per 1M tokens (as of Dec 2026).
 * Geo/in-region inference profiles typically add ~10%.
 * Used for per-turn observability and eval cost reporting (not billing).
 * Specific version entries must precede generic family fallbacks.
 */
export const BEDROCK_PRICING_PER_1M_USD: readonly ModelPricingPer1M[] = [
  // Amazon Nova family
  { match: 'nova-micro', label: 'amazon-nova-micro', inputPer1M: 0.035, outputPer1M: 0.14, cacheReadPer1M: 0.00875 },
  { match: 'nova-lite', label: 'amazon-nova-lite', inputPer1M: 0.06, outputPer1M: 0.24, cacheReadPer1M: 0.015 },
  { match: 'nova-pro', label: 'amazon-nova-pro', inputPer1M: 0.8, outputPer1M: 3.2, cacheReadPer1M: 0.2 },

  // Anthropic Claude 5.5 / 4.6 / 4.5 (Bedrock IDs may use '-' or '.')
  { match: 'haiku-5-5', label: 'claude-haiku-5.5', inputPer1M: 0.1, outputPer1M: 0.5, cacheReadPer1M: 0.01 },
  { match: 'haiku-5.5', label: 'claude-haiku-5.5', inputPer1M: 0.1, outputPer1M: 0.5, cacheReadPer1M: 0.01 },
  { match: 'haiku.5.5', label: 'claude-haiku-5.5', inputPer1M: 0.1, outputPer1M: 0.5, cacheReadPer1M: 0.01 },
  { match: 'haiku-4-5', label: 'claude-haiku-4.5', inputPer1M: 1.0, outputPer1M: 5.0, cacheReadPer1M: 0.1 },
  { match: 'haiku-4.5', label: 'claude-haiku-4.5', inputPer1M: 1.0, outputPer1M: 5.0, cacheReadPer1M: 0.1 },
  { match: 'haiku.4.5', label: 'claude-haiku-4.5', inputPer1M: 1.0, outputPer1M: 5.0, cacheReadPer1M: 0.1 },

  { match: 'sonnet-5-5', label: 'claude-sonnet-5.5', inputPer1M: 2.0, outputPer1M: 10.0, cacheReadPer1M: 0.1 },
  { match: 'sonnet-5.5', label: 'claude-sonnet-5.5', inputPer1M: 2.0, outputPer1M: 10.0, cacheReadPer1M: 0.1 },
  { match: 'sonnet.5.5', label: 'claude-sonnet-5.5', inputPer1M: 2.0, outputPer1M: 10.0, cacheReadPer1M: 0.1 },
  { match: 'sonnet-4-6', label: 'claude-sonnet-4.6', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  { match: 'sonnet-4.6', label: 'claude-sonnet-4.6', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  { match: 'sonnet.4.6', label: 'claude-sonnet-4.6', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  // Legacy Claude Sonnet 4.5 (AWS EOL Apr 2027)
  { match: 'sonnet-4-5', label: 'claude-sonnet-4.5', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  { match: 'sonnet-4.5', label: 'claude-sonnet-4.5', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  { match: 'sonnet.4.5', label: 'claude-sonnet-4.5', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },

  // Family-level fallbacks
  { match: 'haiku', label: 'claude-haiku-fallback', inputPer1M: 0.8, outputPer1M: 4.0, cacheReadPer1M: 0.08 },
  { match: 'sonnet', label: 'claude-sonnet-fallback', inputPer1M: 3.0, outputPer1M: 15.0, cacheReadPer1M: 0.3 },
  { match: 'opus', label: 'claude-opus-fallback', inputPer1M: 15.0, outputPer1M: 75.0, cacheReadPer1M: 1.5 },
];

const UNKNOWN_MODEL_FALLBACK: ResolvedModelPricing = {
  label: 'unknown-fallback-sonnet-tier',
  inputPer1M: 3.0,
  outputPer1M: 15.0,
  cacheReadPer1M: 0.3,
  isFallback: true,
};

export function resolveModelPricing(modelId: string): ResolvedModelPricing {
  const normalized = modelId.toLowerCase();
  const matched = BEDROCK_PRICING_PER_1M_USD.find((entry) => normalized.includes(entry.match));
  if (!matched) {
    return UNKNOWN_MODEL_FALLBACK;
  }
  return {
    label: matched.label,
    inputPer1M: matched.inputPer1M,
    outputPer1M: matched.outputPer1M,
    cacheReadPer1M: matched.cacheReadPer1M,
    isFallback: false,
  };
}

export function estimateBedrockCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
): number {
  const pricing = resolveModelPricing(modelId);
  const cost =
    (inputTokens / 1_000_000) * pricing.inputPer1M +
    (outputTokens / 1_000_000) * pricing.outputPer1M +
    (cacheReadTokens / 1_000_000) * pricing.cacheReadPer1M;
  return Number(cost.toFixed(6));
}

export function buildUsageRecord(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
): TokenUsage {
  const usage: TokenUsage = {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens + cacheReadTokens,
    estimatedCostUsd: estimateBedrockCostUsd(modelId, inputTokens, outputTokens, cacheReadTokens),
  };
  if (cacheReadTokens > 0) {
    usage.cacheReadTokens = cacheReadTokens;
  }
  return usage;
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
