import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CURRENCY,
  DEFAULT_DATE_FORMAT,
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  type CreditCardRecord,
  type EmiRecord,
  type ProductRecord,
} from '../src/types/billbox.ts';
import {
  addMonthsToIsoDate,
  buildCardPaymentId,
  buildEmiPaymentId,
  formatCurrency,
  formatDateByPreference,
  formatReadableDate,
  generateEmiSchedule,
  getCardComputedState,
  getEmiComputedState,
  getTodayIsoInTimeZone,
  getWarrantyDetails,
  isSafeAssetUrl,
  isValidIsoCalendarDate,
} from '../src/utils/dates.ts';
import { computeSmartNotifications } from '../src/services/notifications.ts';
import {
  normalizeReceiptMimeType,
  validateReceiptFile,
} from '../src/utils/receiptStorage.ts';
import {
  isValidVerifiedSender,
  resolveEmailProviderConfig,
} from '../supabase/functions/dispatch-reminders/emailProvider.ts';
import {
  buildReminderEmailHtml,
  escapeHtml,
} from '../supabase/functions/dispatch-reminders/emailTemplate.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const rootDir = process.cwd();

test('Regional defaults are INR, en-IN, Asia/Kolkata, DD MMM YYYY', () => {
  assert.equal(DEFAULT_CURRENCY, 'INR');
  assert.equal(DEFAULT_LOCALE, 'en-IN');
  assert.equal(DEFAULT_TIMEZONE, 'Asia/Kolkata');
  assert.equal(DEFAULT_DATE_FORMAT, 'DD MMM YYYY');
});

test('formatCurrency uses Indian numbering system by default', () => {
  assert.equal(formatCurrency(125000), '₹1,25,000');
  assert.equal(formatCurrency(999), '₹999');
  assert.equal(formatCurrency(1250000.5, 'INR'), '₹12,50,000.50');
});

test('formatDateByPreference formats DD MMM YYYY by default and supports overrides', () => {
  assert.equal(formatReadableDate('2026-12-22'), '22 Dec 2026');
  assert.equal(formatDateByPreference('2026-01-05', 'DD MMM YYYY'), '05 Jan 2026');
  assert.equal(formatDateByPreference('2026-01-05', 'YYYY-MM-DD'), '2026-01-05');
  assert.equal(formatDateByPreference('2026-01-05', 'MM/DD/YYYY'), '01/05/2026');
});

test('isValidIsoCalendarDate validates leap years and rejects invalid dates', () => {
  assert.equal(isValidIsoCalendarDate('2024-02-29'), true);
  assert.equal(isValidIsoCalendarDate('2025-02-29'), false);
  assert.equal(isValidIsoCalendarDate('2026-13-01'), false);
  assert.equal(isValidIsoCalendarDate('2026-04-31'), false);
  assert.equal(isValidIsoCalendarDate('2026-12-22'), true);
});

