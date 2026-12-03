import { NextRequest } from 'next/server';
import { extractReceiptWithProvider } from '@/lib/ocr/adapter';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('transaction_attachments')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return apiError('RECEIPTS_FETCH_FAILED', error.message, 500);

  const items = await Promise.all(
    (data ?? []).map(async (row) => {
      const { data: signed } = await auth.ctx.supabase.storage
        .from('receipts')
        .createSignedUrl(row.storage_path, 300);
      return {
        ...row,
        signedUrl: signed?.signedUrl ?? null,
      };
    })
  );

  return apiOk(items);
}

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const workspaceId = String(formData.get('workspaceId') || '');
  const transactionId = formData.get('transactionId')
    ? String(formData.get('transactionId'))
    : null;
  const file = formData.get('file');

  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  if (!(file instanceof File)) {
    return apiError('FILE_REQUIRED', 'Receipt image or PDF file is required.', 400);
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return apiError(
      'INVALID_FILE_TYPE',
      'Only JPEG, PNG, WebP, and PDF receipts are permitted.',
      400
    );
  }

  if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
    return apiError('INVALID_FILE_SIZE', 'Receipt must be between 1 byte and 15 MB.', 400);
  }

  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${workspaceId}/${Date.now()}_${safeFileName}`;
  const arrayBuffer = await file.arrayBuffer();
  const fileBuffer = Buffer.from(arrayBuffer);

  const { error: uploadErr } = await auth.ctx.supabase.storage
    .from('receipts')
    .upload(storagePath, fileBuffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return apiError('STORAGE_UPLOAD_FAILED', uploadErr.message, 500);
  }

  const ocrResult = await extractReceiptWithProvider({
    fileBuffer,
    fileName: safeFileName,
    mimeType: file.type,
  });

  const ocrStatus =
    ocrResult.status === 'extracted'
      ? 'extracted'
      : ocrResult.status === 'failed'
        ? 'failed'
        : 'none';

  const { data: attachment, error: dbErr } = await auth.ctx.supabase
    .from('transaction_attachments')
    .insert({
      workspace_id: workspaceId,
      transaction_id: transactionId,
      storage_path: storagePath,
      file_name: safeFileName,
      mime_type: file.type,
      file_size_bytes: file.size,
      ocr_status: ocrStatus,
      ocr_extracted_data: ocrResult.extracted ?? null,
      uploaded_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (dbErr) {
    return apiError('RECEIPT_RECORD_FAILED', dbErr.message, 500);
  }

  const { data: signed } = await auth.ctx.supabase.storage
    .from('receipts')
    .createSignedUrl(storagePath, 300);

  await writeAuditLog({
    workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'receipt.uploaded',
    entityType: 'transaction_attachment',
    entityId: attachment.id,
    summary: { fileName: safeFileName, ocrStatus },
  });

  return apiOk(
    {
      attachment,
      signedUrl: signed?.signedUrl ?? null,
      ocr: ocrResult,
    },
    undefined,
    201
  );
}
