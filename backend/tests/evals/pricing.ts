import {
  BEDROCK_PRICING_PER_1M_USD,
  estimateBedrockCostUsd,
  resolveModelPricing,
  type ResolvedModelPricing,
} from '../../src/modules/agent/llm/pricing.js';

export { BEDROCK_PRICING_PER_1M_USD, estimateBedrockCostUsd, resolveModelPricing };

const warnedModels = new Set<string>();

export interface EvalCostComputation {
  estimatedCostUsd: number;
  pricing: ResolvedModelPricing;
}

/**
 * Computes Bedrock cost using verified per-1M rates aligned with `src/modules/agent/llm/pricing.ts`.
 * Emits a one-time warning to stderr for unknown model IDs so fallback estimates are never silent.
 */
export function computeEvalCost(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
): EvalCostComputation {
  const pricing = resolveModelPricing(modelId);
  if (pricing.isFallback && !warnedModels.has(modelId)) {
    warnedModels.add(modelId);
    process.stderr.write(
      `[evals:pricing] Warning: unknown model "${modelId}" — using fallback pricing tier (${pricing.label}: $${pricing.inputPer1M}/$${pricing.outputPer1M} per 1M in/out).\n`,
    );
  }

  return {
    estimatedCostUsd: estimateBedrockCostUsd(modelId, inputTokens, outputTokens, cacheReadTokens),
    pricing,
  };
}
