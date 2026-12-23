// Bill Box — HTML-Escaped Reminder Email Template (Deno Edge Function)
// Escapes all user-supplied values to prevent HTML/XSS injection.

export function escapeHtml(input: string): string {
  return String(input || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildReminderEmailHtml(params: {
  userName: string;
  title: string;
  message: string;
  relatedName: string;
  dueDate: string;
  categoryLabel: string;
  appUrl: string;
}): string {
  const safeName = escapeHtml(params.userName || 'there');
  const safeTitle = escapeHtml(params.title);
  const safeMessage = escapeHtml(params.message);
  const safeRelated = escapeHtml(params.relatedName);
  const safeDueDate = escapeHtml(params.dueDate);
  const safeCategory = escapeHtml(params.categoryLabel);
  const safeUrl = isSafeHttpUrl(params.appUrl) ? escapeHtml(params.appUrl) : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="background:#0f172a;padding:18px 24px;">
          <span style="color:#ffffff;font-weight:700;font-size:16px;letter-spacing:-0.01em;">Bill Box</span>
          <span style="color:#94a3b8;font-size:12px;margin-left:8px;">Smart Reminder</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px 0;font-size:13px;color:#475569;">Hi ${safeName},</p>
          <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#f5f3ff;color:#5b21b6;font-size:11px;font-weight:600;margin-bottom:10px;">
            ${safeCategory}
          </div>
          <h1 style="margin:0 0 10px 0;font-size:18px;line-height:1.3;color:#0f172a;">${safeTitle}</h1>
          <p style="margin:0 0 18px 0;font-size:14px;line-height:1.55;color:#334155;">${safeMessage}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:20px;">
            <tr>
              <td style="font-size:12px;color:#64748b;padding:2px 0;">Record</td>
              <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:2px 0;">${safeRelated}</td>
            </tr>
            <tr>
              <td style="font-size:12px;color:#64748b;padding:2px 0;">Due / Expiry Date</td>
              <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:2px 0;">${safeDueDate}</td>
            </tr>
          </table>
          ${
            safeUrl
              ? `<a href="${safeUrl}" style="display:inline-block;background:#5b21b6;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:8px;">Open Bill Box</a>`
              : ''
          }
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8;">
          Every bill remembered. Every warranty protected. Every payment on time.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