test('addMonthsToIsoDate clamps end-of-month across February', () => {
  assert.equal(addMonthsToIsoDate('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonthsToIsoDate('2025-01-31', 1), '2025-02-28');
});

test('getWarrantyDetails honors warrantyStartDate and 30-day window', () => {
  const ref = new Date(2026, 11, 1); // 2026-12-01
  const product: ProductRecord = {
    id: 'p1',
    userId: 'u1',
    name: 'OLED TV',
    category: 'Electronics',
    brand: 'LG',
    model: 'OLED55C4',
    purchaseDate: '2025-11-15',
    warrantyStartDate: '2025-12-15',
    price: 125000,
    shopName: 'Croma',
    warrantyDuration: 1,
    warrantyUnit: 'years',
    warrantyMonths: 12,
    warrantyExpiryDate: '2026-12-15',
    description: '',
    notes: '',
    receiptUrl: '',
    receiptStoragePath: 'u1/p1/bill.pdf',
    receiptFileName: 'bill.pdf',
    receiptMimeType: 'application/pdf',
    receiptSizeBytes: 1024,
    receiptLocalId: '',
  };
  const details = getWarrantyDetails(product, ref);
  assert.equal(details.startDate, '2025-12-15');
  assert.equal(details.health, 'expiring_soon');
  assert.equal(details.remainingDays, 14);
});

test('EMI totalPayable, interest estimate, principal, and deduplication IDs', () => {
  const emi: EmiRecord = {
    id: 'emi1',
    userId: 'u1',
    loanName: 'MacBook Pro EMI',
    lenderName: 'HDFC Bank',
    totalLoanAmount: 120000,
    monthlyAmount: 10000,
    hasInterestRate: true,
    interestRate: 0,
    startDate: '2026-01-01',
    firstDueDate: '2026-01-31',
    dueDay: 31,
    endDate: '2026-12-31',
    totalInstalments: 12,
    paidInstalments: 2,
    lastPaidCycle: '2026-02',
    status: 'active',
    notes: '',
  };
  const state = getEmiComputedState(emi, new Date(2026, 2, 10));
  assert.equal(state.totalPayable, 120000);
  assert.equal(state.totalInterestEstimate, 0);
  assert.equal(state.remainingInstalments, 10);
  assert.equal(state.remainingPrincipal.available, true);
  assert.equal(state.remainingPrincipal.amount, 100000);

  const schedule = generateEmiSchedule(emi, new Date(2026, 2, 10));
  assert.equal(schedule[1].dueDateIso, '2026-02-28');
  assert.equal(buildEmiPaymentId('emi1', 3), 'pay_emi_emi1_inst_3');
});

test('Credit card cycle state clamps due dates and respects paid cycle', () => {
  const card: CreditCardRecord = {
    id: 'c1',
    userId: 'u1',
    bankName: 'ICICI Bank',
    cardNetwork: 'RuPay',
    nickname: 'Coral',
    lastFour: '4321',
    statementDay: 12,
    billingCycleDay: 12,
    dueDay: 31,
    outstandingAmount: 14500,
    minimumDueAmount: 1200,
    lastPaidCycle: '',
    notes: '',
  };
  const unpaid = getCardComputedState(card, new Date(2025, 1, 25)); // Feb 25 2025
  assert.equal(unpaid.cycleDueDateIso, '2025-02-28');
  assert.equal(unpaid.isDueSoon, true);
  assert.equal(unpaid.currentStatementIso, '2025-02-12');

  const paid = getCardComputedState(
    { ...card, lastPaidCycle: '2025-02' },
    new Date(2025, 1, 25)
  );
  assert.equal(paid.isPaidThisCycle, true);
  assert.equal(buildCardPaymentId('c1', '2025-02'), 'pay_card_c1_2025-02');
});

test('Smart notifications format in INR + DD MMM YYYY and stop after payment', () => {
  const ref = new Date('2026-12-20T03:00:00Z'); // IST: 2026-12-20
  const emi: EmiRecord = {
    id: 'emi9',
    userId: 'u1',
    loanName: 'AC Loan',
    lenderName: 'Bajaj',
    totalLoanAmount: 36000,
    monthlyAmount: 3000,
    hasInterestRate: false,
    interestRate: 0,
    startDate: '2026-01-22',
    firstDueDate: '2026-01-22',
    dueDay: 22,
    endDate: '2026-12-22',
    totalInstalments: 12,
    paidInstalments: 11,
    lastPaidCycle: '2026-11',
    status: 'active',
    notes: '',
  };
  const alerts = computeSmartNotifications([], [emi], [], {}, 'INR', {
    warrantyRemindersEnabled: true,
    emiRemindersEnabled: true,
    cardRemindersEnabled: true,
    reminderIntervals: [30, 7, 3, 1, 0],
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD MMM YYYY',
  }, [], ref);
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0].message.includes('₹3,000'));
  assert.ok(alerts[0].message.includes('22 Dec 2026'));

  const paidAlerts = computeSmartNotifications(
    [],
    [{ ...emi, paidInstalments: 12, status: 'completed' }],
    [],
    {},
    'INR',
    null,
    [],
    ref
  );
  assert.equal(paidAlerts.length, 0);
});

