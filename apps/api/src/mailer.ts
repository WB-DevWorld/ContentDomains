import nodemailer from 'nodemailer';

/**
 * Outgoing email (M-104). Matlao sends very little mail itself: sign-in, verification and
 * recovery mail belong to AccessLobby. Today the only Matlao mail is the waitlist invite.
 *
 * MATLAO_SMTP_URL is any provider's SMTP address. The provider is Forward Email (M-120):
 * smtps://<alias>%40matlao.com:<generated password>@smtp.forwardemail.net:465, and
 * MATLAO_MAIL_FROM is the sender, for example "Matlao <hello@matlao.com>". Setup steps and the
 * DNS records the domain needs are in auth/README.md. Without both, nothing is sent and invites wait.
 * Only the worker holds these values; it reports a yes/no to admin pages.
 */
export type MailMessage = { to: string; subject: string; text: string; html: string };
export type MailSender = (message: MailMessage) => Promise<void>;

export function mailerReady(env: NodeJS.ProcessEnv = process.env): boolean {
  return smtpUrl(env) !== null && Boolean(env.MATLAO_MAIL_FROM?.trim());
}

function smtpUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.MATLAO_SMTP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'smtp:' || url.protocol === 'smtps:' ? raw : null;
  } catch { return null; }
}

/** A sender for this environment, or null when mail is not set up. */
export function smtpSender(env: NodeJS.ProcessEnv = process.env): MailSender | null {
  const url = smtpUrl(env);
  const from = env.MATLAO_MAIL_FROM?.trim();
  if (!url || !from) return null;
  const transport = nodemailer.createTransport(url);
  return async (message) => { await transport.sendMail({ from, ...message }); };
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
