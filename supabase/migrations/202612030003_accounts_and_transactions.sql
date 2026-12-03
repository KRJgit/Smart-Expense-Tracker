-- Phase 2 Migration 0003: Accounts, Categories, Merchants, Tags, Transactions, Ledger RPCs & Split Enforcement

-- 8. accounts
CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_type public.account_type NOT NULL DEFAULT 'bank',
  institution TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  opening_balance NUMERIC(19, 4) NOT NULL DEFAULT 0,
  current_balance NUMERIC(19, 4) NOT NULL DEFAULT 0,
  masked_reference TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_accounts_workspace ON public.accounts (workspace_id, is_archived);

-- 9. account_balances (latest snapshot per currency/account)
CREATE TABLE public.account_balances (
  account_id UUID PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  available_balance NUMERIC(19, 4) NOT NULL DEFAULT 0,
  ledger_balance NUMERIC(19, 4) NOT NULL DEFAULT 0,
  as_of TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. account_balance_history
CREATE TABLE public.account_balance_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  balance NUMERIC(19, 4) NOT NULL,
  delta NUMERIC(19, 4) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  reference_transaction_id UUID,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_account_balance_history_account ON public.account_balance_history (account_id, recorded_at DESC);

-- 11. account_connections
CREATE TABLE public.account_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_account_id TEXT NOT NULL,
  consent_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked', 'error')),
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, provider, external_account_id)
);

-- 18. categories (system defaults have workspace_id IS NULL)
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  kind public.category_kind NOT NULL DEFAULT 'expense',
  icon TEXT NOT NULL DEFAULT 'Tag',
  color TEXT NOT NULL DEFAULT '#64748b',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_categories_workspace ON public.categories (workspace_id, kind);

-- 19. merchants
CREATE TABLE public.merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  aliases TEXT[] NOT NULL DEFAULT '{}',
  default_category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, name)
);

-- 17. tags
CREATE TABLE public.tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#64748b',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, name)
);

