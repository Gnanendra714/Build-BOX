// Bill Box — Configurable Email Provider Adapter
// Supports:
//   1. Resend HTTP API (EMAIL_PROVIDER=resend, RESEND_API_KEY, EMAIL_FROM)
//   2. Custom SMTP/HTTP Relay endpoint (EMAIL_PROVIDER=smtp_relay, SMTP_RELAY_URL, SMTP_RELAY_TOKEN, EMAIL_FROM)
// Note: Supabase Edge Functions run on Deno without raw outbound TCP on standard ports for some plans.
// Using an HTTP email provider (Resend / Postmark / Brevo / authenticated SMTP HTTP relay) works reliably in production.

export type EmailProviderName = 'resend' | 'smtp_relay' | 'none';

export interface EmailSendRequest {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  status: 'sent' | 'skipped' | 'failed';
  provider: EmailProviderName;
  attempts: number;
  error?: string;
}

export function isValidVerifiedSender(from: string | undefined): boolean {
  if (!from) return false;
  const trimmed = from.trim();
  if (!trimmed) return false;
  // Block placeholder/unverified sandbox sender domains
  if (trimmed.includes('example.com') || trimmed.includes('onboarding@resend.dev')) {
    return false;
  }
  return /^.+@.+\..+$/.test(trimmed) || /^.+\s<.+@.+\..+>$/.test(trimmed);
}

export interface EmailProviderConfig {
  provider: EmailProviderName;
  from: string;
  resendApiKey?: string;
  smtpRelayUrl?: string;
  smtpRelayToken?: string;
}

export function resolveEmailProviderConfig(
  getEnv: (key: string) => string | undefined
): EmailProviderConfig {
  const from = (getEnv('EMAIL_FROM') || '').trim();
  const requested = (getEnv('EMAIL_PROVIDER') || '').trim().toLowerCase();
  const resendApiKey = (getEnv('RESEND_API_KEY') || '').trim();
  const smtpRelayUrl = (getEnv('SMTP_RELAY_URL') || '').trim();
  const smtpRelayToken = (getEnv('SMTP_RELAY_TOKEN') || '').trim();

  if (requested === 'smtp_relay' && smtpRelayUrl && isValidVerifiedSender(from)) {
    return { provider: 'smtp_relay', from, smtpRelayUrl, smtpRelayToken };
  }
  if (resendApiKey && isValidVerifiedSender(from) && (requested === '' || requested === 'resend')) {
    return { provider: 'resend', from, resendApiKey };
  }
  return { provider: 'none', from };
}

export async function sendEmailWithRetry(
  req: EmailSendRequest,
  config: EmailProviderConfig,
  maxAttempts = 2
): Promise<EmailSendResult> {
  if (config.provider === 'none') {
    return {
      status: 'skipped',
      provider: 'none',
      attempts: 0,
      error: 'Email provider or verified EMAIL_FROM is not configured.',
    };
  }

  let lastError = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      let response: Response;
      if (config.provider === 'resend') {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: config.from,
            to: [req.to],
            subject: req.subject,
            html: req.html,
            text: req.text,
          }),
        });
      } else {
        const parsedUrl = new URL(config.smtpRelayUrl!);
        if (parsedUrl.protocol !== 'https:') {
          return {
            status: 'failed',
            provider: config.provider,
            attempts: attempt,
            error: 'SMTP_RELAY_URL must use HTTPS.',
          };
        }
        response = await fetch(parsedUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(config.smtpRelayToken
              ? { Authorization: `Bearer ${config.smtpRelayToken}` }
              : {}),
          },
          body: JSON.stringify({
            from: config.from,
            to: req.to,
            subject: req.subject,
            html: req.html,
            text: req.text,
          }),
        });
      }

      if (response.ok) {
        return { status: 'sent', provider: config.provider, attempts: attempt };
      }

      const body = await response.text();
      lastError = `HTTP ${response.status}: ${body.slice(0, 200)}`;
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }

  return {
    status: 'failed',
    provider: config.provider,
    attempts: maxAttempts,
    error: lastError,
  };
}
