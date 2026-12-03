# Smart Expense Tracker — User Guide

## Operating Contexts
Switch seamlessly between **Personal**, **Family**, and **Business** workspaces from the top workspace selector:
- **Personal:** Individual accounts, cards, budgets, savings goals, investments, and debts.
- **Family:** Shared household expenses, equal/percentage/exact splits, member permissions, and settlements.
- **Business:** Multi-role collaboration (`owner`, `admin`, `accountant`, `member`, `viewer`), reimbursable expenses, and exports.

## Core Workflows
1. **Transactions & Splits:** Use **Transactions -> Add Transaction** to log expenses, income, refunds, or multi-category split transactions. Split rows must sum exactly to the parent transaction amount.
2. **Transfers & Credit Cards:** Use **Accounts -> Transfer / Card Payment** to move funds between owned accounts or pay a credit card bill without double-counting expenses or inflating income.
3. **Statement Imports (India & Global):** Upload `.csv` or `.xlsx` bank statements under **Import Data**. UPI narrations (`UPI/DR/...`) automatically extract merchant names and flag potential duplicates for review.
4. **Offline Mode:** When offline, new transactions save into IndexedDB and display a **Pending Sync** badge. Upon reconnection, the sync queue automatically reconciles with the server.
5. **AI Assistant:** Ask natural-language questions on **AI Assistant**; answers are grounded in authorized workspace query tools.
