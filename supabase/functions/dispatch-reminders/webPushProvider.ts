// Bill Box — Server-Side Web Push Provider Adapter (VAPID + RFC 8291 via npm:web-push)
// Kept free of Deno globals and npm: specifiers so unit tests can import and verify it directly.

export interface PushSubscriptionRow {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushConfig {
  enabled: boolean;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  subject: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface WebPushSendError {
  statusCode?: number;
  body?: string;
  message?: string;
}

export type WebPushSenderFn = (
  subscription: PushSubscriptionRow,
  payloadJson: string,
  config: WebPushConfig
) => Promise<void>;

export interface WebPushBatchResult {
  status: 'sent' | 'skipped' | 'failed';
  sentCount: number;
  failedCount: number;
  attempts: number;
  staleEndpoints: string[];
  error?: string;
}

export function isValidVapidSubject(subject: string | undefined): boolean {
  if (!subject) return false;
  const trimmed = subject.trim();
  if (!trimmed) return false;
  if (/example\.com/i.test(trimmed)) return false;
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function isValidPushEndpoint(endpoint: string | undefined): boolean {
  if (!endpoint) return false;
  try {
    const url = new URL(endpoint.trim());
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    // Reject loopback and obvious private/link-local hosts
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '127.0.0.1' ||
      host === '::1' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return Boolean(host);
  } catch {
    return false;
  }
}

export function resolveWebPushConfig(
  getEnv: (key: string) => string | undefined
): WebPushConfig {
  const vapidPublicKey = (getEnv('WEB_PUSH_VAPID_PUBLIC_KEY') || '').trim();
  const vapidPrivateKey = (getEnv('WEB_PUSH_VAPID_PRIVATE_KEY') || '').trim();
  const subject = (getEnv('WEB_PUSH_SUBJECT') || '').trim();

  if (!vapidPublicKey || !vapidPrivateKey || !isValidVapidSubject(subject)) {
    return {
      enabled: false,
      vapidPublicKey,
      vapidPrivateKey,
      subject,
    };
  }

  return {
    enabled: true,
    vapidPublicKey,
    vapidPrivateKey,
    subject,
  };
}

export function shouldDeleteSubscription(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}

export function shouldRetryPushStatus(statusCode: number | undefined): boolean {
  if (statusCode === undefined) return true;
  return statusCode === 429 || statusCode >= 500;
}

export function buildPushPayload(input: {
  title: string;
  message: string;
  targetSection: string;
  reminderId: string;
}): WebPushPayload {
  const safePath = ['warranties', 'emis', 'cards'].includes(input.targetSection)
    ? `/?section=${input.targetSection}`
    : '/';
  return {
    title: input.title,
    body: input.message,
    url: safePath,
    tag: `billbox-${input.reminderId}`.slice(0, 120),
  };
}

export function computeDeliveryStatus(
  emailStatus: 'sent' | 'skipped' | 'failed',
  pushStatus: 'sent' | 'skipped' | 'failed'
): 'sent' | 'partial' | 'failed' | 'skipped' {
  const emailSent = emailStatus === 'sent';
  const pushSent = pushStatus === 'sent';
  const emailFailed = emailStatus === 'failed';
  const pushFailed = pushStatus === 'failed';

  if (emailSent && pushSent) return 'sent';
  if ((emailSent && pushFailed) || (pushSent && emailFailed)) return 'partial';
  if (emailSent || pushSent) return 'sent';
  if (emailFailed || pushFailed) return 'failed';
  return 'skipped';
}

export async function sendWebPushToSubscriptions(
  subscriptions: PushSubscriptionRow[],
  payload: WebPushPayload,
  config: WebPushConfig,
  sender: WebPushSenderFn,
  maxAttempts = 2,
  retryDelayMs = 250
): Promise<WebPushBatchResult> {
  if (!config.enabled) {
    return {
      status: 'skipped',
      sentCount: 0,
      failedCount: 0,
      attempts: 0,
      staleEndpoints: [],
      error: 'Web Push VAPID secrets are not configured.',
    };
  }

  if (subscriptions.length === 0) {
    return {
      status: 'skipped',
      sentCount: 0,
      failedCount: 0,
      attempts: 0,
      staleEndpoints: [],
      error: 'No active push subscriptions registered.',
    };
  }

  const payloadJson = JSON.stringify(payload);
  let sentCount = 0;
  let failedCount = 0;
  let totalAttempts = 0;
  const staleEndpoints: string[] = [];
  const errors: string[] = [];

  for (const sub of subscriptions) {
    if (!isValidPushEndpoint(sub.endpoint) || !sub.p256dh || !sub.auth) {
      failedCount += 1;
      staleEndpoints.push(sub.endpoint);
      errors.push('Invalid push subscription endpoint or keys.');
      continue;
    }

    let delivered = false;
    let lastError = '';

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      totalAttempts += 1;
      try {
        await sender(sub, payloadJson, config);
        delivered = true;
        sentCount += 1;
        break;
      } catch (err) {
        const pushErr = err as WebPushSendError;
        const code = typeof pushErr?.statusCode === 'number' ? pushErr.statusCode : undefined;
        lastError =
          code !== undefined
            ? `HTTP ${code}: ${(pushErr.body || pushErr.message || 'Push failed').slice(0, 120)}`
            : (pushErr?.message || String(err)).slice(0, 120);

        if (shouldDeleteSubscription(code)) {
          staleEndpoints.push(sub.endpoint);
          break;
        }
        if (!shouldRetryPushStatus(code)) {
          break;
        }
        if (attempt < maxAttempts && retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
        }
      }
    }

    if (!delivered) {
      failedCount += 1;
      if (lastError) errors.push(lastError);
    }
  }

  const status: 'sent' | 'skipped' | 'failed' =
    sentCount > 0 ? 'sent' : failedCount > 0 ? 'failed' : 'skipped';

  return {
    status,
    sentCount,
    failedCount,
    attempts: totalAttempts,
    staleEndpoints: Array.from(new Set(staleEndpoints)),
    ...(errors.length > 0 ? { error: errors.join('; ').slice(0, 300) } : {}),
  };
}
