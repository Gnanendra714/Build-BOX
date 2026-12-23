export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
export type DateFormatOption = 'DD MMM YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';

export const DEFAULT_CURRENCY: CurrencyCode = 'INR';
export const DEFAULT_LOCALE = 'en-IN';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_DATE_FORMAT: DateFormatOption = 'DD MMM YYYY';

export const CURRENCY_OPTIONS: { code: CurrencyCode; symbol: string; label: string; locale: string }[] = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) · Indian Rupee', locale: 'en-IN' },
  { code: 'USD', symbol: '$', label: 'USD ($) · US Dollar', locale: 'en-US' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) · Euro', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) · British Pound', locale: 'en-GB' },
  { code: 'CAD', symbol: 'CA$', label: 'CAD (CA$) · Canadian Dollar', locale: 'en-CA' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$) · Australian Dollar', locale: 'en-AU' },
];

export const DATE_FORMAT_OPTIONS: { value: DateFormatOption; label: string }[] = [
  { value: 'DD MMM YYYY', label: 'DD MMM YYYY (e.g. 22 Dec 2026)' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-12-22)' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY (e.g. 12/22/2026)' },
];

export const CARD_NETWORK_OPTIONS = [
  'Visa',
  'Mastercard',
  'RuPay',
  'American Express',
  'Diners Club',
  'Other',
] as const;

export type CardNetwork = (typeof CARD_NETWORK_OPTIONS)[number];

export const REMINDER_INTERVAL_OPTIONS = [
  { days: 30, label: '30 days before (Warranties)' },
  { days: 7, label: '7 days before' },
  { days: 3, label: '3 days before (Payments)' },
  { days: 1, label: '1 day before' },
  { days: 0, label: 'On due / expiry date' },
] as const;

export const DEFAULT_REMINDER_INTERVALS: number[] = [30, 7, 3, 1, 0];

export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST · UTC+05:30)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New_York (Eastern Time)' },
  { value: 'America/Chicago', label: 'America/Chicago (Central Time)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (Pacific Time)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST · UTC+04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT · UTC+08:00)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST · UTC+09:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
];

export const PRODUCT_CATEGORIES = [
  'Electronics',
  'Appliances',
  'Furniture',
  'Vehicles',
  'Gadgets',
  'Home & Kitchen',
  'Tools',
  'Other',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export type WarrantyHealth = 'active' | 'expiring_soon' | 'expired';
export type WarrantyUnit = 'months' | 'years';

export const FIELD_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  CYCLE_PATTERN: /^[0-9]{4}-[0-9]{2}$/,
  LAST_FOUR_PATTERN: /^[0-9]{4}$/,
  NAME_MAX: 120,
  BRAND_MAX: 80,
  MODEL_MAX: 100,
  SHOP_MAX: 120,
  DESCRIPTION_MAX: 1000,
  NOTES_MAX: 2000,
  CARD_NOTES_MAX: 500,
  CARD_NICKNAME_MAX: 80,
  BANK_MAX: 100,
  LENDER_MAX: 120,
  TIMEZONE_MAX: 64,
  MAX_WARRANTY_MONTHS: 600,
  MAX_INSTALMENTS: 600,
  MAX_RECEIPT_BYTES: 26214400, // 25 MB
  MAX_AVATAR_BYTES: 5242880, // 5 MB
} as const;

