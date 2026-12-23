// Bill Box — Scheduled Reminder Dispatcher (Supabase Edge Function)
// Trigger daily via pg_cron + pg_net with header: x-cron-secret: <CRON_SECRET>
// Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server — never exposed to browsers.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import webpush from 'npm:web-push@3.6.7';
import {
  buildUserReminders,
  type CardRow,
  type EmiRow,
  type ProductRow,
  type ProfileRow,
} from './reminderEngine.ts';
import { buildReminderEmailHtml } from './emailTemplate.ts';
import {
  resolveEmailProviderConfig,
  sendEmailWithRetry,
} from './emailProvider.ts';
import {
  buildPushPayload,
  computeDeliveryStatus,
  resolveWebPushConfig,
  sendWebPushToSubscriptions,
  type PushSubscriptionRow,
} from './webPushProvider.ts';

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }

  const cronSecret = Deno.env.get('CRON_SECRET') || '';
  const providedSecret = req.headers.get('x-cron-secret') || '';
  if (!cronSecret || !timingSafeEqual(cronSecret, providedSecret)) {
    return json(401, { error: 'Unauthorized' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, { error: 'Missing Supabase server configuration' });
  }

  const appUrl = Deno.env.get('APP_URL') || '';
  const emailConfig = resolveEmailProviderConfig((k) => Deno.env.get(k));
  const webPushConfig = resolveWebPushConfig((k) => Deno.env.get(k));
  if (webPushConfig.enabled) {
    webpush.setVapidDetails(
      webPushConfig.subject,
      webPushConfig.vapidPublicKey,
      webPushConfig.vapidPrivateKey
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profiles, error: profileErr } = await admin
    .from('profiles')
    .select('id, email, display_name, currency, timezone');

  if (profileErr) {
    return json(500, { error: profileErr.message });
  }

  const { data: allPrefs, error: prefsErr } = await admin
    .from('notification_preferences')
    .select('*');
  if (prefsErr) {
    return json(500, { error: prefsErr.message });
  }
  const prefsByUser = new Map<string, Record<string, unknown>>();
  for (const row of allPrefs || []) {
    prefsByUser.set(String((row as { user_id: string }).user_id), row as Record<string, unknown>);
  }

  let createdCount = 0;
  let emailsSent = 0;
  let emailsFailed = 0;
  let pushesSent = 0;
  let pushesFailed = 0;
  let staleSubscriptionsRemoved = 0;
  let skippedDuplicates = 0;

  for (const rawProfile of profiles || []) {
    const p = rawProfile as {
      id: string;
      email: string;
      display_name: string;
      currency: string;
      timezone: string;
    };
    const pref = prefsByUser.get(p.id) || {};
    const profile: ProfileRow = {
      id: p.id,
      email: p.email,
      display_name: p.display_name,
      currency: p.currency || 'INR',
      timezone: String(pref.timezone || p.timezone || 'Asia/Kolkata'),
      warranty_reminders_enabled: pref.warranty_reminders_enabled !== false,
      emi_reminders_enabled: pref.emi_reminders_enabled !== false,
      card_reminders_enabled: pref.card_reminders_enabled !== false,
      email_reminders_enabled: Boolean(pref.email_reminders_enabled),
      push_reminders_enabled: Boolean(pref.push_reminders_enabled),
      reminder_intervals: Array.isArray(pref.reminder_intervals)
        ? (pref.reminder_intervals as number[])
        : [30, 7, 3, 1, 0],
    };

    const [productsResult, emisResult, cardsResult] = await Promise.all([
      admin
        .from('products')
        .select('id, user_id, name, warranty_months, warranty_expiry_date')
        .eq('user_id', profile.id),
      admin
        .from('emis')
        .select(
          'id, user_id, loan_name, monthly_amount, first_due_date, start_date, due_day, total_instalments, paid_instalments, status'
        )
        .eq('user_id', profile.id),
      admin
        .from('credit_cards')
        .select('id, user_id, bank_name, nickname, last_four, due_day, outstanding_amount, last_paid_cycle')
        .eq('user_id', profile.id),
    ]);
    const dataErr =
      productsResult.error || emisResult.error || cardsResult.error;
    if (dataErr) {
      return json(500, { error: dataErr.message, userId: profile.id });
    }

    const reminders = buildUserReminders(
      profile,
      (productsResult.data || []) as ProductRow[],
      (emisResult.data || []) as EmiRow[],
      (cardsResult.data || []) as CardRow[]
    );

    if (reminders.length === 0) continue;

    let userSubscriptions: PushSubscriptionRow[] = [];
    let pushSubLoadError = '';
    if (profile.push_reminders_enabled && webPushConfig.enabled) {
      const { data: subRows, error: subErr } = await admin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', profile.id);
      if (subErr) {
        pushSubLoadError = subErr.message;
      } else {
        userSubscriptions = (subRows || []) as PushSubscriptionRow[];
      }
    }

    const { data: existing, error: existingErr } = await admin
      .from('notifications')
      .select('id')
      .eq('user_id', profile.id)
      .in(
        'id',
        reminders.map((r) => r.id)
      );
    if (existingErr) {
      return json(500, { error: existingErr.message, userId: profile.id });
    }
    const existingIds = new Set((existing || []).map((row: { id: string }) => row.id));

    for (const r of reminders) {
      if (existingIds.has(r.id)) {
        skippedDuplicates += 1;
        continue;
      }

      let emailStatus: 'sent' | 'skipped' | 'failed' = 'skipped';
      let emailAttempts = 0;
      const errorParts: string[] = [];

      if (profile.email_reminders_enabled && profile.email) {
        const html = buildReminderEmailHtml({
          userName: profile.display_name,
          title: r.title,
          message: r.message,
          relatedName: r.relatedName,
          dueDate: r.dueDate,
          categoryLabel:
            r.category === 'warranty'
              ? 'Warranty Reminder'
              : r.category === 'emi'
              ? 'EMI Reminder'
              : 'Credit Card Reminder',
          appUrl,
        });
        const result = await sendEmailWithRetry(
          {
            to: profile.email,
            subject: `Bill Box: ${r.title}`,
            html,
            text: `${r.title}\n\n${r.message}\nRecord: ${r.relatedName}\nDate: ${r.dueDate}`,
          },
          emailConfig,
          2
        );
        emailStatus = result.status;
        emailAttempts = result.attempts;
        if (result.error) errorParts.push(`email: ${result.error}`);
        if (emailStatus === 'sent') emailsSent += 1;
        if (emailStatus === 'failed') emailsFailed += 1;
      }

      let pushStatus: 'sent' | 'skipped' | 'failed' = 'skipped';
      let pushAttempts = 0;

      if (profile.push_reminders_enabled) {
        if (pushSubLoadError) {
          pushStatus = 'failed';
          errorParts.push(`push: ${pushSubLoadError}`);
          pushesFailed += 1;
        } else if (!webPushConfig.enabled) {
          pushStatus = 'skipped';
          errorParts.push('push: Web Push VAPID secrets are not configured.');
        } else if (userSubscriptions.length > 0) {
          const payload = buildPushPayload({
            title: r.title,
            message: r.message,
            targetSection: r.targetSection,
            reminderId: r.id,
          });
          const pushResult = await sendWebPushToSubscriptions(
            userSubscriptions,
            payload,
            webPushConfig,
            async (sub, payloadJson) => {
              await webpush.sendNotification(
                {
                  endpoint: sub.endpoint,
                  keys: {
                    p256dh: sub.p256dh,
                    auth: sub.auth,
                  },
                },
                payloadJson,
                { TTL: 86400 }
              );
            },
            2
          );
          pushStatus = pushResult.status;
          pushAttempts = pushResult.attempts;
          if (pushResult.error) errorParts.push(`push: ${pushResult.error}`);
          pushesSent += pushResult.sentCount;
          pushesFailed += pushResult.failedCount;

          if (pushResult.staleEndpoints.length > 0) {
            const { error: rmErr } = await admin
              .from('push_subscriptions')
              .delete()
              .eq('user_id', profile.id)
              .in('endpoint', pushResult.staleEndpoints);
            if (rmErr) {
              return json(500, { error: rmErr.message, userId: profile.id });
            }
            staleSubscriptionsRemoved += pushResult.staleEndpoints.length;
            const staleSet = new Set(pushResult.staleEndpoints);
            userSubscriptions = userSubscriptions.filter((s) => !staleSet.has(s.endpoint));
          }
        }
      }

      const deliveryStatus = computeDeliveryStatus(emailStatus, pushStatus);
      const lastError = errorParts.join(' | ').slice(0, 500);

      const { error: insertErr } = await admin.from('notifications').insert({
        id: r.id,
        user_id: r.userId,
        category: r.category,
        reminder_type: r.reminderType,
        title: r.title,
        message: r.message,
        related_name: r.relatedName,
        target_section: r.targetSection,
        target_id: r.targetId,
        due_date: r.dueDate,
        delivery_status: deliveryStatus,
        email_status: emailStatus,
        push_status: pushStatus,
        email_attempts: emailAttempts,
        push_attempts: pushAttempts,
        last_error: lastError,
        read: false,
        deleted: false,
      });

      if (!insertErr) {
        createdCount += 1;
      } else {
        return json(500, { error: insertErr.message, userId: profile.id });
      }
    }
  }

  return json(200, {
    ok: true,
    emailProvider: emailConfig.provider,
    webPushEnabled: webPushConfig.enabled,
    createdCount,
    emailsSent,
    emailsFailed,
    pushesSent,
    pushesFailed,
    staleSubscriptionsRemoved,
    skippedDuplicates,
  });
});
