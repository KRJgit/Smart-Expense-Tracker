import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import type { Transaction } from '@/types/domain';

export interface ExportReportMetadata {
  workspaceName: string;
  currency: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
}

export function generateTransactionsCsv(
  transactions: Transaction[],
  meta: ExportReportMetadata
): string {
  const headerComment = `# Smart Expense Tracker Export | Workspace: ${meta.workspaceName} | Currency: ${meta.currency} | Period: ${meta.startDate} to ${meta.endDate} | Generated: ${meta.generatedAt}\n`;
  const rows = transactions.map((t) => ({
    Date: t.transactionDate,
    Type: t.type,
    Merchant: t.merchant ?? '',
    Description: t.description,
    Category: t.categoryName ?? 'Uncategorized',
    Account: t.accountName ?? t.accountId,
    Amount: t.amount,
    Currency: t.currency,
    BaseAmount: t.baseAmount,
    BaseCurrency: t.baseCurrency,
    Status: t.status,
  }));
  return headerComment + Papa.unparse(rows);
}

export async function generateTransactionsXlsx(
  transactions: Transaction[],
  meta: ExportReportMetadata
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Smart Expense Tracker';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Transactions');
  sheet.addRow([`Workspace: ${meta.workspaceName}`, `Currency: ${meta.currency}`]);
  sheet.addRow([`Period: ${meta.startDate} to ${meta.endDate}`, `Generated: ${meta.generatedAt}`]);
  sheet.addRow([]);
  const headerRow = sheet.addRow([
    'Date',
    'Type',
    'Merchant',
    'Description',
    'Category',
    'Account',
    'Amount',
    'Currency',
    'Base Amount',
    'Status',
  ]);
  headerRow.font = { bold: true };

  for (const t of transactions) {
    sheet.addRow([
      t.transactionDate,
      t.type,
      t.merchant ?? '',
      t.description,
      t.categoryName ?? 'Uncategorized',
      t.accountName ?? t.accountId,
      Number(t.amount),
      t.currency,
      Number(t.baseAmount),
      t.status,
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export function generateTransactionsPdf(
  transactions: Transaction[],
  meta: ExportReportMetadata
): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(16);
  doc.text(`Smart Expense Tracker — ${meta.workspaceName}`, 14, 16);
  doc.setFontSize(10);
  doc.text(
    `Period: ${meta.startDate} to ${meta.endDate}  |  Base Currency: ${meta.currency}  |  Generated: ${meta.generatedAt}`,
    14,
    23
  );

  autoTable(doc, {
    startY: 29,
    head: [['Date', 'Type', 'Merchant', 'Description', 'Category', 'Amount', 'Currency', 'Status']],
    body: transactions.map((t) => [
      t.transactionDate,
      t.type,
      t.merchant ?? '—',
      t.description.slice(0, 35),
      t.categoryName ?? 'Uncategorized',
      t.amount,
      t.currency,
      t.status,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}