-- 20. recurring_transactions
CREATE TABLE public.recurring_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  type public.transaction_type NOT NULL DEFAULT 'expense',
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  merchant TEXT,
  description TEXT NOT NULL,
  frequency public.recurrence_frequency NOT NULL,
  interval_count SMALLINT NOT NULL DEFAULT 1 CHECK (interval_count >= 1),
  start_date DATE NOT NULL,
  end_date DATE,
  next_occurrence DATE NOT NULL,
  auto_create BOOLEAN NOT NULL DEFAULT TRUE,
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_days_before SMALLINT NOT NULL DEFAULT 2,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. transaction_imports
CREATE TABLE public.transaction_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('csv', 'xlsx', 'ofx', 'manual')),
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'mapped', 'reviewed', 'committed', 'failed')),
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  skipped_rows INTEGER NOT NULL DEFAULT 0,
  column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_summary TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. transactions
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  type public.transaction_type NOT NULL,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  base_amount NUMERIC(19, 4) NOT NULL CHECK (base_amount > 0),
  base_currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  exchange_rate NUMERIC(19, 8) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  transaction_date DATE NOT NULL,
  merchant TEXT,
  merchant_id UUID REFERENCES public.merchants(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  subcategory_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  payment_method TEXT,
  notes TEXT,
  status public.transaction_status NOT NULL DEFAULT 'posted',
  is_reimbursable BOOLEAN NOT NULL DEFAULT FALSE,
  reimbursement_status public.reimbursement_status NOT NULL DEFAULT 'none',
  linked_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  transfer_group_id UUID,
  recurrence_id UUID REFERENCES public.recurring_transactions(id) ON DELETE SET NULL,
  import_id UUID REFERENCES public.transaction_imports(id) ON DELETE SET NULL,
  external_id TEXT,
  idempotency_key TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX idx_transactions_workspace_date ON public.transactions (workspace_id, transaction_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_transactions_account ON public.transactions (account_id, transaction_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_transactions_category ON public.transactions (workspace_id, category_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_transactions_type ON public.transactions (workspace_id, type) WHERE deleted_at IS NULL;
CREATE INDEX idx_transactions_merchant_trgm ON public.transactions USING gin (merchant gin_trgm_ops);

-- 13. transaction_splits
CREATE TABLE public.transaction_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transaction_splits_txn ON public.transaction_splits (transaction_id);

-- Deferred constraint trigger enforcing SUM(splits.amount) == parent.amount
CREATE OR REPLACE FUNCTION public.verify_transaction_splits_total()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_txn_id UUID;
  v_parent_amount NUMERIC(19, 4);
  v_split_sum NUMERIC(19, 4);
  v_split_count INTEGER;
BEGIN
  v_txn_id := COALESCE(NEW.transaction_id, OLD.transaction_id);

  SELECT amount INTO v_parent_amount
  FROM public.transactions
  WHERE id = v_txn_id;

  IF v_parent_amount IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*), COALESCE(SUM(amount), 0)
  INTO v_split_count, v_split_sum
  FROM public.transaction_splits
  WHERE transaction_id = v_txn_id;

  IF v_split_count > 0 AND v_split_sum <> v_parent_amount THEN
    RAISE EXCEPTION 'Transaction split sum (%) must equal parent transaction amount (%)', v_split_sum, v_parent_amount;
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_verify_transaction_splits
  AFTER INSERT OR UPDATE OR DELETE ON public.transaction_splits
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_transaction_splits_total();

-- 14. transaction_transfers
CREATE TABLE public.transaction_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  from_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  to_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  outgoing_transaction_id UUID NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
  incoming_transaction_id UUID NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL REFERENCES public.currencies(code),
  is_credit_card_payment BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (from_account_id <> to_account_id)
);

-- 15. transaction_attachments
CREATE TABLE public.transaction_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 15728640),
  ocr_status TEXT NOT NULL DEFAULT 'none' CHECK (ocr_status IN ('none', 'pending', 'extracted', 'failed')),
  ocr_extracted_data JSONB,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. transaction_tags
CREATE TABLE public.transaction_tags (
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, tag_id)
);

-- 21. recurring_occurrences (idempotency guard against duplicate scheduled runs)
CREATE TABLE public.recurring_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  recurring_id UUID NOT NULL REFERENCES public.recurring_transactions(id) ON DELETE CASCADE,
  occurrence_date DATE NOT NULL,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'skipped', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recurring_id, occurrence_date)
);

