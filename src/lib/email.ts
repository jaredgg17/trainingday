import { logError, logInfo } from '@/lib/logger';

/**
 * Envío de email con transport abstracto:
 *  - Si hay RESEND_API_KEY → usa la API REST de Resend (sin dependencia npm).
 *  - Si no → modo dev: registra el contenido/enlace en los logs.
 * Nunca lanza: un fallo de email no debe tumbar el flujo (registro, reset…).
 */

interface SendArgs {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail({ to, subject, html, text }: SendArgs): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    logInfo('email/dev', `[DEV EMAIL] para=${to} asunto="${subject}"`, { text });
    return;
  }

  const from = process.env.RESEND_FROM || 'Training Day <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to, subject, html, text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      logError('email/resend', new Error(`Resend respondió ${res.status}`), { detail });
    }
  } catch (err) {
    logError('email/resend', err);
  }
}

function appUrl(): string {
  return process.env.AUTH_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000';
}

function template(title: string, body: string, cta: string, link: string): string {
  return `<div style="font-family:system-ui,sans-serif;background:#020617;color:#e2e8f0;padding:32px;border-radius:12px;max-width:480px;margin:0 auto;">
    <h1 style="color:#a3e635;font-size:20px;margin:0 0 16px;">Training Day</h1>
    <h2 style="font-size:18px;margin:0 0 8px;color:#fff;">${title}</h2>
    <p style="color:#94a3b8;line-height:1.6;margin:0 0 20px;">${body}</p>
    <a href="${link}" style="display:inline-block;background:#a3e635;color:#000;font-weight:bold;padding:12px 22px;border-radius:10px;text-decoration:none;">${cta}</a>
    <p style="color:#64748b;font-size:12px;margin-top:24px;word-break:break-all;">O copia este enlace: ${link}</p>
  </div>`;
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${appUrl()}/reset-password?token=${token}`;
  await sendEmail({
    to,
    subject: 'Restablece tu contraseña — Training Day',
    text: `Restablece tu contraseña con este enlace (expira en 1 hora): ${link}\n\nSi no lo solicitaste, ignora este correo.`,
    html: template(
      'Restablece tu contraseña',
      'Recibimos una solicitud para restablecer tu contraseña. El enlace expira en 1 hora. Si no fuiste tú, ignora este correo.',
      'Restablecer contraseña',
      link
    ),
  });
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${appUrl()}/verify-email?token=${token}`;
  await sendEmail({
    to,
    subject: 'Verifica tu correo — Training Day',
    text: `Verifica tu correo con este enlace: ${link}`,
    html: template(
      'Verifica tu correo',
      'Confirma tu dirección de correo para asegurar tu cuenta de Training Day.',
      'Verificar correo',
      link
    ),
  });
}
