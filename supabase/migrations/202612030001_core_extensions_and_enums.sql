-- Phase 2 Migration 0001: Extensions, Enums, Utilities, Currencies & System Categories

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Enums
CREATE TYPE public.workspace_context AS ENUM ('personal', 'family', 'business');
CREATE TYPE public.workspace_role AS ENUM ('owner', 'admin', 'accountant', 'member', 'viewer');
CREATE TYPE public.membership_status AS ENUM ('active', 'invited', 'suspended');
CREATE TYPE public.invitation_status AS ENUM ('pending', 'accepted', 'declined', 'expired', 'revoked');

CREATE TYPE public.account_type AS ENUM (
  'cash', 'savings', 'current', 'bank', 'credit_card', 'debit_card', 'wallet', 'upi', 'investment', 'custom'
);

CREATE TYPE public.transaction_type AS ENUM (
  'expense', 'income', 'transfer', 'refund', 'reimbursement',
  'debt_received', 'debt_repaid', 'lending', 'borrowing'
);

CREATE TYPE public.transaction_status AS ENUM ('posted', 'pending', 'reconciled', 'reversed');
CREATE TYPE public.recurrence_frequency AS ENUM ('daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom');
CREATE TYPE public.category_kind AS ENUM ('expense', 'income', 'both');
CREATE TYPE public.reimbursement_status AS ENUM ('none', 'pending', 'approved', 'reimbursed');
CREATE TYPE public.debt_direction AS ENUM ('owed_by_me', 'owed_to_me');
CREATE TYPE public.debt_status AS ENUM ('active', 'partially_paid', 'settled');
CREATE TYPE public.subscription_status AS ENUM ('active', 'paused', 'cancelled', 'suggested');
CREATE TYPE public.asset_type AS ENUM ('stock', 'mutual_fund', 'etf', 'fixed_deposit', 'bond', 'other');
CREATE TYPE public.valuation_source AS ENUM ('user_entered', 'imported', 'live_market', 'delayed_market');
CREATE TYPE public.sync_op_status AS ENUM ('pending', 'processing', 'applied', 'conflict', 'failed');

-- Updated-at trigger utility
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 42. currencies
CREATE TABLE public.currencies (
  code CHAR(3) PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimals SMALLINT NOT NULL DEFAULT 2 CHECK (decimals >= 0 AND decimals <= 4),
  default_locale TEXT NOT NULL DEFAULT 'en-US',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 43. exchange_rates
CREATE TABLE public.exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency CHAR(3) NOT NULL REFERENCES public.currencies(code),
  target_currency CHAR(3) NOT NULL REFERENCES public.currencies(code),
  rate NUMERIC(19, 8) NOT NULL CHECK (rate > 0),
  rate_date DATE NOT NULL,
  provider TEXT NOT NULL DEFAULT 'frankfurter',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (base_currency, target_currency, rate_date, provider)
);

CREATE INDEX idx_exchange_rates_lookup
  ON public.exchange_rates (base_currency, target_currency, rate_date DESC);

CREATE TRIGGER trg_currencies_updated_at
  BEFORE UPDATE ON public.currencies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_exchange_rates_updated_at
  BEFORE UPDATE ON public.exchange_rates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
