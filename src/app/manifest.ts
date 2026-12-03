import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Smart Expense Tracker',
    short_name: 'ExpenseTracker',
    description:
      'Intelligent personal, family, and business financial management with offline-first sync.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f8f9fb',
    theme_color: '#0f172a',
    icons: [
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
