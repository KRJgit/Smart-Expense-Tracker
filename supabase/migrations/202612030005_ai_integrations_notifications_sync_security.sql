-- Phase 2 Migration 0005: AI, Integrations, Notifications, Audit, Sync, RLS Policies & Storage

-- 44. ai_conversations
CREATE TABLE public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Financial Assistant',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 45. ai_messages
CREATE TABLE public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content TEXT NOT NULL,
  tool_calls JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 46. ai_insights
CREATE TABLE public.ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  insight_type TEXT NOT NULL CHECK (insight_type IN ('anomaly', 'trend', 'saving_tip', 'monthly_summary', 'forecast')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  confidence_label TEXT NOT NULL DEFAULT 'factual',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 47. ai_categorisation_feedback
CREATE TABLE public.ai_categorisation_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  merchant_pattern TEXT NOT NULL,
  suggested_category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  corrected_category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 48. integration_connections (encrypted tokens; sensitive columns protected from direct client reads)
CREATE TABLE public.integration_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'expired', 'error')),
  scopes TEXT[] NOT NULL DEFAULT '{}',
  encrypted_access_token TEXT,
  encrypted_refresh_token TEXT,
  token_expires_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, user_id, provider)
);

-- 49. integration_sync_logs
CREATE TABLE public.integration_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed')),
  records_processed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 50. email_import_logs
CREATE TABLE public.email_import_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  merchant TEXT,
  extracted_amount NUMERIC(19, 4),
  extracted_currency CHAR(3),
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'imported', 'ignored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (connection_id, message_id)
);

-- 51. bank_sync_logs
CREATE TABLE public.bank_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_connection_id UUID NOT NULL REFERENCES public.account_connections(id) ON DELETE CASCADE,
  fetched_count INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed')),
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 52. notifications
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  action_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications (user_id, is_read, created_at DESC);

-- 53. audit_logs (append-only security & financial audit trail)
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_workspace ON public.audit_logs (workspace_id, created_at DESC);

-- 54. consent_records
CREATE TABLE public.consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  provider TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

-- 55. data_export_jobs
CREATE TABLE public.data_export_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('csv', 'xlsx', 'pdf', 'json')),
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  storage_path TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 56. deletion_requests
CREATE TABLE public.deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'cancelled')),
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 57. sync_operations
CREATE TABLE public.sync_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  local_record_id TEXT NOT NULL,
  server_record_id UUID,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  status public.sync_op_status NOT NULL DEFAULT 'pending',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, operation_id)
);

-- 58. sync_conflicts
CREATE TABLE public.sync_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sync_operation_id UUID REFERENCES public.sync_operations(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  local_payload JSONB NOT NULL,
  server_payload JSONB NOT NULL,
  resolution TEXT CHECK (resolution IN ('keep_server', 'keep_local', 'merged')),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_ai_conversations_updated_at BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_integration_connections_updated_at BEFORE UPDATE ON public.integration_connections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_data_export_jobs_updated_at BEFORE UPDATE ON public.data_export_jobs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_sync_operations_updated_at BEFORE UPDATE ON public.sync_operations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ON ALL TABLES
-- ============================================================================

ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_balance_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_reconciliation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_holdings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_categorisation_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_import_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_conflicts ENABLE ROW LEVEL SECURITY;

-- Public lookup policies (authenticated read)
CREATE POLICY "currencies_read" ON public.currencies FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "exchange_rates_read" ON public.exchange_rates FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "investment_prices_read" ON public.investment_prices FOR SELECT TO authenticated USING (TRUE);

-- Self-owned profile/preferences/session/deletion policies
CREATE POLICY "profiles_self_select" ON public.profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "user_prefs_self" ON public.user_preferences FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "notif_prefs_self" ON public.notification_preferences FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_sessions_self" ON public.user_sessions FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "deletion_requests_self" ON public.deletion_requests FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Workspace & membership policies
CREATE POLICY "workspaces_member_select" ON public.workspaces FOR SELECT USING (public.is_workspace_member(id));
CREATE POLICY "workspaces_owner_insert" ON public.workspaces FOR INSERT WITH CHECK (owner_id = auth.uid());
CREATE POLICY "workspaces_admin_update" ON public.workspaces FOR UPDATE
  USING (public.has_workspace_role(id, ARRAY['owner','admin']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(id, ARRAY['owner','admin']::public.workspace_role[]));

CREATE POLICY "workspace_members_select" ON public.workspace_members FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY "workspace_members_manage" ON public.workspace_members FOR ALL
  USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['owner','admin']::public.workspace_role[]));

