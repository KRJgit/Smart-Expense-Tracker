import { z } from 'zod';

export const decimalAmountSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^-?\d+(\.\d{1,4})?$/.test(val), 'Enter a valid decimal amount (up to 4 decimals)');

export const positiveAmountSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,4})?$/.test(val) && Number(val) > 0, 'Amount must be greater than zero');

export const createAccountSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(1).max(80),
  accountType: z.enum([
    'cash',
    'savings',
    'current',
    'bank',
    'credit_card',
    'debit_card',
    'wallet',
    'upi',
    'investment',
    'custom',
  ]),
  institution: z.string().max(80).optional().nullable(),
  currency: z.string().length(3).default('INR'),
  openingBalance: decimalAmountSchema.default('0'),
  maskedReference: z.string().max(24).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const splitEntrySchema = z.object({
  categoryId: z.string().uuid(),
  amount: positiveAmountSchema,
  notes: z.string().max(200).optional().nullable(),
});

export const createTransactionSchema = z.object({
  workspaceId: z.string().uuid(),
  accountId: z.string().uuid(),
  type: z.enum([
    'expense',
    'income',
    'transfer',
    'refund',
    'reimbursement',
    'debt_received',
    'debt_repaid',
    'lending',
    'borrowing',
  ]),
  amount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  exchangeRate: z.string().optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().max(120).optional().nullable(),
  description: z.string().max(300).default(''),
  categoryId: z.string().uuid().optional().nullable(),
  subcategoryId: z.string().uuid().optional().nullable(),
  paymentMethod: z.string().max(50).optional().nullable(),
  tags: z.array(z.string().max(40)).max(10).default([]),
  notes: z.string().max(1000).optional().nullable(),
  isReimbursable: z.boolean().default(false),
  linkedTransactionId: z.string().uuid().optional().nullable(),
  idempotencyKey: z.string().min(4).max(128).optional(),
  splits: z.array(splitEntrySchema).default([]),
});

export const createTransferSchema = z.object({
  workspaceId: z.string().uuid(),
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  amount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(300).optional(),
  isCreditCardPayment: z.boolean().default(false),
  idempotencyKey: z.string().min(4).max(128).optional(),
});
