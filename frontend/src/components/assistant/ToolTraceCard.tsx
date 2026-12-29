import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type { ToolTraceItem } from '../../store/chat.store';

export function ToolTraceCard({ trace }: { trace: ToolTraceItem }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-gray-100 rounded-lg"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-500" />
          )}
          <Wrench className="h-3.5 w-3.5 shrink-0 text-primary-700" />
          <span className="font-mono font-semibold text-gray-800 truncate">{trace.name}</span>

          {trace.sanitizedFlag && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              <ShieldAlert className="h-3 w-3" />
              Injection sanitized
            </span>
          )}

          {trace.blocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
              <AlertTriangle className="h-3 w-3" />
              Blocked
            </span>
          )}
        </div>

        <span className="shrink-0 font-mono text-[11px] text-gray-500">
          {trace.latencyMs !== undefined ? `${trace.latencyMs.toFixed(0)} ms` : 'running…'}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-gray-200 px-3 py-2 space-y-2">
          {trace.blocked && trace.reason && (
            <p className="rounded bg-red-50 px-2 py-1 text-red-700">
              <strong>Guardrail ({trace.errorCode}):</strong> {trace.reason}
            </p>
          )}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              Arguments
            </div>
            <pre className="max-h-40 overflow-auto rounded bg-white p-2 text-[11px] text-gray-700 border border-gray-200">
              {JSON.stringify(trace.args, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
