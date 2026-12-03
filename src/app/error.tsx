'use client';

import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { reportException } from '@/lib/monitoring/sentry';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    void reportException(error, { area: 'app_error_boundary' });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-negative-soft text-negative">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-semibold tracking-tight">Something went wrong</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        An unexpected error occurred. Your financial records remain safe on the server.
      </p>
      <Button className="mt-6" onClick={() => reset()}>
        <RotateCcw className="h-4 w-4" />
        Try again
      </Button>
    </div>
  );
}
