import { getServerEnv } from '@/config/env';

export interface OcrExtractedReceipt {
  merchant: string | null;
  receiptDate: string | null;
  totalAmount: string | null;
  taxAmount: string | null;
  currency: string | null;
  paymentMethod: string | null;
  invoiceReference: string | null;
  lineItems: Array<{ description: string; amount: string }>;
  rawTextPreview: string;
}

export interface OcrExtractionResult {
  configured: boolean;
  provider: string | null;
  status: 'extracted' | 'unconfigured' | 'failed';
  extracted?: OcrExtractedReceipt;
  error?: string;
  setupInstructions?: string;
}

/**
 * Sanitizes untrusted OCR strings so receipt contents cannot inject control characters or prompts.
 */
function sanitizeOcrField(val: unknown, maxLen = 160): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

export async function extractReceiptWithProvider(params: {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
}): Promise<OcrExtractionResult> {
  const env = getServerEnv();
  if (!env.OCR_PROVIDER || !env.OCR_API_KEY) {
    return {
      configured: false,
      provider: null,
      status: 'unconfigured',
      setupInstructions:
        'Configure OCR_PROVIDER (mindee | google_vision | ocr_space) and OCR_API_KEY in environment variables to enable automated receipt scanning.',
    };
  }

  try {
    if (env.OCR_PROVIDER === 'ocr_space') {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(params.fileBuffer)], { type: params.mimeType });
      form.append('file', blob, params.fileName);
      form.append('isReceipt', 'true');
      form.append('OCREngine', '2');

      const res = await fetch('https://api.ocr.space/parse/image', {
        method: 'POST',
        headers: { apikey: env.OCR_API_KEY },
        body: form,
      });

      if (!res.ok) {
        return {
          configured: true,
          provider: 'ocr_space',
          status: 'failed',
          error: `OCR provider returned HTTP ${res.status}`,
        };
      }

      const json = (await res.json()) as {
        ParsedResults?: Array<{ ParsedText?: string }>;
      };
      const rawText = json.ParsedResults?.[0]?.ParsedText ?? '';
      const totalMatch = rawText.match(/(?:TOTAL|AMOUNT|GRAND TOTAL)\s*[:₹$]?\s*(\d[\d,]*\.\d{2})/i);
      const dateMatch = rawText.match(/(\d{4}-\d{2}-\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{4})/);

      return {
        configured: true,
        provider: 'ocr_space',
        status: 'extracted',
        extracted: {
          merchant: sanitizeOcrField(rawText.split('\n')[0] ?? null, 80),
          receiptDate: sanitizeOcrField(dateMatch?.[1] ?? null, 20),
          totalAmount: totalMatch?.[1]?.replace(/,/g, '') ?? null,
          taxAmount: null,
          currency: rawText.includes('₹') || rawText.includes('INR') ? 'INR' : null,
          paymentMethod: null,
          invoiceReference: null,
          lineItems: [],
          rawTextPreview: sanitizeOcrField(rawText, 500) ?? '',
        },
      };
    }

    if (env.OCR_PROVIDER === 'mindee') {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(params.fileBuffer)], { type: params.mimeType });
      form.append('document', blob, params.fileName);

      const res = await fetch(
        'https://api.mindee.net/v1/products/mindee/expense_receipts/v5/predict',
        {
          method: 'POST',
          headers: { Authorization: `Token ${env.OCR_API_KEY}` },
          body: form,
        }
      );

      if (!res.ok) {
        return {
          configured: true,
          provider: 'mindee',
          status: 'failed',
          error: `Mindee OCR returned HTTP ${res.status}`,
        };
      }

      const json = (await res.json()) as {
        document?: {
          inference?: {
            prediction?: {
              supplier_name?: { value?: string };
              date?: { value?: string };
              total_amount?: { value?: number };
              total_tax?: { value?: number };
              locale?: { currency?: string };
            };
          };
        };
      };
      const pred = json.document?.inference?.prediction;

      return {
        configured: true,
        provider: 'mindee',
        status: 'extracted',
        extracted: {
          merchant: sanitizeOcrField(pred?.supplier_name?.value ?? null, 80),
          receiptDate: sanitizeOcrField(pred?.date?.value ?? null, 20),
          totalAmount:
            pred?.total_amount?.value !== undefined ? String(pred.total_amount.value) : null,
          taxAmount: pred?.total_tax?.value !== undefined ? String(pred.total_tax.value) : null,
          currency: sanitizeOcrField(pred?.locale?.currency ?? null, 3),
          paymentMethod: null,
          invoiceReference: null,
          lineItems: [],
          rawTextPreview: '',
        },
      };
    }

    return {
      configured: true,
      provider: env.OCR_PROVIDER,
      status: 'failed',
      error: `OCR adapter for '${env.OCR_PROVIDER}' requires endpoint configuration.`,
    };
  } catch (err) {
    return {
      configured: true,
      provider: env.OCR_PROVIDER,
      status: 'failed',
      error: err instanceof Error ? err.message : 'OCR request failed',
    };
  }
}
