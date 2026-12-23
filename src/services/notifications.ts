import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_REMINDER_INTERVALS,
  DEFAULT_TIMEZONE,
  type CreditCardRecord,
  type CurrencyCode,
  type EmiRecord,
  type NotificationHistoryDoc,
  type NotificationStateRecord,
  type ProductRecord,
  type SmartNotification,
  type UserProfile,
} from '../types/billbox';
import {
  formatCurrency,
  formatDateByPreference,
  getCardComputedState,
  getDateInTimeZone,
  getEmiComputedState,
  getWarrantyDetails,
} from '../utils/dates';

export interface ScheduledReminderPayload {
  notificationId: string;
  userId: string;
  channel: 'in_app' | 'email_future' | 'push_future';
  scheduledForIso: string;
  title: string;
  body: string;
}

export function buildReminderDispatchQueue(
  notifications: SmartNotification[],
  profile: UserProfile | null
): ScheduledReminderPayload[] {
  if (!profile) return [];
  const channel: ScheduledReminderPayload['channel'] = profile.emailRemindersEnabled
    ? 'email_future'
    : profile.pushRemindersEnabled
    ? 'push_future'
    : 'in_app';

  return notifications
    .filter((n) => !n.read)
    .map((n) => ({
      notificationId: n.id,
      userId: profile.uid,
      channel,
      scheduledForIso: n.dueDate,
      title: n.title,
      body: n.message,
    }));
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function computeSmartNotifications(
  products: ProductRecord[],
  emis: EmiRecord[],
  cards: CreditCardRecord[],
  readStates: Record<string, NotificationStateRecord>,
  currency: CurrencyCode,
  profile: Pick<
    UserProfile,
    | 'warrantyRemindersEnabled'
    | 'emiRemindersEnabled'
    | 'cardRemindersEnabled'
    | 'reminderIntervals'
    | 'timezone'
  > & { dateFormat?: UserProfile['dateFormat'] } | null = null,
  serverLogs: NotificationHistoryDoc[] = [],
  now: Date = new Date()
): SmartNotification[] {
  const alerts: SmartNotification[] = [];
  const seenIds = new Set<string>();

  const warrantyEnabled = profile?.warrantyRemindersEnabled ?? true;
  const emiEnabled = profile?.emiRemindersEnabled ?? true;
  const cardEnabled = profile?.cardRemindersEnabled ?? true;
  const intervals =
    Array.isArray(profile?.reminderIntervals) && profile.reminderIntervals.length > 0
      ? profile.reminderIntervals
      : DEFAULT_REMINDER_INTERVALS;
  const tz = profile?.timezone || DEFAULT_TIMEZONE;
  const dateFmt = profile?.dateFormat || DEFAULT_DATE_FORMAT;
  const formatReadableDate = (iso: string) => formatDateByPreference(iso, dateFmt);
  const refDate = getDateInTimeZone(tz, now);

  const serverLogById = new Map<string, NotificationHistoryDoc>();
  for (const log of serverLogs) {
    serverLogById.set(log.id, log);
  }

  const pushIfActive = (item: SmartNotification) => {
    const state = readStates[item.id];
    const log = serverLogById.get(item.id);
    if (state?.deleted || log?.deleted) return;
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    alerts.push({
      ...item,
      read: Boolean(state?.read || log?.read),
      deliveryStatus: log?.deliveryStatus,
      emailStatus: log?.emailStatus,
      pushStatus: log?.pushStatus,
      fromServerLog: Boolean(log),
    });
  };

  // 1. Warranty reminders (30d, 7d, 1d, 0d) — only when warranty is still applicable
  if (warrantyEnabled) {
    for (const product of products) {
      if (product.warrantyMonths <= 0) continue;
      const warranty = getWarrantyDetails(product, refDate);
      if (warranty.remainingDays < 0 || warranty.remainingDays > 30) continue;

      let kind: SmartNotification['kind'] | null = null;
      let severity: SmartNotification['severity'] = 'warning';
      let title = '';

      if (warranty.remainingDays === 0 && intervals.includes(0)) {
        kind = 'warranty_0d';
        severity = 'critical';
        title = `Warranty expires today · ${product.name}`;
      } else if (warranty.remainingDays === 1 && intervals.includes(1)) {
        kind = 'warranty_1d';
        severity = 'critical';
        title = `Warranty expires tomorrow · ${product.name}`;
      } else if (
        warranty.remainingDays >= 2 &&
        warranty.remainingDays <= 7 &&
        intervals.includes(7)
      ) {
        kind = 'warranty_7d';
        severity = 'critical';
        title = `Warranty expires in ${warranty.remainingDays} days · ${product.name}`;
      } else if (
        warranty.remainingDays > 7 &&
        warranty.remainingDays <= 30 &&
        intervals.includes(30)
      ) {
        kind = 'warranty_30d';
        severity = 'warning';
        title = `Warranty expiring in ${warranty.remainingDays} days · ${product.name}`;
      }

      if (!kind) continue;

      const id = sanitizeId(`${kind}_${product.id}_${warranty.expiryDate}`);
      pushIfActive({
        id,
        kind,
        category: 'warranty',
        severity,
        title,
        message: `${product.name} (${product.brand}) warranty expires on ${formatReadableDate(warranty.expiryDate)}.`,
        relatedName: product.name,
        dueDate: warranty.expiryDate,
        daysDelta: warranty.remainingDays,
        targetSection: 'warranties',
        targetId: product.id,
        read: false,
      });
    }
  }

  // 2. EMI reminders (7d, 3d, 1d, 0d, overdue) — stops once instalment is paid
  if (emiEnabled) {
    for (const emi of emis) {
      const state = getEmiComputedState(emi, refDate);
      if (state.isCompleted) continue;

      let kind: SmartNotification['kind'] | null = null;
      let severity: SmartNotification['severity'] = 'info';
      let title = '';
      let message = '';

      if (state.isOverdue) {
        kind = 'emi_overdue';
        severity = 'critical';
        title = `Overdue EMI · ${emi.loanName}`;
        message = `${formatCurrency(emi.monthlyAmount, currency)} instalment #${state.nextInstalmentNumber} to ${emi.lenderName} was due ${formatReadableDate(state.nextDueDateIso)} (${Math.abs(state.daysUntilDue)}d overdue).`;
      } else if (state.daysUntilDue === 0 && intervals.includes(0)) {
        kind = 'emi_0d';
        severity = 'critical';
        title = `EMI due today · ${emi.loanName}`;
        message = `${formatCurrency(emi.monthlyAmount, currency)} instalment #${state.nextInstalmentNumber} to ${emi.lenderName} is due today (${formatReadableDate(state.nextDueDateIso)}).`;
      } else if (state.daysUntilDue === 1 && intervals.includes(1)) {
        kind = 'emi_1d';
        severity = 'critical';
        title = `EMI due tomorrow · ${emi.loanName}`;
        message = `${formatCurrency(emi.monthlyAmount, currency)} instalment #${state.nextInstalmentNumber} to ${emi.lenderName} is due ${formatReadableDate(state.nextDueDateIso)}.`;
      } else if (
        state.daysUntilDue >= 2 &&
        state.daysUntilDue <= 3 &&
        intervals.includes(3)
      ) {
        kind = 'emi_3d';
        severity = 'warning';
        title = `EMI due in ${state.daysUntilDue} days · ${emi.loanName}`;
        message = `${formatCurrency(emi.monthlyAmount, currency)} instalment #${state.nextInstalmentNumber} to ${emi.lenderName} on ${formatReadableDate(state.nextDueDateIso)}.`;
      } else if (
        state.daysUntilDue >= 4 &&
        state.daysUntilDue <= 7 &&
        intervals.includes(7)
      ) {
        kind = 'emi_7d';
        severity = 'info';
        title = `Upcoming EMI in ${state.daysUntilDue} days · ${emi.loanName}`;
        message = `${formatCurrency(emi.monthlyAmount, currency)} instalment #${state.nextInstalmentNumber} to ${emi.lenderName} on ${formatReadableDate(state.nextDueDateIso)}.`;
      }

      if (!kind) continue;

      const id = sanitizeId(`${kind}_${emi.id}_${state.nextDueDateIso}`);
      pushIfActive({
        id,
        kind,
        category: 'emi',
        severity,
        title,
        message,
        relatedName: emi.loanName,
        dueDate: state.nextDueDateIso,
        daysDelta: state.daysUntilDue,
        targetSection: 'emis',
        targetId: emi.id,
        read: false,
      });
    }
  }

  // 3. Credit card reminders (7d, 3d, 1d, 0d, overdue) — stops once cycle is paid
  if (cardEnabled) {
    for (const card of cards) {
      const state = getCardComputedState(card, refDate);
      if (state.isPaidThisCycle) continue;

      const amtText =
        card.outstandingAmount > 0
          ? ` (${formatCurrency(card.outstandingAmount, currency)})`
          : '';

      let kind: SmartNotification['kind'] | null = null;
      let severity: SmartNotification['severity'] = 'info';
      let title = '';
      let message = '';

      if (state.isOverdue) {
        kind = 'card_overdue';
        severity = 'critical';
        title = `Overdue Card Bill · ${card.nickname} •••• ${card.lastFour}`;
        message = `${card.bankName}${amtText} payment was due ${formatReadableDate(state.nextDueDateIso)} (${Math.abs(state.daysUntilDue)}d overdue).`;
      } else if (state.daysUntilDue === 0 && intervals.includes(0)) {
        kind = 'card_0d';
        severity = 'critical';
        title = `Card payment due today · ${card.nickname}`;
        message = `${card.bankName} •••• ${card.lastFour}${amtText} is due today (${formatReadableDate(state.nextDueDateIso)}).`;
      } else if (state.daysUntilDue === 1 && intervals.includes(1)) {
        kind = 'card_1d';
        severity = 'critical';
        title = `Card payment due tomorrow · ${card.nickname}`;
        message = `${card.bankName} •••• ${card.lastFour}${amtText} is due ${formatReadableDate(state.nextDueDateIso)}.`;
      } else if (
        state.daysUntilDue >= 2 &&
        state.daysUntilDue <= 3 &&
        intervals.includes(3)
      ) {
        kind = 'card_3d';
        severity = 'warning';
        title = `Card payment due in ${state.daysUntilDue} days · ${card.nickname}`;
        message = `${card.bankName} •••• ${card.lastFour}${amtText} due ${formatReadableDate(state.nextDueDateIso)}.`;
      } else if (
        state.daysUntilDue >= 4 &&
        state.daysUntilDue <= 7 &&
        intervals.includes(7)
      ) {
        kind = 'card_7d';
        severity = 'info';
        title = `Upcoming card due in ${state.daysUntilDue} days · ${card.nickname}`;
        message = `${card.bankName} •••• ${card.lastFour}${amtText} due ${formatReadableDate(state.nextDueDateIso)}.`;
      }

      if (!kind) continue;

      const id = sanitizeId(`${kind}_${card.id}_${state.nextDueDateIso}`);
      pushIfActive({
        id,
        kind,
        category: 'credit_card',
        severity,
        title,
        message,
        relatedName: `${card.nickname} •••• ${card.lastFour}`,
        dueDate: state.nextDueDateIso,
        daysDelta: state.daysUntilDue,
        targetSection: 'cards',
        targetId: card.id,
        read: false,
      });
    }
  }

  return alerts.sort((a, b) => a.daysDelta - b.daysDelta);
}
