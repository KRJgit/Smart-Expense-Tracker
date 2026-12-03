import { getServerEnv } from '@/config/env';

export interface ProviderConnectionInit {
  configured: boolean;
  provider: string | null;
  requiresConsent: boolean;
  consentUrl?: string;
  setupInstructions?: string;
  limitationsNote?: string;
}

export function initiateBankProviderConnection(): ProviderConnectionInit {
  const env = getServerEnv();
  if (!env.BANK_PROVIDER || !env.BANK_PROVIDER_CLIENT_ID || !env.BANK_PROVIDER_CLIENT_SECRET) {
    return {
      configured: false,
      provider: env.BANK_PROVIDER || null,
      requiresConsent: true,
      setupInstructions:
        'Configure BANK_PROVIDER (setu | finvu | plaid | truelayer), BANK_PROVIDER_CLIENT_ID, and BANK_PROVIDER_CLIENT_SECRET. Never store raw internet banking credentials.',
      limitationsNote:
        'Direct bank/UPI sync depends on authorised Account Aggregator (India RBI AA) or Open Banking institution coverage.',
    };
  }

  return {
    configured: true,
    provider: env.BANK_PROVIDER,
    requiresConsent: true,
    limitationsNote:
      'Consent must be approved directly on the regulated bank/Account Aggregator flow.',
  };
}

export function getEmailReceiptIntegrationInfo(): ProviderConnectionInit {
  const env = getServerEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return {
      configured: false,
      provider: 'gmail_readonly',
      requiresConsent: true,
      setupInstructions:
        'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET with read-only receipt query scope (gmail.readonly) and user consent.',
      limitationsNote:
        'Only transaction receipt emails are scanned when explicitly authorized; unrelated emails are never read.',
    };
  }

  return {
    configured: true,
    provider: 'gmail_readonly',
    requiresConsent: true,
  };
}

export function getGoogleSheetsIntegrationInfo(): ProviderConnectionInit {
  const env = getServerEnv();
  if (!env.GOOGLE_SHEETS_CLIENT_ID || !env.GOOGLE_SHEETS_CLIENT_SECRET) {
    return {
      configured: false,
      provider: 'google_sheets',
      requiresConsent: true,
      setupInstructions:
        'Configure GOOGLE_SHEETS_CLIENT_ID and GOOGLE_SHEETS_CLIENT_SECRET to enable explicit report exports to Google Sheets.',
    };
  }

  return {
    configured: true,
    provider: 'google_sheets',
    requiresConsent: true,
  };
}
