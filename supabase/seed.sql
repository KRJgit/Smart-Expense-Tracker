-- Seed supported currencies (INR first-class alongside major global currencies)
INSERT INTO public.currencies (code, name, symbol, decimals, default_locale) VALUES
  ('INR', 'Indian Rupee', '₹', 2, 'en-IN'),
  ('USD', 'US Dollar', '$', 2, 'en-US'),
  ('EUR', 'Euro', '€', 2, 'en-IE'),
  ('GBP', 'British Pound', '£', 2, 'en-GB'),
  ('AED', 'UAE Dirham', 'AED', 2, 'en-AE'),
  ('SGD', 'Singapore Dollar', 'S$', 2, 'en-SG'),
  ('JPY', 'Japanese Yen', '¥', 0, 'ja-JP'),
  ('CAD', 'Canadian Dollar', 'C$', 2, 'en-CA'),
  ('AUD', 'Australian Dollar', 'A$', 2, 'en-AU'),
  ('CHF', 'Swiss Franc', 'CHF', 2, 'de-CH')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  symbol = EXCLUDED.symbol,
  decimals = EXCLUDED.decimals,
  default_locale = EXCLUDED.default_locale;

-- Seed default system expense categories
INSERT INTO public.categories (id, workspace_id, name, kind, icon, color, is_system) VALUES
  ('10000000-0000-4000-8000-000000000001', NULL, 'Housing', 'expense', 'Home', '#0f172a', TRUE),
  ('10000000-0000-4000-8000-000000000002', NULL, 'Food and groceries', 'expense', 'Utensils', '#059669', TRUE),
  ('10000000-0000-4000-8000-000000000003', NULL, 'Transportation', 'expense', 'Car', '#2563eb', TRUE),
  ('10000000-0000-4000-8000-000000000004', NULL, 'Shopping', 'expense', 'ShoppingBag', '#7c3aed', TRUE),
  ('10000000-0000-4000-8000-000000000005', NULL, 'Utilities', 'expense', 'Zap', '#d97706', TRUE),
  ('10000000-0000-4000-8000-000000000006', NULL, 'Healthcare', 'expense', 'HeartPulse', '#dc2626', TRUE),
  ('10000000-0000-4000-8000-000000000007', NULL, 'Education', 'expense', 'GraduationCap', '#0891b2', TRUE),
  ('10000000-0000-4000-8000-000000000008', NULL, 'Entertainment', 'expense', 'Film', '#db2777', TRUE),
  ('10000000-0000-4000-8000-000000000009', NULL, 'Travel', 'expense', 'Plane', '#0284c7', TRUE),
  ('10000000-0000-4000-8000-000000000010', NULL, 'Insurance', 'expense', 'Shield', '#475569', TRUE),
  ('10000000-0000-4000-8000-000000000011', NULL, 'Investments', 'expense', 'TrendingUp', '#16a34a', TRUE),
  ('10000000-0000-4000-8000-000000000012', NULL, 'Subscriptions', 'expense', 'Repeat', '#9333ea', TRUE),
  ('10000000-0000-4000-8000-000000000013', NULL, 'Personal care', 'expense', 'Sparkles', '#e11d48', TRUE),
  ('10000000-0000-4000-8000-000000000014', NULL, 'Family', 'expense', 'Users', '#ea580c', TRUE),
  ('10000000-0000-4000-8000-000000000015', NULL, 'Business expenses', 'expense', 'Briefcase', '#334155', TRUE),
  ('10000000-0000-4000-8000-000000000016', NULL, 'Taxes', 'expense', 'Landmark', '#b91c1c', TRUE),
  ('10000000-0000-4000-8000-000000000017', NULL, 'Other', 'expense', 'MoreHorizontal', '#64748b', TRUE),
  -- Income categories
  ('20000000-0000-4000-8000-000000000001', NULL, 'Salary', 'income', 'Briefcase', '#059669', TRUE),
  ('20000000-0000-4000-8000-000000000002', NULL, 'Business income', 'income', 'Building2', '#0d9488', TRUE),
  ('20000000-0000-4000-8000-000000000003', NULL, 'Freelancing', 'income', 'Laptop', '#2563eb', TRUE),
  ('20000000-0000-4000-8000-000000000004', NULL, 'Interest', 'income', 'Percent', '#16a34a', TRUE),
  ('20000000-0000-4000-8000-000000000005', NULL, 'Dividends', 'income', 'Coins', '#65a30d', TRUE),
  ('20000000-0000-4000-8000-000000000006', NULL, 'Rental income', 'income', 'KeyRound', '#0891b2', TRUE),
  ('20000000-0000-4000-8000-000000000007', NULL, 'Refunds', 'income', 'RotateCcw', '#4f46e5', TRUE),
  ('20000000-0000-4000-8000-000000000008', NULL, 'Other income', 'income', 'PlusCircle', '#64748b', TRUE)
ON CONFLICT (id) DO NOTHING;
