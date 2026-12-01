import nodemailer from 'nodemailer';

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'unconfigured';
  fromAddress: string;
  message: string;
}

export interface SendEmailResult {
  sent: boolean;
  configured: boolean;
  provider: 'smtp' | 'resend' | 'unconfigured';
  messageId?: string;
  error?: string;
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;
  return { host, port, user, pass };
}

function getResendApiKey(): string {
  return (process.env.RESEND_API_KEY || '').trim();
}

export function getFromEmail(): string {
  return (process.env.EMAIL_FROM || 'CodePilot AI <no-reply@codepilot.dev>').trim();
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const fromAddress = getFromEmail();
  if (getResendApiKey()) {
    return {
      configured: true,
      provider: 'resend',
      fromAddress,
      message: 'Resend transactional email delivery is active.',
    };
  }
  const smtp = getSmtpConfig();
  if (smtp) {
    return {
      configured: true,
      provider: 'smtp',
      fromAddress,
      message: `SMTP email delivery active via ${smtp.host}:${smtp.port}.`,
    };
  }
  return {
    configured: false,
    provider: 'unconfigured',
    fromAddress,
    message:
      'Transactional email (SMTP_* or RESEND_API_KEY) is not configured in Secrets. Verification and password reset emails cannot be dispatched externally until configured.',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendEmailResult> {
  const from = getFromEmail();
  const resendKey = getResendApiKey();
  if (resendKey) {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!resp.ok) {
      return {
        sent: false,
        configured: true,
        provider: 'resend',
        error: data.message || `Resend returned HTTP ${resp.status}`,
      };
    }
    return {
      sent: true,
      configured: true,
      provider: 'resend',
      messageId: data.id,
    };
  }

  const smtp = getSmtpConfig();
  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
    });
    const info = await transporter.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return {
      sent: true,
      configured: true,
      provider: 'smtp',
      messageId: info.messageId,
    };
  }

  return {
    sent: false,
    configured: false,
    provider: 'unconfigured',
    error:
      'Transactional email provider is not configured (set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in Secrets).',
  };
}

export async function sendVerificationLinkEmail(params: {
  to: string;
  name: string;
  verificationUrl: string;
}): Promise<SendEmailResult> {
  const safeName = escapeHtml(params.name || 'Developer');
  const safeUrl = escapeHtml(params.verificationUrl);
  return sendTransactionalEmail({
    to: params.to,
    subject: 'Verify your email to activate CodePilot AI',
    text: `Hello ${params.name || 'Developer'},\n\nVerify your email address to activate your CodePilot AI workspace:\n${params.verificationUrl}\n\nThis verification link expires automatically.`,
    html: `
      <div style="font-family: Inter, system-ui, sans-serif; max-width: 560px; margin: 0 auto; padding: 28px; background: #0f172a; color: #f8fafc; border-radius: 16px;">
        <h2 style="margin: 0 0 12px; color: #c4b5fd;">Verify your CodePilot AI account</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1;">Hello ${safeName},</p>
        <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1;">
          Click the button below to verify your email address and unlock your CodePilot AI Multi-Agent Refactoring &amp; AST Studio.
        </p>
        <div style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; padding: 12px 22px; background: #7c3aed; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 10px;">
            Verify Email &amp; Activate Account
          </a>
        </div>
        <p style="font-size: 12px; color: #94a3b8; word-break: break-all;">Or copy this link: ${safeUrl}</p>
      </div>
    `,
  });
}

export async function sendPasswordResetLinkEmail(params: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<SendEmailResult> {
  const safeName = escapeHtml(params.name || 'Developer');
  const safeUrl = escapeHtml(params.resetUrl);
  return sendTransactionalEmail({
    to: params.to,
    subject: 'CodePilot AI — Password Reset Request',
    text: `Hello ${params.name || 'Developer'},\n\nReset your CodePilot AI password using this one-time link:\n${params.resetUrl}\n\nIf you did not request this, ignore this email.`,
    html: `
      <div style="font-family: Inter, system-ui, sans-serif; max-width: 560px; margin: 0 auto; padding: 28px; background: #0f172a; color: #f8fafc; border-radius: 16px;">
        <h2 style="margin: 0 0 12px; color: #38bdf8;">Reset your CodePilot AI password</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1;">Hello ${safeName},</p>
        <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1;">
          A password reset was requested for your account. Use the secure one-time link below to choose a new password.
        </p>
        <div style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; padding: 12px 22px; background: #0284c7; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 10px;">
            Reset Password
          </a>
        </div>
        <p style="font-size: 12px; color: #94a3b8; word-break: break-all;">Or copy this link: ${safeUrl}</p>
      </div>
    `,
  });
}
