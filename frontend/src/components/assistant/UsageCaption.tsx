import type { UsageArtifact } from '../../types/api';

interface UsageCaptionProps {
  usage?: UsageArtifact;
  latencyMs?: number;
}

export function UsageCaption({ usage, latencyMs }: UsageCaptionProps) {
  if (!usage && !latencyMs) return null;

  return (
    <div className="flex items-center gap-2 font-mono text-[10px] text-[#98A2B3] opacity-60 transition-opacity hover:opacity-100 tabular">
      {usage && (
        <span>
          {usage.inputTokens} in / {usage.outputTokens} out
        </span>
      )}
      {latencyMs !== undefined && <span>· {Math.round(latencyMs)}ms</span>}
    </div>
  );
}
