// Bill Box — Timezone-Aware Reminder Evaluation Engine (Deno Edge Function)
// Mirrors frontend date math so scheduled notifications never duplicate or drift across IST/UTC.

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  currency: string;
  timezone: string;
  warranty_reminders_enabled: boolean;
  emi_reminders_enabled: boolean;
  card_reminders_enabled: boolean;
  email_reminders_enabled: boolean;
  push_reminders_enabled: boolean;
  reminder_intervals: number[];
}

export interface ProductRow {
  id: string;
  user_id: string;
  name: string;
  warranty_months: number;
  warranty_expiry_date: string;
}

export interface EmiRow {
  id: string;
  user_id: string;
  loan_name: string;
  monthly_amount: number;
  first_due_date: string;
  start_date: string;
  due_day: number;
  total_instalments: number;
  paid_instalments: number;
  status: string;
}

export interface CardRow {
  id: string;
  user_id: string;
  bank_name: string;
  nickname: string;
  last_four: string;
  due_day: number;
  outstanding_amount: number;
  last_paid_cycle: string;
}

export interface ReminderCandidate {
  id: string;
  userId: string;
  category: 'warranty' | 'emi' | 'credit_card';
  reminderType: string;
  title: string;
  message: string;
  relatedName: string;
  targetSection: 'warranties' | 'emis' | 'cards';
  targetId: string;
  dueDate: string;
}

function getTodayIsoInZone(timeZone: string, refDate: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(refDate);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC
  }
  return refDate.toISOString().slice(0, 10);
}

function isoToUtcMidnightMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.round((isoToUtcMidnightMs(toIso) - isoToUtcMidnightMs(fromIso)) / 86400000);
}

function getIsoForDayInMonth(year: number, monthIndex: number, dayOfMonth: number): string {
  const normY = year + Math.floor(monthIndex / 12);
  const normM = ((monthIndex % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(normY, normM + 1, 0)).getUTCDate();
  const clamped = Math.min(Math.max(1, Math.round(dayOfMonth)), maxDay);
  return `${normY}-${String(normM + 1).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
}

function formatMoney(amount: number, currency: string): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function buildUserReminders(
  profile: ProfileRow,
  products: ProductRow[],
  emis: EmiRow[],
  cards: CardRow[],
  refDate: Date = new Date()
): ReminderCandidate[] {
  const intervals = new Set(
    Array.isArray(profile.reminder_intervals) && profile.reminder_intervals.length > 0
      ? profile.reminder_intervals
      : [30, 7, 3, 1, 0]
  );
  const todayIso = getTodayIsoInZone(profile.timezone || 'Asia/Kolkata', refDate);
  const [todayY, todayM] = todayIso.split('-').map(Number);
  const currentCycleKey = todayIso.slice(0, 7);
  const out: ReminderCandidate[] = [];

  if (profile.warranty_reminders_enabled) {
    for (const product of products) {
      if (!product.warranty_months || product.warranty_months <= 0 || !product.warranty_expiry_date) {
        continue;
      }
      const delta = daysBetweenIso(todayIso, product.warranty_expiry_date);
      if (![30, 7, 1, 0].includes(delta) || !intervals.has(delta)) continue;

      const kind = `warranty_${delta}d`;
      out.push({
        id: `${kind}_${product.id}_${product.warranty_expiry_date}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
        userId: profile.id,
        category: 'warranty',
        reminderType: kind,
        title:
          delta === 0
            ? `Warranty expires today: ${product.name}`
            : `Warranty expires in ${delta} day${delta === 1 ? '' : 's'}`,
        message: `${product.name} warranty ends on ${product.warranty_expiry_date}.`,
        relatedName: product.name,
        targetSection: 'warranties',
        targetId: product.id,
        dueDate: product.warranty_expiry_date,
      });
    }
  }

  if (profile.emi_reminders_enabled) {
    for (const emi of emis) {
      if (emi.status === 'completed' || emi.paid_instalments >= emi.total_instalments) {
        continue;
      }
      const firstIso = emi.first_due_date || emi.start_date;
      if (!firstIso) continue;
      const [fy, fm] = firstIso.split('-').map(Number);
      const nextNum = emi.paid_instalments + 1;
      const dueIso =
        nextNum === 1
          ? firstIso
          : getIsoForDayInMonth(fy, fm - 1 + (nextNum - 1), emi.due_day);
      const delta = daysBetweenIso(todayIso, dueIso);
      const formattedAmt = formatMoney(Number(emi.monthly_amount), profile.currency || 'INR');

      if (delta < 0) {
        out.push({
          id: `emi_overdue_${emi.id}_${dueIso}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          userId: profile.id,
          category: 'emi',
          reminderType: 'emi_overdue',
          title: `EMI overdue: ${emi.loan_name}`,
          message: `Instalment #${nextNum} (${formattedAmt}) was due on ${dueIso}.`,
          relatedName: emi.loan_name,
          targetSection: 'emis',
          targetId: emi.id,
          dueDate: dueIso,
        });
      } else if ([7, 3, 1, 0].includes(delta) && intervals.has(delta)) {
        const kind = `emi_${delta}d`;
        out.push({
          id: `${kind}_${emi.id}_${dueIso}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          userId: profile.id,
          category: 'emi',
          reminderType: kind,
          title:
            delta === 0
              ? `EMI due today: ${emi.loan_name}`
              : `EMI due in ${delta} day${delta === 1 ? '' : 's'}: ${emi.loan_name}`,
          message: `Instalment #${nextNum} (${formattedAmt}) is due on ${dueIso}.`,
          relatedName: emi.loan_name,
          targetSection: 'emis',
          targetId: emi.id,
          dueDate: dueIso,
        });
      }
    }
  }

  if (profile.card_reminders_enabled) {
    for (const card of cards) {
      if (card.last_paid_cycle === currentCycleKey) continue;
      const dueIso = getIsoForDayInMonth(todayY, todayM - 1, card.due_day);
      const delta = daysBetweenIso(todayIso, dueIso);
      const label = card.nickname || `${card.bank_name} •••• ${card.last_four}`;
      const formattedAmt = formatMoney(Number(card.outstanding_amount || 0), profile.currency || 'INR');

      if (delta < 0) {
        out.push({
          id: `card_overdue_${card.id}_${dueIso}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          userId: profile.id,
          category: 'credit_card',
          reminderType: 'card_overdue',
          title: `Credit card overdue: ${label}`,
          message: `Statement balance (${formattedAmt}) was due on ${dueIso}.`,
          relatedName: label,
          targetSection: 'cards',
          targetId: card.id,
          dueDate: dueIso,
        });
      } else if ([7, 3, 1, 0].includes(delta) && intervals.has(delta)) {
        const kind = `card_${delta}d`;
        out.push({
          id: `${kind}_${card.id}_${dueIso}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          userId: profile.id,
          category: 'credit_card',
          reminderType: kind,
          title:
            delta === 0
              ? `Credit card due today: ${label}`
              : `Credit card due in ${delta} day${delta === 1 ? '' : 's'}: ${label}`,
          message: `Statement balance (${formattedAmt}) is due on ${dueIso}.`,
          relatedName: label,
          targetSection: 'cards',
          targetId: card.id,
          dueDate: dueIso,
        });
      }
    }
  }

  return out;
}