test('Timezone helper resolves Asia/Kolkata date boundary correctly', () => {
  // 2026-12-21T20:00:00Z is 2026-12-22 01:30 IST
  const utcEvening = new Date('2026-12-21T20:00:00Z');
  assert.equal(getTodayIsoInTimeZone('Asia/Kolkata', utcEvening), '2026-12-22');
  assert.equal(getTodayIsoInTimeZone('UTC', utcEvening), '2026-12-21');
});

test('Receipt MIME normalization and safe asset URL validation', () => {
  assert.equal(normalizeReceiptMimeType('image/jpg', 'bill.jpg'), 'image/jpeg');
  assert.equal(normalizeReceiptMimeType('image/pjpeg', 'bill.jpeg'), 'image/jpeg');
  assert.equal(normalizeReceiptMimeType('', 'invoice.pdf'), 'application/pdf');

  const fakeFile = { name: 'virus.exe', type: 'application/x-msdownload', size: 100 } as File;
  assert.ok(validateReceiptFile(fakeFile)?.includes('Only JPG'));

  assert.equal(isSafeAssetUrl('https://proj.supabase.co/storage/v1/object/sign/receipts/u/p/a.pdf'), true);
  assert.equal(isSafeAssetUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAssetUrl('http://insecure.example.com/file.pdf'), false);
});

test('Email provider config rejects unverified sender domains and escapes HTML', () => {
  assert.equal(isValidVerifiedSender('onboarding@resend.dev'), false);
  assert.equal(isValidVerifiedSender('no-reply@example.com'), false);
  assert.equal(isValidVerifiedSender('Bill Box <reminders@billbox.in>'), true);

  const cfgResend = resolveEmailProviderConfig((k) => {
    const map: Record<string, string> = {
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'Bill Box <reminders@billbox.in>',
    };
    return map[k];
  });
  assert.equal(cfgResend.provider, 'resend');

  const cfgMissing = resolveEmailProviderConfig(() => undefined);
  assert.equal(cfgMissing.provider, 'none');

  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  const html = buildReminderEmailHtml({
    userName: '<b>User</b>',
    title: 'EMI <due>',
    message: 'Pay ₹5,000',
    relatedName: 'TV & Soundbar',
    dueDate: '22 Dec 2026',
    categoryLabel: 'EMI Reminder',
    appUrl: 'javascript:alert(1)',
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('javascript:alert(1)'));
  assert.ok(html.includes('&lt;b&gt;User&lt;/b&gt;'));
});

test('Supabase migration files, RLS, private buckets, and Vercel config exist cleanly', () => {
  const requiredFiles = [
    'vercel.json',
    '.env.example',
    '.gitignore',
    'README.md',
    'public/sw-notifications.js',
    'supabase/config.toml',
    'supabase/migrations/20261222000100_billbox_base_schema.sql',
    'supabase/migrations/20261222000200_billbox_safe_alter_existing.sql',
    'supabase/migrations/20261222000300_billbox_rls_and_storage.sql',
    'supabase/tests/01_verify_schema.sql',
    'supabase/tests/02_verify_rls.sql',
    'supabase/tests/03_verify_storage.sql',
    'supabase/functions/dispatch-reminders/index.ts',
    'supabase/functions/delete-account/index.ts',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(rootDir, rel)), `Missing required file: ${rel}`);
  }

  const baseSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261222000100_billbox_base_schema.sql'),
    'utf8'
  );
  assert.ok(baseSql.includes("default 'INR'"));
  assert.ok(baseSql.includes("default 'Asia/Kolkata'"));
  assert.ok(baseSql.includes("default 'DD MMM YYYY'"));

  const rlsSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261222000300_billbox_rls_and_storage.sql'),
    'utf8'
  );
  assert.ok(rlsSql.includes('enable row level security'));
  assert.ok(rlsSql.includes('false,'));
  assert.ok(rlsSql.includes("'receipts'"));
  assert.ok(rlsSql.includes("'avatars'"));

  // Confirm no Firebase files remain in root
  const removedFirebase = [
    '.firebaserc',
    'firebase.json',
    'firebase-applet-config.json',
    'firestore.rules',
    'storage.rules',
    'src/firebase.ts',
    'public/firebase-messaging-sw.js',
  ];
  for (const rel of removedFirebase) {
    assert.equal(fs.existsSync(path.join(rootDir, rel)), false, `Firebase file still present: ${rel}`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.equal(Boolean(pkg.dependencies?.firebase), false);
  assert.equal(Boolean(pkg.dependencies?.['@supabase/supabase-js']), true);
});

