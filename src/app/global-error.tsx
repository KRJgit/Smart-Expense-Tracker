'use client';

import * as React from 'react';
import { reportException } from '@/lib/monitoring/sentry';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    void reportException(error, { area: 'global_error_boundary' });
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center text-slate-900">
        <h2 className="text-xl font-semibold">Application Error</h2>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          Please reload or retry. No partial ledger changes were applied.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          Reload view
        </button>
      </body>
    </html>
  );
}
