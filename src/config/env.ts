import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default('Smart Expense Tracker'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().or(z.literal('')),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().optional().or(z.literal('')),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional().or(z.literal('')),
});

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().or(z.literal('')),
  SUPABASE_DB_URL: z.string().optional().or(z.literal('')),
  GOOGLE_CLIENT_ID: z.string().optional().or(z.literal('')),
  GOOGLE_CLIENT_SECRET: z.string().optional().or(z.literal('')),
  ENCRYPTION_KEY: z.string().optional().or(z.literal('')),
  AI_PROVIDER: z.enum(['openai', 'gemini', 'anthropic', '']).optional(),
  AI_API_KEY: z.string().optional().or(z.literal('')),
  AI_MODEL: z.string().optional().or(z.literal('')),
  OCR_PROVIDER: z.enum(['mindee', 'google_vision', 'ocr_space', '']).optional(),
  OCR_API_KEY: z.string().optional().or(z.literal('')),
  EXCHANGE_RATE_PROVIDER: z
    .enum(['frankfurter', 'exchangerate-api', 'openexchangerates', ''])
    .optional(),
  EXCHANGE_RATE_API_KEY: z.string().optional().or(z.literal('')),
  BANK_PROVIDER: z.enum(['setu', 'finvu', 'plaid', 'truelayer', '']).optional(),
  BANK_PROVIDER_CLIENT_ID: z.string().optional().or(z.literal('')),
  BANK_PROVIDER_CLIENT_SECRET: z.string().optional().or(z.literal('')),
  BANK_PROVIDER_BASE_URL: z.string().optional().or(z.literal('')),
  RESEND_API_KEY: z.string().optional().or(z.literal('')),
  EMAIL_FROM: z.string().optional().or(z.literal('')),
  GOOGLE_SHEETS_CLIENT_ID: z.string().optional().or(z.literal('')),
  GOOGLE_SHEETS_CLIENT_SECRET: z.string().optional().or(z.literal('')),
  VAPID_PRIVATE_KEY: z.string().optional().or(z.literal('')),
  SENTRY_DSN: z.string().optional().or(z.literal('')),
  CRON_SECRET: z.string().optional().or(z.literal('')),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || 'Smart Expense Tracker',
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '',
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || '',
  });
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== 'undefined') {
    throw new Error('getServerEnv() must never be called in client-side code');
  }
  return serverEnvSchema.parse({
    ...getPublicEnv(),
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    SUPABASE_DB_URL: process.env.SUPABASE_DB_URL || '',
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
    ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || '',
    AI_PROVIDER: (process.env.AI_PROVIDER as ServerEnv['AI_PROVIDER']) || '',
    AI_API_KEY: process.env.AI_API_KEY || '',
    AI_MODEL: process.env.AI_MODEL || '',
    OCR_PROVIDER: (process.env.OCR_PROVIDER as ServerEnv['OCR_PROVIDER']) || '',
    OCR_API_KEY: process.env.OCR_API_KEY || '',
    EXCHANGE_RATE_PROVIDER:
      (process.env.EXCHANGE_RATE_PROVIDER as ServerEnv['EXCHANGE_RATE_PROVIDER']) || 'frankfurter',
    EXCHANGE_RATE_API_KEY: process.env.EXCHANGE_RATE_API_KEY || '',
    BANK_PROVIDER: (process.env.BANK_PROVIDER as ServerEnv['BANK_PROVIDER']) || '',
    BANK_PROVIDER_CLIENT_ID: process.env.BANK_PROVIDER_CLIENT_ID || '',
    BANK_PROVIDER_CLIENT_SECRET: process.env.BANK_PROVIDER_CLIENT_SECRET || '',
    BANK_PROVIDER_BASE_URL: process.env.BANK_PROVIDER_BASE_URL || '',
    RESEND_API_KEY: process.env.RESEND_API_KEY || '',
    EMAIL_FROM: process.env.EMAIL_FROM || '',
    GOOGLE_SHEETS_CLIENT_ID: process.env.GOOGLE_SHEETS_CLIENT_ID || '',
    GOOGLE_SHEETS_CLIENT_SECRET: process.env.GOOGLE_SHEETS_CLIENT_SECRET || '',
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
    SENTRY_DSN: process.env.SENTRY_DSN || '',
    CRON_SECRET: process.env.CRON_SECRET || '',
  });
}