-- 23. import_rows
CREATE TABLE public.import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  import_id UUID NOT NULL REFERENCES public.transaction_imports(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_data JSONB NOT NULL,
  normalized_data JSONB,
  duplicate_of_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  validation_error TEXT,
  action TEXT NOT NULL DEFAULT 'import' CHECK (action IN ('import', 'skip', 'duplicate_override')),
  committed_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 24. transaction_reconciliation
CREATE TABLE public.transaction_reconciliation (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  statement_date DATE NOT NULL,
  statement_balance NUMERIC(19, 4) NOT NULL,
  ledger_balance NUMERIC(19, 4) NOT NULL,
  discrepancy NUMERIC(19, 4) NOT NULL,
  status TEXT NOT NULL DEFAULT 'matched' CHECK (status IN ('matched', 'adjusted', 'disputed')),
  adjustment_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  reconciled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Updated-at triggers
CREATE TRIGGER trg_accounts_updated_at BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_account_balances_updated_at BEFORE UPDATE ON public.account_balances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_account_connections_updated_at BEFORE UPDATE ON public.account_connections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_merchants_updated_at BEFORE UPDATE ON public.merchants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_tags_updated_at BEFORE UPDATE ON public.tags FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_recurring_transactions_updated_at BEFORE UPDATE ON public.recurring_transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transaction_imports_updated_at BEFORE UPDATE ON public.transaction_imports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transaction_splits_updated_at BEFORE UPDATE ON public.transaction_splits FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transaction_attachments_updated_at BEFORE UPDATE ON public.transaction_attachments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Helper function: Signed balance effect of a transaction type
CREATE OR REPLACE FUNCTION public.transaction_balance_delta(
  p_type public.transaction_type,
  p_amount NUMERIC(19, 4),
  p_is_credit_card BOOLEAN DEFAULT FALSE
)
RETURNS NUMERIC(19, 4)
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_type IN ('income', 'refund', 'reimbursement', 'debt_received', 'borrowing') THEN
    RETURN p_amount;
  ELSIF p_type IN ('expense', 'debt_repaid', 'lending') THEN
    RETURN -p_amount;
  ELSE
    RETURN 0;
  END IF;
END;
$$;

-- Atomic Transaction Creation RPC (supports splits + idempotency + balance history)
CREATE OR REPLACE FUNCTION public.create_transaction_atomic(
  p_workspace_id UUID,
  p_account_id UUID,
  p_type public.transaction_type,
  p_amount NUMERIC(19, 4),
  p_currency CHAR(3),
  p_base_amount NUMERIC(19, 4),
  p_base_currency CHAR(3),
  p_exchange_rate NUMERIC(19, 8),
  p_transaction_date DATE,
  p_merchant TEXT,
  p_description TEXT,
  p_category_id UUID,
  p_subcategory_id UUID,
  p_payment_method TEXT,
  p_notes TEXT,
  p_is_reimbursable BOOLEAN,
  p_linked_transaction_id UUID,
  p_idempotency_key TEXT,
  p_splits JSONB DEFAULT '[]'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id UUID;
  v_txn_id UUID;
  v_delta NUMERIC(19, 4);
  v_new_balance NUMERIC(19, 4);
  v_split JSONB;
BEGIN
  IF NOT public.has_workspace_role(p_workspace_id, ARRAY['owner','admin','accountant','member']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Forbidden: insufficient workspace permissions';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.transactions
    WHERE workspace_id = p_workspace_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  PERFORM 1 FROM public.accounts WHERE id = p_account_id AND workspace_id = p_workspace_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found in workspace';
  END IF;

  INSERT INTO public.transactions (
    workspace_id, account_id, type, amount, currency, base_amount, base_currency, exchange_rate,
    transaction_date, merchant, description, category_id, subcategory_id, payment_method, notes,
    is_reimbursable, reimbursement_status, linked_transaction_id, idempotency_key, created_by
  ) VALUES (
    p_workspace_id, p_account_id, p_type, p_amount, p_currency, p_base_amount, p_base_currency, p_exchange_rate,
    p_transaction_date, p_merchant, p_description, p_category_id, p_subcategory_id, p_payment_method, p_notes,
    p_is_reimbursable, CASE WHEN p_is_reimbursable THEN 'pending'::public.reimbursement_status ELSE 'none'::public.reimbursement_status END,
    p_linked_transaction_id, p_idempotency_key, auth.uid()
  )
  RETURNING id INTO v_txn_id;

  FOR v_split IN SELECT * FROM jsonb_array_elements(COALESCE(p_splits, '[]'::jsonb))
  LOOP
    INSERT INTO public.transaction_splits (workspace_id, transaction_id, category_id, amount, notes)
    VALUES (
      p_workspace_id,
      v_txn_id,
      (v_split ->> 'category_id')::UUID,
      (v_split ->> 'amount')::NUMERIC(19, 4),
      v_split ->> 'notes'
    );
  END LOOP;

  v_delta := public.transaction_balance_delta(p_type, p_amount, FALSE);

  UPDATE public.accounts
  SET current_balance = current_balance + v_delta
  WHERE id = p_account_id
  RETURNING current_balance INTO v_new_balance;

  INSERT INTO public.account_balance_history (workspace_id, account_id, balance, delta, reason, reference_transaction_id)
  VALUES (p_workspace_id, p_account_id, v_new_balance, v_delta, p_type::TEXT, v_txn_id);

  RETURN v_txn_id;
END;
$$;

-- Atomic Transfer RPC (linked debit/credit, excluded from income/expense)
CREATE OR REPLACE FUNCTION public.create_transfer_atomic(
  p_workspace_id UUID,
  p_from_account_id UUID,
  p_to_account_id UUID,
  p_amount NUMERIC(19, 4),
  p_currency CHAR(3),
  p_transaction_date DATE,
  p_description TEXT,
  p_is_credit_card_payment BOOLEAN,
  p_idempotency_key TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group_id UUID := gen_random_uuid();
  v_out_txn_id UUID;
  v_in_txn_id UUID;
  v_transfer_id UUID;
  v_from_bal NUMERIC(19, 4);
  v_to_bal NUMERIC(19, 4);
BEGIN
  IF NOT public.has_workspace_role(p_workspace_id, ARRAY['owner','admin','accountant','member']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Forbidden: insufficient workspace permissions';
  END IF;

  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'Source and destination accounts must differ';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT tt.id INTO v_transfer_id
    FROM public.transaction_transfers tt
    JOIN public.transactions t ON t.id = tt.outgoing_transaction_id
    WHERE tt.workspace_id = p_workspace_id AND t.idempotency_key = p_idempotency_key || ':out';
    IF v_transfer_id IS NOT NULL THEN
      RETURN v_transfer_id;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    workspace_id, account_id, type, amount, currency, base_amount, base_currency, exchange_rate,
    transaction_date, description, transfer_group_id, idempotency_key, created_by
  ) VALUES (
    p_workspace_id, p_from_account_id, 'transfer', p_amount, p_currency, p_amount, p_currency, 1,
    p_transaction_date, COALESCE(p_description, 'Account transfer (out)'), v_group_id,
    CASE WHEN p_idempotency_key IS NOT NULL THEN p_idempotency_key || ':out' ELSE NULL END,
    auth.uid()
  )
  RETURNING id INTO v_out_txn_id;

  INSERT INTO public.transactions (
    workspace_id, account_id, type, amount, currency, base_amount, base_currency, exchange_rate,
    transaction_date, description, transfer_group_id, linked_transaction_id, idempotency_key, created_by
  ) VALUES (
    p_workspace_id, p_to_account_id, 'transfer', p_amount, p_currency, p_amount, p_currency, 1,
    p_transaction_date, COALESCE(p_description, 'Account transfer (in)'), v_group_id, v_out_txn_id,
    CASE WHEN p_idempotency_key IS NOT NULL THEN p_idempotency_key || ':in' ELSE NULL END,
    auth.uid()
  )
  RETURNING id INTO v_in_txn_id;

  INSERT INTO public.transaction_transfers (
    workspace_id, from_account_id, to_account_id, outgoing_transaction_id, incoming_transaction_id,
    amount, currency, is_credit_card_payment
  ) VALUES (
    p_workspace_id, p_from_account_id, p_to_account_id, v_out_txn_id, v_in_txn_id,
    p_amount, p_currency, p_is_credit_card_payment
  )
  RETURNING id INTO v_transfer_id;

  UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_from_account_id RETURNING current_balance INTO v_from_bal;
  UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_to_account_id RETURNING current_balance INTO v_to_bal;

  INSERT INTO public.account_balance_history (workspace_id, account_id, balance, delta, reason, reference_transaction_id)
  VALUES
    (p_workspace_id, p_from_account_id, v_from_bal, -p_amount, 'transfer_out', v_out_txn_id),
    (p_workspace_id, p_to_account_id, v_to_bal, p_amount, 'transfer_in', v_in_txn_id);

  RETURN v_transfer_id;
END;
$$;
