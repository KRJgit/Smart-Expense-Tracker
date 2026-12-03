'use client';

import * as React from 'react';
import { Bell, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { NotificationItem } from '@/types/domain';

export default function NotificationsPage() {
  const { isDemoMode } = useAppStore();
  const [items, setItems] = React.useState<NotificationItem[]>([]);

  const loadNotifications = React.useCallback(async () => {
    if (isDemoMode) return;
    const res = await fetch('/api/notifications');
    if (res.ok) {
      const j = (await res.json()) as { data?: Array<Record<string, unknown>> };
      setItems(
        (j.data ?? []).map((n) => ({
          id: String(n.id),
          workspaceId: String(n.workspace_id),
          type: String(n.type) as NotificationItem['type'],
          title: String(n.title),
          message: String(n.message),
          severity: n.severity as NotificationItem['severity'],
          isRead: Boolean(n.is_read),
          createdAt: String(n.created_at),
        }))
      );
    }
  }, [isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadNotifications();
    });
    return () => {
      active = false;
    };
  }, [loadNotifications]);

  async function markAllRead() {
    if (isDemoMode) return;
    const res = await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    if (res.ok) {
      toast.success('All notifications marked as read');
      loadNotifications();
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notification Center</h1>
          <p className="text-sm text-muted-foreground">
            Budget thresholds, upcoming bills, subscription renewals, and sync alerts.
          </p>
        </div>
        {items.some((i) => !i.isRead) && (
          <Button size="sm" variant="outline" onClick={markAllRead}>
            <Check className="h-4 w-4" />
            Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="You are all caught up"
          description="Alerts for budget limits, upcoming bills, and sync conflicts will appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id}>
              <CardContent className="flex items-start justify-between gap-4 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold">{n.title}</p>
                    {!n.isRead && <Badge variant="info">New</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{n.message}</p>
                </div>
                <span className="text-xs text-muted-foreground">{formatDate(n.createdAt)}</span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
