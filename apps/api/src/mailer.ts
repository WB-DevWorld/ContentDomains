import nodemailer from 'nodemailer';

/**
 * Outgoing email (M-104). Matlao sends very little mail itself: sign-in, verification and
 * recovery mail belong to AccessLobby. Today the only Matlao mail is the waitlist invite.
 *
 * MATLAO_SMTP_URL is any provider's SMTP address. The provider is Forward Email (M-120):
 * smtps://<alias>%40matlao.com:<generated password>@smtp.forwardemail.net:465, and
 * MATLAO_MAIL_FROM is the sender, for example "Matlao <hello@matlao.com>". Setup steps and the
 * DNS records the domain needs are in auth/README.md. Without both, nothing is sent and invites wait.
 * The worker sends invites when they are due and reports a yes/no to admin pages; the API sends the ones
 * staff press for, the test email (M-212) and alerts (M-172).
 *
 * FORWARDEMAIL_API_TOKEN (M-120 addendum, 18 Dec 2026) sends through Forward Email's HTTPS API
 * (POST https://api.forwardemail.net/v1/emails, the token as the Basic-auth user) instead of SMTP.
 * Hosts that block outgoing mail ports (some providers do on new servers) can still send. When both are
 * set, the API is used.
 */
export type MailMessage = { to: string; subject: string; text: string; html: string };
export type MailSender = (message: MailMessage) => Promise<void>;

export function mailerReady(env: NodeJS.ProcessEnv = process.env): boolean {
  return (apiToken(env) !== null || smtpUrl(env) !== null) && Boolean(env.MATLAO_MAIL_FROM?.trim());
}

function apiToken(env: NodeJS.ProcessEnv): string | null {
  return env.FORWARDEMAIL_API_TOKEN?.trim() || null;
}

type Fetch = (input: string, init: RequestInit) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Forward Email's HTTPS sending API. Errors carry the status only, never the token or body. */
export function forwardEmailApiSender(token: string, from: string, fetcher: Fetch = fetch as Fetch): MailSender {
  const authorization = 'Basic ' + Buffer.from(token + ':').toString('base64');
  return async (message) => {
    const response = await fetcher('https://api.forwardemail.net/v1/emails', {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from, to: message.to, subject: message.subject, text: message.text, html: message.html }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) { await response.text().catch(() => ''); throw new Error('Forward Email API refused the message with status ' + response.status); }
  };
}

function smtpUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.MATLAO_SMTP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'smtp:' || url.protocol === 'smtps:' ? raw : null;
  } catch { return null; }
}

/** Mail that hangs must not hold up the worker. Nodemailer reads options from the address only; ones already there win. */
export function withTimeouts(address: string): string {
  const url = new URL(address);
  for (const [name, ms] of [['connectionTimeout', 20000], ['greetingTimeout', 20000], ['socketTimeout', 30000]] as const) {
    if (!url.searchParams.has(name)) url.searchParams.set(name, String(ms));
  }
  return url.href;
}

/** A sender for this environment, or null when mail is not set up. */
export function smtpSender(env: NodeJS.ProcessEnv = process.env, fetcher?: Fetch): MailSender | null {
  const from = env.MATLAO_MAIL_FROM?.trim();
  if (!from) return null;
  const token = apiToken(env);
  if (token) return forwardEmailApiSender(token, from, fetcher);
  const url = smtpUrl(env);
  if (!url) return null;
  const transport = nodemailer.createTransport(withTimeouts(url));
  return async (message) => { await transport.sendMail({ from, ...message }); };
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
