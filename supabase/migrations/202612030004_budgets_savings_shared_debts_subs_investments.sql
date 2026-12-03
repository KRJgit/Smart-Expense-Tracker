-- Phase 2 Migration 0004: Budgets, Savings, Shared Finance, Debts, Subscriptions, Investments

-- 25. budgets
CREATE TABLE public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  period_type TEXT NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('monthly', 'custom')),
  amount_limit NUMERIC(19, 4) NOT NULL CHECK (amount_limit > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  alert_thresholds INTEGER[] NOT NULL DEFAULT '{50,75,90,100}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

-- 26. budget_categories
CREATE TABLE public.budget_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  allocated_amount NUMERIC(19, 4) CHECK (allocated_amount IS NULL OR allocated_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (budget_id, category_id)
);

-- 27. budget_alerts (deduplicates threshold notifications per period)
CREATE TABLE public.budget_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  threshold_percent INTEGER NOT NULL,
  period_key TEXT NOT NULL,
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (budget_id, threshold_percent, period_key)
);

-- 28. savings_goals
CREATE TABLE public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  target_amount NUMERIC(19, 4) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  target_date DATE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 29. savings_contributions
CREATE TABLE public.savings_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  contribution_date DATE NOT NULL DEFAULT CURRENT_DATE,
  linked_transfer_id UUID REFERENCES public.transaction_transfers(id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 30. shared_expenses
CREATE TABLE public.shared_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  total_amount NUMERIC(19, 4) NOT NULL CHECK (total_amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  paid_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  split_method TEXT NOT NULL DEFAULT 'equal' CHECK (split_method IN ('equal', 'exact', 'percentage')),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 31. expense_participants
CREATE TABLE public.expense_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  shared_expense_id UUID NOT NULL REFERENCES public.shared_expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owed_amount NUMERIC(19, 4) NOT NULL CHECK (owed_amount >= 0),
  settled_amount NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (settled_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shared_expense_id, user_id)
);

-- 32. expense_settlements
CREATE TABLE public.expense_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  to_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  settlement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  linked_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 33. debts
CREATE TABLE public.debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  direction public.debt_direction NOT NULL,
  counterparty TEXT NOT NULL,
  principal_amount NUMERIC(19, 4) NOT NULL CHECK (principal_amount > 0),
  outstanding_principal NUMERIC(19, 4) NOT NULL CHECK (outstanding_principal >= 0),
  interest_rate_annual NUMERIC(7, 4) NOT NULL DEFAULT 0 CHECK (interest_rate_annual >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  status public.debt_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 34. debt_repayments
CREATE TABLE public.debt_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  debt_id UUID NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  principal_paid NUMERIC(19, 4) NOT NULL CHECK (principal_paid >= 0),
  interest_paid NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (interest_paid >= 0),
  repayment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  linked_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (principal_paid + interest_paid > 0)
);

-- 35. subscriptions
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  billing_frequency public.recurrence_frequency NOT NULL DEFAULT 'monthly',
  next_payment_date DATE NOT NULL,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  status public.subscription_status NOT NULL DEFAULT 'active',
  auto_detected BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 36. bills
CREATE TABLE public.bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  biller TEXT NOT NULL,
  amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  due_date DATE NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT TRUE,
  frequency public.recurrence_frequency DEFAULT 'monthly',
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'paid', 'overdue', 'cancelled')),
  paid_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 37. bill_reminders
CREATE TABLE public.bill_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  bill_id UUID NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  remind_at TIMESTAMPTZ NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email', 'push')),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bill_id, remind_at, channel)
);

-- 38. investment_accounts
CREATE TABLE public.investment_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  broker_name TEXT NOT NULL,
  account_label TEXT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 39. investment_holdings
CREATE TABLE public.investment_holdings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  investment_account_id UUID REFERENCES public.investment_accounts(id) ON DELETE SET NULL,
  asset_name TEXT NOT NULL,
  symbol TEXT,
  asset_type public.asset_type NOT NULL DEFAULT 'mutual_fund',
  units NUMERIC(19, 6) NOT NULL CHECK (units >= 0),
  average_buy_price NUMERIC(19, 4) NOT NULL CHECK (average_buy_price >= 0),
  current_price NUMERIC(19, 4) NOT NULL CHECK (current_price >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' REFERENCES public.currencies(code),
  valuation_source public.valuation_source NOT NULL DEFAULT 'user_entered',
  last_valued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 40. investment_transactions
CREATE TABLE public.investment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  holding_id UUID NOT NULL REFERENCES public.investment_holdings(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('buy', 'sell', 'dividend', 'fee')),
  units NUMERIC(19, 6) NOT NULL DEFAULT 0,
  price_per_unit NUMERIC(19, 4) NOT NULL DEFAULT 0,
  fees NUMERIC(19, 4) NOT NULL DEFAULT 0,
  total_amount NUMERIC(19, 4) NOT NULL,
  trade_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 41. investment_prices
CREATE TABLE public.investment_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  currency CHAR(3) NOT NULL REFERENCES public.currencies(code),
  price NUMERIC(19, 4) NOT NULL CHECK (price >= 0),
  valuation_source public.valuation_source NOT NULL DEFAULT 'delayed_market',
  price_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (symbol, currency, price_date, valuation_source)
);

-- Updated-at triggers
CREATE TRIGGER trg_budgets_updated_at BEFORE UPDATE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_savings_goals_updated_at BEFORE UPDATE ON public.savings_goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_shared_expenses_updated_at BEFORE UPDATE ON public.shared_expenses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_debts_updated_at BEFORE UPDATE ON public.debts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_bills_updated_at BEFORE UPDATE ON public.bills FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_investment_accounts_updated_at BEFORE UPDATE ON public.investment_accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_investment_holdings_updated_at BEFORE UPDATE ON public.investment_holdings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