import { buildUserReminders } from '../supabase/functions/dispatch-reminders/reminderEngine.ts';

test('Warranty edge cases: zero-month, expired, leap-year, and multi-year', () => {
  const ref = new Date(2026, 11, 23); // 2026-12-23
  const base: ProductRecord = {
    id: 'w_edge',
    userId: 'u1',
    name: 'QA Product',
    category: 'Appliances',
    brand: 'LG',
    model: '',
    purchaseDate: '2024-02-29',
    warrantyStartDate: '2024-02-29',
    price: 999,
    shopName: 'Store',
    warrantyDuration: 0,
    warrantyUnit: 'months',
    warrantyMonths: 0,
    warrantyExpiryDate: '2024-02-29',
    description: '',
    notes: '',
    receiptUrl: '',
    receiptStoragePath: '',
    receiptFileName: '',
    receiptMimeType: '',
    receiptSizeBytes: 0,
    receiptLocalId: '',
  };

  assert.equal(getWarrantyDetails(base, ref).label, 'No Warranty');
  assert.equal(addMonthsToIsoDate('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonthsToIsoDate('2024-02-29', 48), '2028-02-29');

  const multiYear = {
    ...base,
    warrantyDuration: 5,
    warrantyUnit: 'years' as const,
    warrantyMonths: 60,
    warrantyExpiryDate: addMonthsToIsoDate('2024-02-29', 60),
  };
  assert.equal(multiYear.warrantyExpiryDate, '2029-02-28');
  assert.equal(getWarrantyDetails(multiYear, ref).health, 'active');

  const expired = {
    ...base,
    warrantyMonths: 12,
    warrantyExpiryDate: '2025-02-28',
  };
  assert.equal(getWarrantyDetails(expired, ref).health, 'expired');
});

test('Receipt validator rejects empty files, oversized files, and unsupported SVG/EXE formats', () => {
  const emptyPdf = { name: 'empty.pdf', type: 'application/pdf', size: 0 } as File;
  assert.ok(validateReceiptFile(emptyPdf)?.includes('empty'));

  const hugeJpg = { name: 'huge.jpg', type: 'image/jpeg', size: 26 * 1024 * 1024 } as File;
  assert.ok(validateReceiptFile(hugeJpg)?.includes('25 MB'));

  const svgFile = { name: 'xss.svg', type: 'image/svg+xml', size: 512 } as File;
  assert.ok(validateReceiptFile(svgFile)?.includes('Only JPG'));

  const validPng = { name: 'bill.png', type: 'image/png', size: 12000 } as File;
  assert.equal(validateReceiptFile(validPng), null);
});

test('Reminder IDs match exactly between frontend and Edge Function engine (regression)', () => {
  const ref = new Date('2026-12-20T04:00:00Z'); // IST: 2026-12-20
  const product: ProductRecord = {
    id: 'prod_match_1',
    userId: 'u1',
    name: 'Laptop',
    category: 'Electronics',
    brand: 'Dell',
    model: '',
    purchaseDate: '2025-12-27',
    price: 99999,
    shopName: 'Dell',
    warrantyDuration: 1,
    warrantyUnit: 'years',
    warrantyMonths: 12,
    warrantyStartDate: '2025-12-27',
    warrantyExpiryDate: '2026-12-27',
    description: '',
    notes: '',
    receiptUrl: '',
    receiptStoragePath: '',
    receiptFileName: '',
    receiptMimeType: '',
    receiptSizeBytes: 0,
    receiptLocalId: '',
  };

  const emi: EmiRecord = {
    id: 'emi_match_1',
    userId: 'u1',
    loanName: 'Phone EMI',
    lenderName: 'HDFC',
    totalLoanAmount: 60000,
    monthlyAmount: 5000,
    hasInterestRate: false,
    interestRate: 0,
    startDate: '2026-01-20',
    firstDueDate: '2026-01-20',
    dueDay: 20,
    endDate: '2026-12-20',
    totalInstalments: 12,
    paidInstalments: 11,
    lastPaidCycle: '2026-11',
    status: 'active',
    notes: '',
  };

  const card: CreditCardRecord = {
    id: 'card_match_1',
    userId: 'u1',
    bankName: 'ICICI',
    cardNetwork: 'Visa',
    nickname: 'Amazon',
    lastFour: '1234',
    statementDay: 1,
    billingCycleDay: 1,
    dueDay: 18,
    outstandingAmount: 8500,
    minimumDueAmount: 500,
    lastPaidCycle: '',
    notes: '',
  };

  const clientIds = computeSmartNotifications([product], [emi], [card], {}, 'INR', {
    warrantyRemindersEnabled: true,
    emiRemindersEnabled: true,
    cardRemindersEnabled: true,
    reminderIntervals: [30, 7, 3, 1, 0],
    timezone: 'Asia/Kolkata',
  }, [], ref).map((n) => n.id).sort();

  const serverIds = buildUserReminders(
    {
      id: 'u1',
      email: 'u@example.com',
      display_name: 'User',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      warranty_reminders_enabled: true,
      emi_reminders_enabled: true,
      card_reminders_enabled: true,
      email_reminders_enabled: false,
      push_reminders_enabled: false,
      reminder_intervals: [30, 7, 3, 1, 0],
    },
    [{ id: product.id, user_id: 'u1', name: product.name, warranty_months: 12, warranty_expiry_date: product.warrantyExpiryDate }],
    [{ id: emi.id, user_id: 'u1', loan_name: emi.loanName, monthly_amount: emi.monthlyAmount, first_due_date: emi.firstDueDate, start_date: emi.startDate, due_day: emi.dueDay, total_instalments: emi.totalInstalments, paid_instalments: emi.paidInstalments, status: emi.status }],
    [{ id: card.id, user_id: 'u1', bank_name: card.bankName, nickname: card.nickname, last_four: card.lastFour, due_day: card.dueDay, outstanding_amount: card.outstandingAmount, last_paid_cycle: card.lastPaidCycle }],
    ref
  ).map((r) => r.id).sort();

  assert.deepEqual(serverIds, clientIds);

  // Disabled category toggles suppress reminders
  const disabled = computeSmartNotifications([product], [emi], [card], {}, 'INR', {
    warrantyRemindersEnabled: false,
    emiRemindersEnabled: false,
    cardRemindersEnabled: false,
    reminderIntervals: [30, 7, 3, 1, 0],
    timezone: 'Asia/Kolkata',
  }, [], ref);
  assert.equal(disabled.length, 0);
});

test('Unpaid past-due EMI and card records are NEVER auto-marked paid', () => {
  const ref = new Date('2026-12-25T05:00:00Z');
  const emi: EmiRecord = {
    id: 'emi_overdue_check',
    userId: 'u1',
    loanName: 'Bike Loan',
    lenderName: 'SBI',
    totalLoanAmount: 50000,
    monthlyAmount: 5000,
    hasInterestRate: false,
    interestRate: 0,
    startDate: '2026-11-10',
    firstDueDate: '2026-11-10',
    dueDay: 10,
    endDate: '2027-08-10',
    totalInstalments: 10,
    paidInstalments: 0,
    lastPaidCycle: '',
    status: 'active',
    notes: '',
  };
  const state = getEmiComputedState(emi, ref);
  assert.equal(state.isCompleted, false);
  assert.equal(state.isOverdue, true);
  assert.equal(state.overdueCount, 2);

  const card: CreditCardRecord = {
    id: 'card_overdue_check',
    userId: 'u1',
    bankName: 'HDFC',
    cardNetwork: 'Mastercard',
    nickname: 'Millennia',
    lastFour: '9876',
    statementDay: 1,
    billingCycleDay: 1,
    dueDay: 15,
    outstandingAmount: 12000,
    minimumDueAmount: 600,
    lastPaidCycle: '',
    notes: '',
  };
  const cState = getCardComputedState(card, ref);
  assert.equal(cState.isPaidThisCycle, false);
  assert.equal(cState.isOverdue, true);
});

test('DST timezone date boundary handles America/New_York and Asia/Kolkata accurately', () => {
  // 2026-03-08T07:30:00Z -> NY EDT (03:30 AM, 2026-03-08), IST (13:00 PM, 2026-03-08)
  const dst = new Date('2026-03-08T07:30:00Z');
  assert.equal(getTodayIsoInTimeZone('America/New_York', dst), '2026-03-08');
  assert.equal(getTodayIsoInTimeZone('Asia/Kolkata', dst), '2026-03-08');
  // 2026-03-08T22:00:00Z -> NY EDT (18:00, 2026-03-08), IST (03:30 AM, 2026-03-09)
  const eve = new Date('2026-03-08T22:00:00Z');
  assert.equal(getTodayIsoInTimeZone('America/New_York', eve), '2026-03-08');
  assert.equal(getTodayIsoInTimeZone('Asia/Kolkata', eve), '2026-03-09');
});

import {
  buildPushPayload,
  computeDeliveryStatus,
  isValidPushEndpoint,
  isValidVapidSubject,
  resolveWebPushConfig,
  sendWebPushToSubscriptions,
  shouldDeleteSubscription,
} from '../supabase/functions/dispatch-reminders/webPushProvider.ts';

test('Web Push provider validates VAPID subject, HTTPS endpoints, and config', () => {
  assert.equal(isValidVapidSubject('mailto:alerts@billbox.in'), true);
  assert.equal(isValidVapidSubject('https://billbox.in'), true);
  assert.equal(isValidVapidSubject('mailto:test@example.com'), false);
  assert.equal(isValidVapidSubject('http://billbox.in'), false);
  assert.equal(isValidVapidSubject(''), false);

  assert.equal(isValidPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123'), true);
  assert.equal(isValidPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  assert.equal(isValidPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(isValidPushEndpoint('https://localhost:3000/push'), false);
  assert.equal(isValidPushEndpoint('https://127.0.0.1/push'), false);
  assert.equal(isValidPushEndpoint('https://192.168.1.10/push'), false);
  assert.equal(isValidPushEndpoint('https://169.254.169.254/latest/meta-data'), false);

  const disabled = resolveWebPushConfig(() => undefined);
  assert.equal(disabled.enabled, false);

  const enabled = resolveWebPushConfig((k) => {
    const m: Record<string, string> = {
      WEB_PUSH_VAPID_PUBLIC_KEY: 'BPubKeyExample',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'PrivKeyExample',
      WEB_PUSH_SUBJECT: 'mailto:reminders@billbox.in',
    };
    return m[k];
  });
  assert.equal(enabled.enabled, true);

  assert.equal(shouldDeleteSubscription(404), true);
  assert.equal(shouldDeleteSubscription(410), true);
  assert.equal(shouldDeleteSubscription(500), false);
  assert.equal(shouldDeleteSubscription(429), false);

  const payload = buildPushPayload({
    title: 'EMI Due',
    message: 'Pay ₹5,000',
    targetSection: 'emis',
    reminderId: 'emi_1_d3',
  });
  assert.equal(payload.url, '/?section=emis');
  assert.equal(payload.tag, 'billbox-emi_1_d3');

  assert.equal(computeDeliveryStatus('sent', 'sent'), 'sent');
  assert.equal(computeDeliveryStatus('sent', 'failed'), 'partial');
  assert.equal(computeDeliveryStatus('failed', 'sent'), 'partial');
  assert.equal(computeDeliveryStatus('sent', 'skipped'), 'sent');
  assert.equal(computeDeliveryStatus('skipped', 'sent'), 'sent');
  assert.equal(computeDeliveryStatus('failed', 'skipped'), 'failed');
  assert.equal(computeDeliveryStatus('skipped', 'skipped'), 'skipped');
});

async function runAsyncTests() {
  const validConfig = resolveWebPushConfig((k) => {
    const m: Record<string, string> = {
      WEB_PUSH_VAPID_PUBLIC_KEY: 'BPub',
      WEB_PUSH_VAPID_PRIVATE_KEY: 'Priv',
      WEB_PUSH_SUBJECT: 'mailto:reminders@billbox.in',
    };
    return m[k];
  });
  const payload = buildPushPayload({
    title: 'Warranty Expiring',
    message: 'Expires in 3 days',
    targetSection: 'warranties',
    reminderId: 'war_1_d3',
  });

  // 1. Disabled config skips cleanly
  const skippedCfg = await sendWebPushToSubscriptions(
    [{ endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: 'p', auth: 'a' }],
    payload,
    { enabled: false, vapidPublicKey: '', vapidPrivateKey: '', subject: '' },
    async () => {
      throw new Error('should not be called');
    },
    2,
    0
  );
  assert.equal(skippedCfg.status, 'skipped');
  assert.equal(skippedCfg.attempts, 0);

  // 2. Retries transient 503 then succeeds
  let transientCalls = 0;
  const retried = await sendWebPushToSubscriptions(
    [{ endpoint: 'https://fcm.googleapis.com/fcm/send/retry', p256dh: 'p', auth: 'a' }],
    payload,
    validConfig,
    async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        const err = Object.assign(new Error('Service Unavailable'), { statusCode: 503 });
        throw err;
      }
    },
    2,
    0
  );
  assert.equal(retried.status, 'sent');
  assert.equal(retried.attempts, 2);
  assert.equal(retried.sentCount, 1);

  // 3. Flags 410 Gone endpoints for deletion without retry, while delivering to valid device
  let goneCalls = 0;
  const mixed = await sendWebPushToSubscriptions(
    [
      { endpoint: 'https://fcm.googleapis.com/fcm/send/gone', p256dh: 'p1', auth: 'a1' },
      { endpoint: 'https://fcm.googleapis.com/fcm/send/live', p256dh: 'p2', auth: 'a2' },
    ],
    payload,
    validConfig,
    async (sub) => {
      if (sub.endpoint.endsWith('/gone')) {
        goneCalls += 1;
        throw Object.assign(new Error('Gone'), { statusCode: 410 });
      }
    },
    2,
    0
  );
  assert.equal(goneCalls, 1);
  assert.equal(mixed.status, 'sent');
  assert.equal(mixed.sentCount, 1);
  assert.equal(mixed.failedCount, 1);
  assert.deepEqual(mixed.staleEndpoints, ['https://fcm.googleapis.com/fcm/send/gone']);

  // 4. Rejects non-HTTPS / private endpoints and queues them for cleanup
  const blockedLocal = await sendWebPushToSubscriptions(
    [{ endpoint: 'http://127.0.0.1:8080/push', p256dh: 'p', auth: 'a' }],
    payload,
    validConfig,
    async () => {
      throw new Error('sender must never be called for unsafe endpoint');
    },
    2,
    0
  );
  assert.equal(blockedLocal.status, 'failed');
  assert.deepEqual(blockedLocal.staleEndpoints, ['http://127.0.0.1:8080/push']);

  passed += 1;
  console.log('PASS: Web Push delivery retries transient errors, cleans up 404/410 subscriptions, and blocks unsafe endpoints');
  console.log(`\nAll ${passed} Bill Box Supabase unit & regression tests passed.`);
}

runAsyncTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
