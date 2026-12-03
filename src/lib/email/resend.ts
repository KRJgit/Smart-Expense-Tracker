import { Resend } from 'resend';
import { getServerEnv } from '@/config/env';

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  messageId?: string;
  error?: string;
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailSendResult> {
  const env = getServerEnv();
  if (!env.RESEND_API_KEY) {
    return {
      sent: false,
      configured: false,
      error: 'RESEND_API_KEY is not configured. Email delivery skipped.',
    };
  }

  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const from = env.EMAIL_FROM || 'Smart Expense Tracker <onboarding@resend.dev>';
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });

    if (result.error) {
      return { sent: false, configured: true, error: result.error.message };
    }

    return { sent: true, configured: true, messageId: result.data?.id };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Email send failed',
    };
  }
}