CREATE POLICY "workspace_invitations_manage" ON public.workspace_invitations FOR ALL
  USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['owner','admin']::public.workspace_role[]));

-- Categories (system categories readable by all authenticated users; custom categories scoped to workspace)
CREATE POLICY "categories_select" ON public.categories FOR SELECT TO authenticated
  USING (workspace_id IS NULL OR public.is_workspace_member(workspace_id));
CREATE POLICY "categories_write" ON public.categories FOR ALL
  USING (workspace_id IS NOT NULL AND public.has_workspace_role(workspace_id, ARRAY['owner','admin','accountant','member']::public.workspace_role[]))
  WITH CHECK (workspace_id IS NOT NULL AND public.has_workspace_role(workspace_id, ARRAY['owner','admin','accountant','member']::public.workspace_role[]));

-- Macro pattern applied to all workspace-scoped tables:
-- Read: is_workspace_member(workspace_id)
-- Write: has_workspace_role(workspace_id, ARRAY['owner','admin','accountant','member'])
DO $$
DECLARE
  tbl TEXT;
  ws_tables TEXT[] := ARRAY[
    'accounts', 'account_balances', 'account_balance_history', 'account_connections',
    'merchants', 'tags', 'recurring_transactions', 'recurring_occurrences',
    'transaction_imports', 'import_rows', 'transactions', 'transaction_splits',
    'transaction_transfers', 'transaction_attachments', 'transaction_tags',
    'transaction_reconciliation', 'budgets', 'budget_categories', 'budget_alerts',
    'savings_goals', 'savings_contributions', 'shared_expenses', 'expense_participants',
    'expense_settlements', 'debts', 'debt_repayments', 'subscriptions', 'bills',
    'bill_reminders', 'investment_accounts', 'investment_holdings', 'investment_transactions',
    'ai_conversations', 'ai_messages', 'ai_insights', 'ai_categorisation_feedback',
    'integration_sync_logs', 'email_import_logs', 'bank_sync_logs',
    'consent_records', 'data_export_jobs', 'sync_operations', 'sync_conflicts'
  ];
BEGIN
  FOREACH tbl IN ARRAY ws_tables
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_workspace_member(workspace_id))',
      tbl || '_member_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''accountant'',''member'']::public.workspace_role[]))',
      tbl || '_member_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''accountant'',''member'']::public.workspace_role[])) WITH CHECK (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''accountant'',''member'']::public.workspace_role[]))',
      tbl || '_member_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'']::public.workspace_role[]))',
      tbl || '_admin_delete', tbl
    );
  END LOOP;
END $$;

-- Notifications: user can read/update only their own notifications in workspaces they belong to
CREATE POLICY "notifications_self_select" ON public.notifications FOR SELECT
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id));
CREATE POLICY "notifications_self_update" ON public.notifications FOR UPDATE
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Audit logs: members with owner/admin/accountant role can read; only server service role writes
CREATE POLICY "audit_logs_privileged_select" ON public.audit_logs FOR SELECT
  USING (workspace_id IS NOT NULL AND public.has_workspace_role(workspace_id, ARRAY['owner','admin','accountant']::public.workspace_role[]));

-- Integration connections: tokens never exposed via direct client select (server service-role handles tokens)
CREATE POLICY "integration_connections_self_delete" ON public.integration_connections FOR DELETE
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id));

-- Private Storage buckets for receipts & exports
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('receipts', 'receipts', FALSE, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('exports', 'exports', FALSE, 52428800, ARRAY['text/csv', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: object paths must begin with "<workspace_id>/..."
CREATE POLICY "receipts_workspace_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'receipts' AND public.is_workspace_member((storage.foldername(name))[1]::UUID));

CREATE POLICY "receipts_workspace_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts' AND
    public.has_workspace_role((storage.foldername(name))[1]::UUID, ARRAY['owner','admin','accountant','member']::public.workspace_role[])
  );

CREATE POLICY "exports_workspace_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'exports' AND public.is_workspace_member((storage.foldername(name))[1]::UUID));
