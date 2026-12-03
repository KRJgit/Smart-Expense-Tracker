'use client';

import * as React from 'react';
import { UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { WorkspaceRole } from '@/types/domain';

interface MemberRow {
  id: string;
  user_id: string;
  role: WorkspaceRole;
  status: string;
  profiles?: { email?: string; full_name?: string };
}

interface SharedExpenseRow {
  id: string;
  title: string;
  total_amount: string;
  currency: string;
  expense_date: string;
  split_method: string;
}

export default function SharedWorkspacesPage() {
  const { activeWorkspaceId, activeWorkspaceContext, displayCurrency, isDemoMode } = useAppStore();
  const [members, setMembers] = React.useState<MemberRow[]>([]);
  const [sharedExpenses, setSharedExpenses] = React.useState<SharedExpenseRow[]>([]);
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<WorkspaceRole>('member');
  const [newWsName, setNewWsName] = React.useState('');
  const [newWsContext, setNewWsContext] = React.useState<'family' | 'business'>('family');

  const loadCollaborationData = React.useCallback(async () => {
    if (!activeWorkspaceId || isDemoMode) return;
    const [mRes, sRes] = await Promise.all([
      fetch(`/api/workspaces/${activeWorkspaceId}/members`),
      fetch(`/api/shared-expenses?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
    ]);
    if (mRes.ok) {
      const mj = (await mRes.json()) as { data?: MemberRow[] };
      setMembers(mj.data ?? []);
    }
    if (sRes.ok) {
      const sj = (await sRes.json()) as { data?: { sharedExpenses?: SharedExpenseRow[] } };
      setSharedExpenses(sj.data?.sharedExpenses ?? []);
    }
  }, [activeWorkspaceId, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadCollaborationData();
    });
    return () => {
      active = false;
    };
  }, [loadCollaborationData]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || isDemoMode) {
      toast.info('Member invitations require live Supabase mode.');
      return;
    }
    const res = await fetch(`/api/workspaces/${activeWorkspaceId}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const json = (await res.json()) as {
      success?: boolean;
      data?: { inviteLink?: string };
      error?: { message?: string };
    };
    if (!res.ok) {
      toast.error(json.error?.message ?? 'Invitation failed');
      return;
    }
    toast.success('Invitation created! Share link copied or emailed.');
    setInviteEmail('');
    loadCollaborationData();
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (isDemoMode) {
      toast.info('Workspace creation persists in live Supabase mode.');
      return;
    }
    const res = await fetch('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newWsName,
        context: newWsContext,
        baseCurrency: displayCurrency,
      }),
    });
    if (res.ok) {
      toast.success(`Created ${newWsContext} workspace`);
      setNewWsName('');
      window.location.reload();
    } else {
      toast.error('Could not create workspace');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Family & Business Collaboration
        </h1>
        <p className="text-sm text-muted-foreground">
          Current context: <strong className="capitalize">{activeWorkspaceContext}</strong> · Role-based access control & shared expense settlements.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4" />
              Invite Workspace Member
            </CardTitle>
            <CardDescription>
              Assign fine-grained roles: owner, admin, accountant, member, or viewer (read-only).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleInvite} className="flex flex-col gap-3 sm:flex-row">
              <Input
                type="email"
                required
                placeholder="member@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as WorkspaceRole)}>
                <SelectTrigger className="sm:w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                  <SelectItem value="member">Member</SelectItem>
                  <SelectItem value="viewer">Read-only</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit">Invite</Button>
            </form>

            <div className="space-y-2 pt-2">
              <Label>Active Members ({members.length})</Label>
              {members.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {isDemoMode
                    ? 'Demo Sandbox mode uses single-user preview. Connect Supabase to invite family or team members.'
                    : 'Only you are currently in this workspace.'}
                </p>
              ) : (
                members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">{m.profiles?.full_name || m.profiles?.email}</p>
                      <p className="text-xs text-muted-foreground">{m.profiles?.email}</p>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {m.role}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Create Family or Business Workspace
            </CardTitle>
            <CardDescription>
              Logically separate personal, household, and business ledgers with RLS isolation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateWorkspace} className="space-y-3">
              <div className="space-y-1.5">
                <Label>Workspace Name</Label>
                <Input
                  required
                  placeholder="Sharma Family Household / Studio LLC"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Context</Label>
                <Select
                  value={newWsContext}
                  onValueChange={(v) => setNewWsContext(v as 'family' | 'business')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="family">Family Workspace</SelectItem>
                    <SelectItem value="business">Business Workspace</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full">
                Create Workspace
              </Button>
            </form>

            <div className="border-t border-border pt-3">
              <Label>Shared Expenses ({sharedExpenses.length})</Label>
              <div className="mt-2 space-y-2">
                {sharedExpenses.map((se) => (
                  <div key={se.id} className="flex justify-between text-xs">
                    <span>
                      {se.title} ({se.split_method})
                    </span>
                    <span className="financial-number font-semibold">
                      {formatCurrency(se.total_amount, se.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
