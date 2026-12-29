import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Trash2, X } from 'lucide-react';
import { authApi, type CreatedMcpToken, type McpTokenSummary } from '../../api/auth.api';
import { formatDateTime } from '../../utils/format';

export function McpSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tokens, setTokens] = useState<McpTokenSummary[]>([]);
  const [name, setName] = useState('');
  const [createdToken, setCreatedToken] = useState<CreatedMcpToken | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const mcpUrl = `${window.location.origin}/mcp`;

  const loadTokens = async () => {
    try {
      const list = await authApi.listMcpTokens();
      setTokens(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load MCP tokens');
    }
  };

  useEffect(() => {
    if (open) {
      void loadTokens();
    } else {
      setCreatedToken(null);
      setError(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const created = await authApi.createMcpToken({ name: name.trim(), expiresInDays: 30 });
      setCreatedToken(created);
      setName('');
      await loadTokens();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create token');
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      await authApi.revokeMcpToken(id);
      await loadTokens();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke token');
    }
  };

  const cursorSnippet = JSON.stringify(
    {
      mcpServers: {
        'rail-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${createdToken?.token ?? 'rg_pat_YOUR_TOKEN'}`,
          },
        },
      },
    },
    null,
    2,
  );

  const inspectorCmd = `npx @modelcontextprotocol/inspector --transport http --server-url ${mcpUrl} --header "Authorization: Bearer ${createdToken?.token ?? 'rg_pat_YOUR_TOKEN'}"`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary-900" />
            <h2 className="text-lg font-bold text-primary-900">MCP Access Tokens & Setup</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleCreate(e)} className="flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Token name (e.g. Cursor Laptop)"
            className="input-field flex-1"
            required
          />
          <button type="submit" disabled={loading} className="btn-primary whitespace-nowrap">
            <Plus className="h-4 w-4" />
            Create Token
          </button>
        </form>

        {createdToken && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
            <div className="text-xs font-bold text-amber-900">
              Save this token now — it will only be shown once!
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded bg-white px-3 py-2 text-xs font-mono border border-amber-200">
                {createdToken.token}
              </code>
              <button
                type="button"
                onClick={() => void copyText('pat', createdToken.token)}
                className="btn-secondary py-2 px-3 text-xs"
              >
                {copiedKey === 'pat' ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Your MCP Tokens
          </h3>
          {tokens.length === 0 ? (
            <p className="text-xs text-gray-500">No tokens created yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {tokens.map((t) => (
                <div key={t.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-gray-900">
                      {t.name}{' '}
                      {t.revokedAt && (
                        <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] text-red-700">
                          Revoked
                        </span>
                      )}
                    </div>
                    <div className="text-gray-500">
                      Created {formatDateTime(t.createdAt)} · Expires {formatDateTime(t.expiresAt)}
                    </div>
                  </div>
                  {!t.revokedAt && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(t.id)}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                      title="Revoke token"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-gray-200 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Connect Claude.ai / Cursor / MCP Inspector
          </h3>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-700">
              <span>Cursor / Claude Desktop JSON ({mcpUrl})</span>
              <button
                type="button"
                onClick={() => void copyText('cursor', cursorSnippet)}
                className="inline-flex items-center gap-1 text-primary-700 hover:underline"
              >
                {copiedKey === 'cursor' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-[11px] text-gray-100">
              {cursorSnippet}
            </pre>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-700">
              <span>MCP Inspector CLI</span>
              <button
                type="button"
                onClick={() => void copyText('inspector', inspectorCmd)}
                className="inline-flex items-center gap-1 text-primary-700 hover:underline"
              >
                {copiedKey === 'inspector' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-[11px] text-gray-100">
              {inspectorCmd}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