export interface AppAuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailConfirmed: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  currency: CurrencyCode;
  locale: string;
  dateFormat: DateFormatOption;
  warrantyRemindersEnabled: boolean;
  emiRemindersEnabled: boolean;
  cardRemindersEnabled: boolean;
  emailRemindersEnabled: boolean;
  pushRemindersEnabled: boolean;
  reminderIntervals: number[];
  timezone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductRecord {
  id: string;
  userId: string;
  name: string;
  category: ProductCategory;
  brand: string;
  model: string;
  purchaseDate: string; // YYYY-MM-DD
  price: number;
  shopName: string;
  warrantyDuration: number;
  warrantyUnit: WarrantyUnit;
  warrantyMonths: number;
  warrantyStartDate: string; // YYYY-MM-DD
  warrantyExpiryDate: string; // YYYY-MM-DD
  description: string;
  notes: string;
  receiptUrl: string;
  receiptStoragePath: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptSizeBytes: number;
  receiptLocalId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmiRecord {
  id: string;
  userId: string;
  loanName: string;
  lenderName: string;
  totalLoanAmount: number;
  monthlyAmount: number;
  hasInterestRate: boolean;
  interestRate: number;
  startDate: string; // YYYY-MM-DD
  firstDueDate: string; // YYYY-MM-DD
  dueDay: number; // 1-31
  endDate: string; // YYYY-MM-DD
  totalInstalments: number; // tenure in months
  paidInstalments: number;
  lastPaidCycle: string; // "" or YYYY-MM
  status: 'active' | 'completed';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmiInstalmentItem {
  instalmentNumber: number;
  dueDateIso: string;
  cycleKey: string;
  amount: number;
  status: 'paid' | 'overdue' | 'due_soon' | 'upcoming';
}

export interface CreditCardRecord {
  id: string;
  userId: string;
  bankName: string;
  cardNetwork: CardNetwork;
  nickname: string;
  lastFour: string; // strictly 4 digits
  statementDay: number; // 1-31
  billingCycleDay: number; // 1-31
  dueDay: number; // 1-31
  outstandingAmount: number;
  minimumDueAmount: number;
  lastPaidCycle: string; // "" or YYYY-MM
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentHistoryRecord {
  id: string;
  userId: string;
  sourceType: 'emi' | 'credit_card';
  sourceId: string;
  title: string;
  institution: string;
  amount: number;
  cycleKey: string; // YYYY-MM
  instalmentNumber: number; // 0 for credit_card, 1..N for emi
  paidDate: string; // YYYY-MM-DD
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationStateRecord {
  id: string;
  userId: string;
  read: boolean;
  deleted: boolean;
  readAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationCategory = 'warranty' | 'emi' | 'credit_card';
export type NotificationSeverity = 'critical' | 'warning' | 'info';
export type NotificationKind =
  | 'warranty_30d'
  | 'warranty_7d'
  | 'warranty_1d'
  | 'warranty_0d'
  | 'emi_7d'
  | 'emi_3d'
  | 'emi_1d'
  | 'emi_0d'
  | 'emi_overdue'
  | 'card_7d'
  | 'card_3d'
  | 'card_1d'
  | 'card_0d'
  | 'card_overdue';

export interface SmartNotification {
  id: string;
  kind: NotificationKind;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  relatedName: string;
  dueDate: string; // YYYY-MM-DD
  daysDelta: number; // negative if overdue
  targetSection: 'warranties' | 'emis' | 'cards';
  targetId: string;
  read: boolean;
  deliveryStatus?: 'pending' | 'sent' | 'partial' | 'skipped' | 'failed';
  emailStatus?: 'sent' | 'skipped' | 'failed';
  pushStatus?: 'sent' | 'skipped' | 'failed';
  fromServerLog?: boolean;
}

export interface NotificationHistoryDoc {
  id: string;
  userId: string;
  category: NotificationCategory;
  reminderType: NotificationKind;
  title: string;
  message: string;
  relatedName: string;
  targetSection: 'warranties' | 'emis' | 'cards';
  targetId: string;
  dueDate: string;
  deliveryStatus: 'pending' | 'sent' | 'partial' | 'skipped' | 'failed';
  emailStatus: 'sent' | 'skipped' | 'failed';
  pushStatus: 'sent' | 'skipped' | 'failed';
  read: boolean;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ActiveNavSection =
  | 'dashboard'
  | 'vault'
  | 'warranties'
  | 'payments'
  | 'emis'
  | 'cards'
  | 'calendar'
  | 'notifications'
  | 'settings';