export function isSupabaseConfigured(): boolean {
  const pub = getPublicEnv();
  return Boolean(pub.NEXT_PUBLIC_SUPABASE_URL && pub.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export interface IntegrationStatusSummary {
  id: string;
  name: string;
  category: 'core' | 'ai' | 'ocr' | 'banking' | 'email' | 'export' | 'monitoring' | 'currency';
  configured: boolean;
  provider: string | null;
  requiredVars: string[];
  setupNote: string;
}

export function getIntegrationStatuses(): IntegrationStatusSummary[] {
  const env = getServerEnv();
  return [
    {
      id: 'supabase',
      name: 'Supabase PostgreSQL & Auth',
      category: 'core',
      configured: Boolean(
        env.NEXT_PUBLIC_SUPABASE_URL &&
          env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
          env.SUPABASE_SERVICE_ROLE_KEY
      ),
      provider: 'supabase',
      requiredVars: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
      ],
      setupNote: 'Provides cloud PostgreSQL, RLS, Auth, and private Receipt Storage.',
    },
    {
      id: 'google_oauth',
      name: 'Google OAuth Sign-In',
      category: 'core',
      configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      provider: 'google',
      requiredVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
      setupNote: 'Enable Google provider in Supabase Auth Dashboard with redirect callback.',
    },
    {
      id: 'ai',
      name: 'AI Financial Assistant',
      category: 'ai',
      configured: Boolean(env.AI_PROVIDER && env.AI_API_KEY),
      provider: env.AI_PROVIDER || null,
      requiredVars: ['AI_PROVIDER', 'AI_API_KEY'],
      setupNote: 'Supports OpenAI, Gemini, or Anthropic via server-side tool-constrained queries.',
    },
    {
      id: 'ocr',
      name: 'Receipt OCR Extraction',
      category: 'ocr',
      configured: Boolean(env.OCR_PROVIDER && env.OCR_API_KEY),
      provider: env.OCR_PROVIDER || null,
      requiredVars: ['OCR_PROVIDER', 'OCR_API_KEY'],
      setupNote: 'Supports Mindee, Google Vision, or OCR.space for receipt parsing.',
    },
    {
      id: 'exchange_rates',
      name: 'Multi-Currency Exchange Rates',
      category: 'currency',
      configured:
        env.EXCHANGE_RATE_PROVIDER === 'frankfurter' || Boolean(env.EXCHANGE_RATE_API_KEY),
      provider: env.EXCHANGE_RATE_PROVIDER || 'frankfurter',
      requiredVars: ['EXCHANGE_RATE_PROVIDER', 'EXCHANGE_RATE_API_KEY'],
      setupNote: 'Frankfurter ECB rates require no API key; paid providers use EXCHANGE_RATE_API_KEY.',
    },
    {
      id: 'bank_data',
      name: 'Bank & Account Aggregator Sync',
      category: 'banking',
      configured: Boolean(
        env.BANK_PROVIDER && env.BANK_PROVIDER_CLIENT_ID && env.BANK_PROVIDER_CLIENT_SECRET
      ),
      provider: env.BANK_PROVIDER || null,
      requiredVars: ['BANK_PROVIDER', 'BANK_PROVIDER_CLIENT_ID', 'BANK_PROVIDER_CLIENT_SECRET'],
      setupNote:
        'Supports India Account Aggregator (Setu/Finvu) or Plaid/TrueLayer with explicit consent.',
    },
    {
      id: 'email',
      name: 'Transactional Email (Resend)',
      category: 'email',
      configured: Boolean(env.RESEND_API_KEY),
      provider: 'resend',
      requiredVars: ['RESEND_API_KEY', 'EMAIL_FROM'],
      setupNote: 'Sends workspace invitations, budget alerts, and bill reminders.',
    },
    {
      id: 'google_sheets',
      name: 'Google Sheets Export',
      category: 'export',
      configured: Boolean(env.GOOGLE_SHEETS_CLIENT_ID && env.GOOGLE_SHEETS_CLIENT_SECRET),
      provider: 'google_sheets',
      requiredVars: ['GOOGLE_SHEETS_CLIENT_ID', 'GOOGLE_SHEETS_CLIENT_SECRET'],
      setupNote: 'Allows explicit user-initiated export of selected reports to Google Sheets.',
    },
    {
      id: 'sentry',
      name: 'Sentry Error Monitoring',
      category: 'monitoring',
      configured: Boolean(env.SENTRY_DSN),
      provider: 'sentry',
      requiredVars: ['SENTRY_DSN', 'NEXT_PUBLIC_SENTRY_DSN'],
      setupNote: 'Captures production exceptions without logging sensitive financial payloads.',
    },
  ];
}
