export type WorkspaceRole = 'owner' | 'admin' | 'accountant' | 'member' | 'viewer';

export interface NavItem {
  title: string;
  href: string;
  icon: string;
  badge?: string;
  contexts?: Array<'personal' | 'family' | 'business'>;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const DASHBOARD_NAV_SECTIONS: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { title: 'Dashboard', href: '/dashboard', icon: 'LayoutDashboard' },
      { title: 'Analytics', href: '/analytics', icon: 'BarChart3' },
      { title: 'AI Assistant', href: '/assistant', icon: 'Sparkles' },
    ],
  },
  {
    label: 'Money & Ledger',
    items: [
      { title: 'Transactions', href: '/transactions', icon: 'ArrowLeftRight' },
      { title: 'Accounts', href: '/accounts', icon: 'Wallet' },
      { title: 'Receipts & OCR', href: '/receipts', icon: 'Receipt' },
      { title: 'Import Data', href: '/imports', icon: 'Upload' },
    ],
  },
  {
    label: 'Planning & Wealth',
    items: [
      { title: 'Budgets', href: '/budgets', icon: 'PieChart' },
      { title: 'Savings Goals', href: '/savings', icon: 'Target' },
      { title: 'Subscriptions & Bills', href: '/subscriptions', icon: 'CalendarClock' },
      { title: 'Debts & Lending', href: '/debts', icon: 'HandCoins' },
      { title: 'Investments', href: '/investments', icon: 'TrendingUp' },
    ],
  },
  {
    label: 'Workspace & Tools',
    items: [
      {
        title: 'Shared & Family',
        href: '/shared',
        icon: 'Users',
        contexts: ['family', 'business'],
      },
      { title: 'Reports & Export', href: '/reports', icon: 'FileSpreadsheet' },
      { title: 'Integrations', href: '/integrations', icon: 'Plug' },
      { title: 'Notifications', href: '/notifications', icon: 'Bell' },
      { title: 'Settings', href: '/settings', icon: 'Settings' },
    ],
  },
];

export const MOBILE_PRIMARY_NAV: NavItem[] = [
  { title: 'Home', href: '/dashboard', icon: 'LayoutDashboard' },
  { title: 'Ledger', href: '/transactions', icon: 'ArrowLeftRight' },
  { title: 'Budgets', href: '/budgets', icon: 'PieChart' },
  { title: 'Accounts', href: '/accounts', icon: 'Wallet' },
  { title: 'AI', href: '/assistant', icon: 'Sparkles' },
];
