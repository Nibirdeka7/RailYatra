import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ToolTraceItem } from '../../types/api';
import { cn } from '../../utils/cn';

export function ToolTraceList({ traces }: { traces: ToolTraceItem[] }) {
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (traces.length === 0) return null;

  const totalMs = Math.round(traces.reduce((sum, t) => sum + (t.latencyMs ?? 0), 0));
  const anySanitized = traces.some((t) => t.sanitizedFlag);
  const anyBlocked = traces.some((t) => t.blocked);
  const isRunning = traces.some((t) => t.latencyMs === undefined);

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E7ED] bg-white px-2.5 py-1 text-[11px] font-medium text-[#475467] transition-colors hover:border-[#CBD2DC] hover:text-[#0B1220] cursor-pointer"
      >
        {open ? (
          <ChevronDown className="h-3 w-3 text-[#667085]" strokeWidth={1.75} />
        ) : (
          <ChevronRight className="h-3 w-3 text-[#667085]" strokeWidth={1.75} />
        )}
        <span className="tabular">
          {traces.length} tool{traces.length === 1 ? '' : 's'}
          {isRunning ? ' · running' : ` · ${totalMs}ms`}
        </span>
        {anySanitized && (
          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-px text-[10px] font-medium text-[#047857]">
            <ShieldCheck className="h-2.5 w-2.5" strokeWidth={2} />
            Sanitized
          </span>
        )}
        {anyBlocked && (
          <span className="inline-flex items-center gap-0.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-px text-[10px] font-medium text-[#B45309]">
            <ShieldAlert className="h-2.5 w-2.5" strokeWidth={2} />
            Blocked
          </span>
        )}
      </button>

      {open && (
        <div className="surface-card divide-y divide-[#E3E7ED] overflow-hidden rounded-xl">
          {traces.map((trace) => {
            const expanded = expandedId === trace.id;
            const dotClass = trace.blocked
              ? 'bg-[#F59E0B]'
              : trace.isError
                ? 'bg-[#EF4444]'
                : trace.latencyMs === undefined
                  ? 'bg-[#1D4ED8]'
                  : 'bg-[#10B981]';

            return (
              <div key={trace.id} className="text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : trace.id)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#F6F7F9] cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
                    <span className="truncate font-mono text-[11px] font-medium text-[#0B1220]">
                      {trace.name}
                    </span>
                    {trace.sanitizedFlag && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-px text-[10px] font-medium text-[#047857]">
                        <ShieldCheck className="h-2.5 w-2.5" strokeWidth={2} />
                        Sanitized
                      </span>
                    )}
                    {trace.blocked && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-px text-[10px] font-medium text-[#B45309]">
                        <ShieldAlert className="h-2.5 w-2.5" strokeWidth={2} />
                        Guardrail
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#667085] tabular">
                    {trace.latencyMs !== undefined ? `${Math.round(trace.latencyMs)}ms` : '…'}
                  </span>
                </button>
                {expanded && (
                  <div className="border-t border-[#E3E7ED] bg-[#F6F7F9] px-3 py-2.5 space-y-2">
                    {trace.blocked && trace.reason && (
                      <p className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#B45309]">
                        {trace.reason}
                      </p>
                    )}
                    <pre className="max-h-40 overflow-auto rounded-md border border-[#E3E7ED] bg-white p-2 font-mono text-[10px] text-[#475467]">
                      {JSON.stringify(trace.args, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
