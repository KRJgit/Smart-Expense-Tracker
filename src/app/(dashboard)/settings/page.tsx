'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Download, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CURRENCY_LIST } from '@/config/currencies';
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
import { clearOfflineUserData } from '@/lib/offline/db';
import { useAppStore } from '@/stores/app-store';

export default function SettingsPage() {
  const router = useRouter();
  const { displayCurrency, setDisplayCurrency, isDemoMode, resetWorkspaceState } = useAppStore();
  const [deleteConfirm, setDeleteConfirm] = React.useState('');

  async function handleExportUserData() {
    if (isDemoMode) {
      toast.info('Data export downloads persisted user records in authenticated mode.');
      return;
    }
    const res = await fetch('/api/profile/export', { method: 'POST' });
    if (!res.ok) {
      toast.error('Export failed');
      return;
    }
    const json = await res.json();
    const blob = new Blob([JSON.stringify(json.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-expense-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Personal data export downloaded');
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (isDemoMode) {
      toast.info('Cannot delete account in Demo Sandbox mode.');
      return;
    }
    const res = await fetch('/api/profile/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: deleteConfirm }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      toast.error(j.error?.message ?? 'Account deletion failed');
      return;
    }
    await clearOfflineUserData();
    resetWorkspaceState();
    toast.success('Account deleted');
    router.push('/');
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings & Privacy</h1>
        <p className="text-sm text-muted-foreground">
          Manage currency display, local device cache, data portability, and account deletion.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Display Currency</CardTitle>
          <CardDescription>Default currency formatting across charts and KPI cards.</CardDescription>
        </CardHeader>
        <CardContent className="max-w-xs">
          <Select value={displayCurrency} onValueChange={setDisplayCurrency}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCY_LIST.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.symbol} {c.code} — {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy & Local Storage</CardTitle>
          <CardDescription>
            Export your persisted account data or clear locally cached IndexedDB records.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={handleExportUserData}>
            <Download className="h-4 w-4" />
            Export My Account Data (JSON)
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              await clearOfflineUserData();
              toast.success('Cleared offline IndexedDB cache on this device');
            }}
          >
            Clear Offline Cache
          </Button>
        </CardContent>
      </Card>

      <Card className="border-negative/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-negative">
            <ShieldAlert className="h-4 w-4" />
            Danger Zone — Delete Account
          </CardTitle>
          <CardDescription>
            Permanently deletes your profile and revokes all active sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleDeleteAccount} className="space-y-3 max-w-md">
            <div className="space-y-1.5">
              <Label>Type &quot;DELETE MY ACCOUNT&quot; to confirm</Label>
              <Input
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                placeholder="DELETE MY ACCOUNT"
              />
            </div>
            <Button
              type="submit"
              variant="destructive"
              disabled={deleteConfirm !== 'DELETE MY ACCOUNT'}
            >
              <Trash2 className="h-4 w-4" />
              Permanently Delete Account
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
