import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { authApi } from '../api/auth.api';
import {
  Button,
  CopyButton,
  EmptyState,
  Input,
  Modal,
  SegmentedTabs,
  StatusBadge,
} from '../components/ui';
import { useAuthStore } from '../store/auth.store';
import { toast } from '../store/toast.store';
import type { CreatedMcpToken } from '../types/api';
import { formatDateTime } from '../utils/format';

const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(80),
  lastName: z.string().trim().min(1, 'Required').max(80),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export function SettingsPage() {
  const [tab, setTab] = useState<'profile' | 'mcp'>('profile');
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [tokenName, setTokenName] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const [createdToken, setCreatedToken] = useState<CreatedMcpToken | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; name: string } | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    values: {
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
    },
  });

  const tokensQuery = useQuery({
    queryKey: ['mcpTokens'],
    queryFn: () => authApi.listMcpTokens(),
    enabled: tab === 'mcp',
  });

  const mcpUrl = `${window.location.origin}/mcp`;

  const onSaveProfile = async (values: ProfileFormValues) => {
    try {
      const updated = await authApi.updateProfile(values);
      updateUser(updated);
      toast.success('Profile updated');
    } catch (err) {
      toast.error('Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const onDeleteAccount = async () => {
    setDeleteBusy(true);
    try {
      await authApi.deleteProfile();
      logout();
      toast.success('Account deleted');
      navigate('/login');
    } catch (err) {
      toast.error('Cannot delete account', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleteBusy(false);
      setDeleteOpen(false);
    }
  };

  const onCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenName.trim();
    if (!trimmed) return;
    setCreatingToken(true);
    try {
      const created = await authApi.createMcpToken({ name: trimmed, expiresInDays: 30 });
      setCreatedToken(created);
      setTokenName('');
      await queryClient.invalidateQueries({ queryKey: ['mcpTokens'] });
      toast.success('API key created');
    } catch (err) {
      toast.error('Failed to create key', err instanceof Error ? err.message : undefined);
    } finally {
      setCreatingToken(false);
    }
  };

  const onConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevokeBusy(true);
    try {
      await authApi.revokeMcpToken(revokeTarget.id);
      if (createdToken?.id === revokeTarget.id) {
        setCreatedToken(null);
      }
      await queryClient.invalidateQueries({ queryKey: ['mcpTokens'] });
      toast.success('API key revoked');
    } catch (err) {
      toast.error('Failed to revoke key', err instanceof Error ? err.message : undefined);
    } finally {
      setRevokeBusy(false);
      setRevokeTarget(null);
    }
  };

  const tokenPlaceholder = createdToken?.token ?? 'rg_pat_YOUR_TOKEN';

  const cursorSnippet = JSON.stringify(
    {
      mcpServers: {
        'rail-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${tokenPlaceholder}`,
          },
        },
      },
    },
    null,
    2,
  );

  const claudeSnippet = JSON.stringify(
    {
      name: 'Rail Genie',
      url: mcpUrl,
      transport: 'streamable-http',
      headers: {
        Authorization: `Bearer ${tokenPlaceholder}`,
      },
    },
    null,
    2,
  );

  const inspectorCmd = `npx @modelcontextprotocol/inspector --transport http --server-url ${mcpUrl} --header "Authorization: Bearer ${tokenPlaceholder}"`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-[#0B1220]">Settings</h1>
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'profile', label: 'Profile' },
            { value: 'mcp', label: 'MCP API Keys' },
          ]}
        />
      </div>

      {tab === 'profile' ? (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void profileForm.handleSubmit(onSaveProfile)(e)}
            className="surface-card space-y-4 p-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="settings-first-name"
                label="First name"
                error={profileForm.formState.errors.firstName?.message}
                {...profileForm.register('firstName')}
              />
              <Input
                id="settings-last-name"
                label="Last name"
                error={profileForm.formState.errors.lastName?.message}
                {...profileForm.register('lastName')}
              />
            </div>
            <Input
              id="settings-email"
              label="Email"
              value={user?.email ?? ''}
              disabled
              hint="Verified account email cannot be changed."
            />
            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                variant="primary"
                loading={profileForm.formState.isSubmitting}
              >
                Save changes
              </Button>
            </div>
          </form>

          <div className="surface-card flex flex-wrap items-center justify-between gap-4 border-[#FECACA] bg-[#FEF2F2]/40 p-5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-[#B91C1C]">Delete account</h2>
              <p className="text-xs text-[#667085]">
                Permanently removes your profile if no booking history exists.
              </p>
            </div>
            <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
              Delete account
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void onCreateToken(e)}
            className="surface-card flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
          >
            <Input
              id="mcp-key-name"
              label="New personal access token"
              placeholder="e.g. Cursor laptop"
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              required
            />
            <Button
              type="submit"
              variant="primary"
              loading={creatingToken}
              icon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
            >
              Create key
            </Button>
          </form>

          {createdToken && (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B45309]">
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                Copy this key now. It will not be shown again.
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded-lg border border-[#FDE68A] bg-white px-3 py-2 font-mono text-xs text-[#0B1220]">
                  {createdToken.token}
                </code>
                <CopyButton value={createdToken.token} label="Copy" />
              </div>
            </div>
          )}

          <div className="surface-card overflow-hidden">
            <div className="border-b border-[#E3E7ED] px-5 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Keys
              </h2>
            </div>

            {tokensQuery.isLoading ? (
              <div className="p-5 text-xs text-[#667085]">Loading keys…</div>
            ) : !tokensQuery.data || tokensQuery.data.length === 0 ? (
              <EmptyState
                icon={<KeyRound className="h-5 w-5" strokeWidth={1.75} />}
                title="No API keys yet"
                description="Create a scoped token to connect Claude.ai, Cursor, or MCP Inspector."
                className="border-0 rounded-none py-10"
              />
            ) : (
              <div className="divide-y divide-[#E3E7ED]">
                {tokensQuery.data.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-[#0B1220]">
                          {t.name}
                        </span>
                        <StatusBadge tone={t.revokedAt ? 'danger' : 'open'}>
                          {t.revokedAt ? 'Revoked' : 'Active'}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-[#667085] tabular">
                        Last used: {t.lastUsedAt ? formatDateTime(t.lastUsedAt) : 'Never'} · Expires:{' '}
                        {t.expiresAt ? formatDateTime(t.expiresAt) : 'Never'}
                      </p>
                    </div>
                    {!t.revokedAt && (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
                        onClick={() => setRevokeTarget({ id: t.id, name: t.name })}
                        className="text-[#B91C1C] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Copy-ready MCP snippets */}
          <div className="surface-card space-y-4 p-5">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-[#0B1220]">Connect MCP clients</h2>
              <p className="font-mono text-xs text-[#667085]">{mcpUrl}</p>
            </div>

            {[
              { title: 'Cursor', code: cursorSnippet },
              { title: 'Claude.ai', code: claudeSnippet },
              { title: 'MCP Inspector', code: inspectorCmd },
            ].map((snippet) => (
              <div key={snippet.title} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#475467]">{snippet.title}</span>
                  <CopyButton value={snippet.code} label="Copy" />
                </div>
                <pre className="overflow-x-auto rounded-lg bg-[#0B1220] p-3 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                  {snippet.code}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete account"
        description="This action cannot be undone."
      >
        <div className="space-y-5">
          <p className="text-sm text-[#475467]">
            Your Rail Genie account and any saved preferences will be permanently deleted.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={() => void onDeleteAccount()}>
              Delete account
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke API key"
        description={
          revokeTarget ? `Clients using "${revokeTarget.name}" will immediately lose access.` : ''
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setRevokeTarget(null)}>
            Keep key
          </Button>
          <Button variant="danger" loading={revokeBusy} onClick={() => void onConfirmRevoke()}>
            Revoke key
          </Button>
        </div>
      </Modal>
    </div>
  );
}
