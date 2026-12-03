'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Plug } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface HealthIntegration {
  id: string;
  name: string;
  category: string;
  configured: boolean;
  provider: string | null;
}

const SETUP_DOCS: Record<string, string> = {
  supabase: 'Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.',
  google_oauth: 'Configure Google OAuth client credentials in Supabase Auth Providers.',
  ai: 'Set AI_PROVIDER (openai | gemini) and AI_API_KEY in server environment variables.',
  ocr: 'Set OCR_PROVIDER (mindee | ocr_space) and OCR_API_KEY for automated receipt parsing.',
  exchange_rates: 'Uses Frankfurter ECB rates by default, or set EXCHANGE_RATE_API_KEY.',
  bank_data: 'Set BANK_PROVIDER (setu | finvu | plaid | truelayer) and client credentials. Never stores bank passwords.',
  email: 'Set RESEND_API_KEY and EMAIL_FROM for workspace invitations and alerts.',
  google_sheets: 'Set GOOGLE_SHEETS_CLIENT_ID and GOOGLE_SHEETS_CLIENT_SECRET for manual sheet exports.',
  sentry: 'Set SENTRY_DSN for exception monitoring.',
};

export default function IntegrationsPage() {
  const [items, setItems] = React.useState<HealthIntegration[]>([]);

  React.useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((j) => setItems(j.integrations ?? []));
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations & Provider Health</h1>
        <p className="text-sm text-muted-foreground">
          Live status of configured external providers. Unconfigured integrations never fabricate responses.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <Card key={item.id}>
            <CardHeader className="flex flex-row items-start justify-between pb-2">
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-muted-foreground" />
                <div>
                  <CardTitle className="text-sm">{item.name}</CardTitle>
                  <CardDescription className="capitalize">{item.category}</CardDescription>
                </div>
              </div>
              <Badge variant={item.configured ? 'positive' : 'warning'}>
                {item.configured ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />
                    Configured
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3 w-3" />
                    Not configured
                  </>
                )}
              </Badge>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {SETUP_DOCS[item.id] ?? 'Configure environment credentials to activate.'}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
