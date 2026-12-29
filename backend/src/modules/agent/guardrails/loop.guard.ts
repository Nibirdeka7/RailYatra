export const MAX_TOOL_STEPS = 6;

export function hasReachedToolStepLimit(toolSteps: number, maxToolSteps = MAX_TOOL_STEPS): boolean {
  return toolSteps >= maxToolSteps;
}

export function computeRecursionLimit(maxToolSteps = MAX_TOOL_STEPS): number {
  return Math.max(40, (maxToolSteps + 2) * 5);
}

export function buildLoopLimitFallbackMessage(maxToolSteps = MAX_TOOL_STEPS): {
  error: true;
  code: 'MAX_TOOL_STEPS_REACHED';
  message: string;
  recovery: string;
} {
  return {
    error: true,
    code: 'MAX_TOOL_STEPS_REACHED',
    message: `Maximum tool loop limit (${maxToolSteps}) reached for this turn.`,
    recovery: 'Summarize what you found so far and respond directly to the user.',
  };
}
