import type {
  CreditCardRecord,
  CurrencyCode,
  DateFormatOption,
  EmiInstalmentItem,
  EmiRecord,
  ProductRecord,
  WarrantyHealth,
} from '../types/billbox';

const MS_PER_DAY = 86400000;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayIso(): string {
  return toIsoDate(new Date());
}

/**
 * Returns YYYY-MM-DD evaluated in the specified IANA timezone (default Asia/Kolkata).
 */
export function getTodayIsoInTimeZone(
  timeZone: string = 'Asia/Kolkata',
  refDate: Date = new Date()
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(refDate);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local date if invalid timezone identifier
  }
  return toIsoDate(refDate);
}

export function getDateInTimeZone(
  timeZone: string = 'Asia/Kolkata',
  refDate: Date = new Date()
): Date {
  return parseIsoDateLocal(getTodayIsoInTimeZone(timeZone, refDate));
}

export function getCurrentCycleKey(refDate: Date = new Date()): string {
  const year = refDate.getFullYear();
  const month = String(refDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isSafeAssetUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('blob:')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return new Date(NaN);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function isValidIsoCalendarDate(iso: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const parsed = new Date(y, m - 1, d, 0, 0, 0, 0);
  return (
    parsed.getFullYear() === y &&
    parsed.getMonth() === m - 1 &&
    parsed.getDate() === d
  );
}

/**
 * Returns the clamped local Date for a recurring day-of-month (1..31)
 * inside a specific year & 0-indexed month (e.g., day 31 in Feb -> Feb 28/29).
 */
export function getDateForDayInMonth(
  year: number,
  monthIndex: number,
  dayOfMonth: number
): Date {
  const normalizedYear = year + Math.floor(monthIndex / 12);
  const normalizedMonth = ((monthIndex % 12) + 12) % 12;
  const maxDays = new Date(normalizedYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(1, Math.round(dayOfMonth)), maxDays);
  return new Date(normalizedYear, normalizedMonth, clampedDay, 0, 0, 0, 0);
}

export function getIsoForDayInMonth(
  year: number,
  monthIndex: number,
  dayOfMonth: number
): string {
  return toIsoDate(getDateForDayInMonth(year, monthIndex, dayOfMonth));
}

/**
 * Adds exact calendar months to a YYYY-MM-DD string, clamping day-of-month
 * so Jan 31 + 1 month becomes Feb 28 (or Feb 29 in leap years).
 */
export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const start = parseIsoDateLocal(isoDate);
  if (Number.isNaN(start.getTime())) return isoDate;
  return toIsoDate(
    getDateForDayInMonth(start.getFullYear(), start.getMonth() + months, start.getDate())
  );
}

export function monthsBetweenIsoDates(startIso: string, endIso: string): number {
  const s = parseIsoDateLocal(startIso);
  const e = parseIsoDateLocal(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  const diff = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  return Math.max(1, diff);
}

export function daysUntilIso(targetIso: string, refDate: Date = new Date()): number {
  const todayMidnight = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const target = parseIsoDateLocal(targetIso);
  if (Number.isNaN(target.getTime())) return 0;
  return Math.round((target.getTime() - todayMidnight.getTime()) / MS_PER_DAY);
}

/**
 * Formats YYYY-MM-DD according to user preference. Default: DD MMM YYYY (e.g. "22 Dec 2026").
 */
export function formatDateByPreference(
  iso: string,
  format: DateFormatOption = 'DD MMM YYYY'
): string {
  const d = parseIsoDateLocal(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();

  if (format === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  if (format === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  return `${dd} ${SHORT_MONTHS[d.getMonth()]} ${yyyy}`;
}

/**
 * Default readable date helper using Bill Box Indian regional default: DD MMM YYYY.
 */
export function formatReadableDate(
  iso: string,
  format: DateFormatOption = 'DD MMM YYYY'
): string {
  return formatDateByPreference(iso, format);
}

export function getWarrantyDetails(
  product: Pick<ProductRecord, 'purchaseDate' | 'warrantyMonths' | 'warrantyExpiryDate'> & {
    warrantyStartDate?: string;
  },
  refDate: Date = new Date()
): {
  startDate: string;
  expiryDate: string;
  remainingDays: number;
  health: WarrantyHealth;
  label: string;
} {
  const startDate = product.warrantyStartDate || product.purchaseDate;
  const expiryDate =
    product.warrantyExpiryDate ||
    addMonthsToIsoDate(startDate, product.warrantyMonths);
  const remainingDays = daysUntilIso(expiryDate, refDate);

  if (product.warrantyMonths === 0) {
    return {
      startDate,
      expiryDate: startDate,
      remainingDays: -1,
      health: 'expired',
      label: 'No Warranty',
    };
  }

  if (remainingDays < 0) {
    return {
      startDate,
      expiryDate,
      remainingDays,
      health: 'expired',
      label: 'Expired',
    };
  }
  if (remainingDays <= 30) {
    return {
      startDate,
      expiryDate,
      remainingDays,
      health: 'expiring_soon',
      label: 'Expiring Soon',
    };
  }
  return {
    startDate,
    expiryDate,
    remainingDays,
    health: 'active',
    label: 'Active',
  };
}

/**
 * Generates the complete monthly instalment schedule for an EMI plan,
 * clamping recurring due days for shorter months (e.g. Feb 28/29, Apr 30).
 */
export function generateEmiSchedule(
  emi: EmiRecord,
  refDate: Date = new Date()
): EmiInstalmentItem[] {
  const firstDate = parseIsoDateLocal(emi.firstDueDate || emi.startDate);
  if (Number.isNaN(firstDate.getTime())) return [];

  const todayIso = toIsoDate(refDate);
  const total = Math.max(1, Math.min(600, emi.totalInstalments));
  const paid = Math.max(0, Math.min(total, emi.paidInstalments));
  const items: EmiInstalmentItem[] = [];

  for (let i = 1; i <= total; i += 1) {
    const dueIso =
      i === 1
        ? toIsoDate(firstDate)
        : getIsoForDayInMonth(
            firstDate.getFullYear(),
            firstDate.getMonth() + (i - 1),
            emi.dueDay
          );
    const cycleKey = dueIso.slice(0, 7);

    let status: EmiInstalmentItem['status'];
    if (i <= paid) {
      status = 'paid';
    } else if (dueIso < todayIso) {
      status = 'overdue';
    } else if (daysUntilIso(dueIso, refDate) <= 7) {
      status = 'due_soon';
    } else {
      status = 'upcoming';
    }

    items.push({
      instalmentNumber: i,
      dueDateIso: dueIso,
      cycleKey,
      amount: emi.monthlyAmount,
      status,
    });
  }

  return items;
}

/**
 * Computes exact remaining principal only when sufficient loan and payment data
 * is present and reconciles mathematically with the monthly EMI amount.
 */
export function computeExactRemainingPrincipal(emi: EmiRecord): {
  available: boolean;
  amount: number | null;
  note?: string;
} {
  if (emi.paidInstalments >= emi.totalInstalments) {
    return { available: true, amount: 0 };
  }
  if (!emi.totalLoanAmount || emi.totalLoanAmount <= 0) {
    return {
      available: false,
      amount: null,
      note: 'Add total loan amount to calculate principal',
    };
  }
  if (!emi.hasInterestRate) {
    return {
      available: false,
      amount: null,
      note: 'Add interest rate to calculate exact principal',
    };
  }

  const P = emi.totalLoanAmount;
  const N = emi.totalInstalments;
  const k = Math.min(N, Math.max(0, emi.paidInstalments));

  if (emi.interestRate === 0) {
    const expectedEmi = P / N;
    const diff = Math.abs(emi.monthlyAmount - expectedEmi);
    if (diff > Math.max(2, expectedEmi * 0.015)) {
      return {
        available: false,
        amount: null,
        note: 'EMI differs from 0% principal schedule',
      };
    }
    return {
      available: true,
      amount: Math.max(0, Math.round((P - k * emi.monthlyAmount) * 100) / 100),
    };
  }

  const r = emi.interestRate / 12 / 100;
  const powN = Math.pow(1 + r, N);
  const expectedEmi = (P * (r * powN)) / (powN - 1);
  const tolerance = Math.max(5, expectedEmi * 0.025);

  if (Math.abs(emi.monthlyAmount - expectedEmi) > tolerance) {
    return {
      available: false,
      amount: null,
      note: 'EMI differs from standard reducing-balance schedule',
    };
  }

  const powK = Math.pow(1 + r, k);
  const remaining = P * ((powN - powK) / (powN - 1));
  return {
    available: true,
    amount: Math.max(0, Math.round(remaining * 100) / 100),
  };
}

export function getEmiComputedState(emi: EmiRecord, refDate: Date = new Date()) {
  const schedule = generateEmiSchedule(emi, refDate);
  const isCompleted = emi.status === 'completed' || emi.paidInstalments >= emi.totalInstalments;
  const overdueItems = schedule.filter((s) => s.status === 'overdue');
  const unpaidItems = schedule.filter((s) => s.status !== 'paid');
  const nextUnpaid = unpaidItems[0] || null;

  const remainingInstalments = Math.max(0, emi.totalInstalments - emi.paidInstalments);
  const totalPayable = Math.round(emi.totalInstalments * emi.monthlyAmount * 100) / 100;
  const totalInterestEstimate =
    emi.totalLoanAmount > 0 ? Math.max(0, Math.round((totalPayable - emi.totalLoanAmount) * 100) / 100) : 0;
  const remainingScheduledTotal = remainingInstalments * emi.monthlyAmount;
  const principalResult = computeExactRemainingPrincipal(emi);
  const progressPercent = Math.min(
    100,
    Math.round((emi.paidInstalments / Math.max(1, emi.totalInstalments)) * 100)
  );

  const currentCycle = getCurrentCycleKey(refDate);
  const isPaidThisCycle =
    isCompleted ||
    emi.lastPaidCycle === currentCycle ||
    schedule.some((s) => s.cycleKey === currentCycle && s.status === 'paid');

  if (isCompleted || !nextUnpaid) {
    return {
      schedule,
      isCompleted: true,
      isOverdue: false,
      overdueCount: 0,
      isDueSoon: false,
      isPaidThisCycle: true,
      nextDueDateIso: emi.endDate,
      nextInstalmentNumber: emi.totalInstalments,
      daysUntilDue: 0,
      remainingInstalments: 0,
      totalPayable,
      totalInterestEstimate,
      remainingScheduledTotal: 0,
      remainingPrincipal: principalResult,
      progressPercent: 100,
    };
  }

  const daysUntilDue = daysUntilIso(nextUnpaid.dueDateIso, refDate);

  return {
    schedule,
    isCompleted: false,
    isOverdue: overdueItems.length > 0,
    overdueCount: overdueItems.length,
    isDueSoon: overdueItems.length === 0 && daysUntilDue >= 0 && daysUntilDue <= 7,
    isPaidThisCycle,
    nextDueDateIso: nextUnpaid.dueDateIso,
    nextInstalmentNumber: nextUnpaid.instalmentNumber,
    daysUntilDue,
    remainingInstalments,
    totalPayable,
    totalInterestEstimate,
    remainingScheduledTotal,
    remainingPrincipal: principalResult,
    progressPercent,
  };
}

/**
 * Computes monthly credit card cycle & due date state.
 * Cycle rule:
 *   - Each calendar month YYYY-MM represents one billing cycle keyed by YYYY-MM.
 *   - The due date for the current cycle is clamped to the last valid day of the month
 *     (e.g. dueDay=31 in Feb becomes Feb 28 / Feb 29 in leap years).
 *   - Once `lastPaidCycle === currentCycleKey`, the current cycle is marked paid and
 *     `nextDueDateIso` advances to the clamped dueDay in the following month.
 *   - Statement date (`statementDay` or `billingCycleDay`) is shown alongside the due date
 *     so cardholders can verify grace periods cleanly across 28/29/30/31-day months.
 */
export function getMonthlyCycleSchedule(
  dueDay: number,
  lastPaidCycle: string,
  refDate: Date = new Date()
): {
  currentCycleKey: string;
  cycleDueDateIso: string;
  nextDueDateIso: string;
  daysUntilDue: number;
  isPaidThisCycle: boolean;
  isOverdue: boolean;
  isDueSoon: boolean;
} {
  const currentYear = refDate.getFullYear();
  const currentMonth = refDate.getMonth();
  const currentCycleKey = getCurrentCycleKey(refDate);

  const cycleDueDateIso = getIsoForDayInMonth(currentYear, currentMonth, dueDay);
  const isPaidThisCycle = lastPaidCycle === currentCycleKey;
  const daysDeltaCurrent = daysUntilIso(cycleDueDateIso, refDate);

  if (isPaidThisCycle) {
    const nextDueDateIso = getIsoForDayInMonth(currentYear, currentMonth + 1, dueDay);
    return {
      currentCycleKey,
      cycleDueDateIso,
      nextDueDateIso,
      daysUntilDue: daysUntilIso(nextDueDateIso, refDate),
      isPaidThisCycle: true,
      isOverdue: false,
      isDueSoon: false,
    };
  }

  return {
    currentCycleKey,
    cycleDueDateIso,
    nextDueDateIso: cycleDueDateIso,
    daysUntilDue: daysDeltaCurrent,
    isPaidThisCycle: false,
    isOverdue: daysDeltaCurrent < 0,
    isDueSoon: daysDeltaCurrent >= 0 && daysDeltaCurrent <= 7,
  };
}

export function getCardComputedState(card: CreditCardRecord, refDate: Date = new Date()) {
  const schedule = getMonthlyCycleSchedule(card.dueDay, card.lastPaidCycle, refDate);
  const statementDay = card.statementDay || card.billingCycleDay || 1;
  const currentStatementIso = getIsoForDayInMonth(
    refDate.getFullYear(),
    refDate.getMonth(),
    statementDay
  );
  return {
    ...schedule,
    currentStatementIso,
    statusLabel: schedule.isPaidThisCycle
      ? 'Paid'
      : schedule.isOverdue
      ? 'Overdue'
      : schedule.isDueSoon
      ? 'Due Soon'
      : 'Upcoming',
  };
}

/**
 * Formats currency amounts using regional numbering systems.
 * Defaults to Indian Rupee (INR / ₹) with en-IN grouping (e.g. ₹1,25,000, ₹12,50,000.50).
 */
export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const localeMap: Record<CurrencyCode, string> = {
    INR: 'en-IN',
    USD: 'en-US',
    EUR: 'de-DE',
    GBP: 'en-GB',
    CAD: 'en-CA',
    AUD: 'en-AU',
  };
  try {
    return new Intl.NumberFormat(localeMap[currency] || 'en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(2)}`;
  }
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDayOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function buildEmiPaymentId(emiId: string, instalmentNumber: number): string {
  return `pay_emi_${emiId}_inst_${instalmentNumber}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

export function buildCardPaymentId(cardId: string, cycleKey: string): string {
  return `pay_card_${cardId}_${cycleKey}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}
