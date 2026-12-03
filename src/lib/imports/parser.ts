import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { Transaction, TransactionType } from '@/types/domain';

export interface ColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  amountColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  currencyColumn?: string;
  merchantColumn?: string;
  externalIdColumn?: string;
}

export interface ParsedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  transactionDate: string | null;
  amount: string | null;
  type: TransactionType;
  currency: string;
  description: string;
  merchant: string | null;
  paymentMethod: string | null;
  externalId: string | null;
  validationError: string | null;
  duplicateCandidateId: string | null;
  duplicateReason: string | null;
}

export function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // Indian / European DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function parseFlexibleAmount(raw: string | undefined): Decimal | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[₹$€£,\s]/g, '')
    .replace(/^\((.+)\)$/, '-$1')
    .trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return new Decimal(cleaned);
}

/**
 * Extracts clean merchant & UPI indicator from Indian bank statement narrations.
 * Examples:
 * - "UPI/DR/432198765432/SWIGGY/HDFC/swiggy@icici"
 * - "UPI-ZOMATO-9988776655@okaxis-PAYMENT"
 */
export function extractUpiDetails(description: string): {
  isUpi: boolean;
  merchant: string | null;
} {
  const upper = description.toUpperCase();
  if (!upper.includes('UPI')) {
    return { isUpi: false, merchant: null };
  }

  const slashParts = description.split('/').map((p) => p.trim()).filter(Boolean);
  if (slashParts.length >= 4 && slashParts[0]?.toUpperCase() === 'UPI') {
    return { isUpi: true, merchant: slashParts[3] || null };
  }

  const dashParts = description.split('-').map((p) => p.trim()).filter(Boolean);
  if (dashParts.length >= 2 && dashParts[0]?.toUpperCase() === 'UPI') {
    return { isUpi: true, merchant: dashParts[1] || null };
  }

  return { isUpi: true, merchant: null };
}

export async function parseStatementFile(params: {
  fileName: string;
  buffer: ArrayBuffer;
}): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const lower = params.fileName.toLowerCase();

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = new TextDecoder('utf-8').decode(params.buffer);
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    const headers = parsed.meta.fields ?? [];
    return { headers, rows: parsed.data };
  }

  if (lower.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(params.buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return { headers: [], rows: [] };

    const headers: string[] = [];
    const rows: Record<string, string>[] = [];

    sheet.eachRow((row, rowNum) => {
      const values = (row.values as Array<unknown>).slice(1).map((v) => {
        if (v === null || v === undefined) return '';
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text);
        return String(v).trim();
      });

      if (rowNum === 1) {
        values.forEach((v, idx) => headers.push(v || `Column_${idx + 1}`));
      } else {
        const record: Record<string, string> = {};
        headers.forEach((h, idx) => {
          record[h] = values[idx] ?? '';
        });
        if (Object.values(record).some((v) => v !== '')) {
          rows.push(record);
        }
      }
    });

    return { headers, rows };
  }

  throw new Error('Unsupported statement format. Upload a .csv or .xlsx file.');
}

export function normalizeAndDetectDuplicates(params: {
  rows: Record<string, string>[];
  mapping: ColumnMapping;
  defaultCurrency: string;
  existingTransactions: Transaction[];
}): ParsedImportRow[] {
  return params.rows.map((raw, index) => {
    const rowNumber = index + 1;
    const rawDate = raw[params.mapping.dateColumn] ?? '';
    const transactionDate = parseFlexibleDate(rawDate);
    const description = (raw[params.mapping.descriptionColumn] ?? '').trim();

    let amountDec: Decimal | null = null;
    let type: TransactionType = 'expense';

    if (params.mapping.debitColumn || params.mapping.creditColumn) {
      const debit = parseFlexibleAmount(
        params.mapping.debitColumn ? raw[params.mapping.debitColumn] : undefined
      );
      const credit = parseFlexibleAmount(
        params.mapping.creditColumn ? raw[params.mapping.creditColumn] : undefined
      );
      if (credit && credit.gt(0)) {
        amountDec = credit;
        type = 'income';
      } else if (debit && debit.gt(0)) {
        amountDec = debit;
        type = 'expense';
      }
    } else if (params.mapping.amountColumn) {
      const signed = parseFlexibleAmount(raw[params.mapping.amountColumn]);
      if (signed) {
        if (signed.lt(0)) {
          amountDec = signed.abs();
          type = 'expense';
        } else if (signed.gt(0)) {
          amountDec = signed;
          type = 'income';
        }
      }
    }

    const currency = (
      (params.mapping.currencyColumn ? raw[params.mapping.currencyColumn] : '') ||
      params.defaultCurrency
    )
      .trim()
      .toUpperCase()
      .slice(0, 3);

    const upi = extractUpiDetails(description);
    const explicitMerchant = params.mapping.merchantColumn
      ? (raw[params.mapping.merchantColumn] ?? '').trim()
      : '';
    const merchant = explicitMerchant || upi.merchant || null;
    const externalId = params.mapping.externalIdColumn
      ? (raw[params.mapping.externalIdColumn] ?? '').trim() || null
      : null;

    let validationError: string | null = null;
    if (!transactionDate) validationError = 'Invalid or missing date';
    else if (!amountDec || amountDec.lte(0)) validationError = 'Invalid or zero amount';
    else if (!description) validationError = 'Missing description';

    let duplicateCandidateId: string | null = null;
    let duplicateReason: string | null = null;

    if (!validationError && amountDec && transactionDate) {
      const normalizedAmt = amountDec.toDecimalPlaces(2).toFixed(2);
      const match = params.existingTransactions.find((t) => {
        const existingAmt = new Decimal(t.amount).toDecimalPlaces(2).toFixed(2);
        const sameAmount = existingAmt === normalizedAmt;
        const sameDate = t.transactionDate === transactionDate;
        const descMatch =
          t.description.toLowerCase() === description.toLowerCase() ||
          (merchant && t.merchant && t.merchant.toLowerCase() === merchant.toLowerCase());
        return sameAmount && sameDate && Boolean(descMatch);
      });

      if (match) {
        duplicateCandidateId = match.id;
        duplicateReason = 'Matches existing transaction date, amount, and merchant/description';
      }
    }

    return {
      rowNumber,
      raw,
      transactionDate,
      amount: amountDec ? amountDec.toFixed(4) : null,
      type,
      currency,
      description,
      merchant,
      paymentMethod: upi.isUpi ? 'upi' : null,
      externalId,
      validationError,
      duplicateCandidateId,
      duplicateReason,
    };
  });
}
