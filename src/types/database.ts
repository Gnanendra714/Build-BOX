export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  photo_url: string;
  currency: string;
  locale: string;
  timezone: string;
  date_format: string;
  warranty_reminders_enabled: boolean;
  emi_reminders_enabled: boolean;
  card_reminders_enabled: boolean;
  email_reminders_enabled: boolean;
  push_reminders_enabled: boolean;
  reminder_intervals: number[];
  created_at: string;
  updated_at: string;
}

export interface ProductRow {
  id: string;
  user_id: string;
  name: string | null;
  product_name: string | null;
  category: string;
  brand: string | null;
  model: string | null;
  purchase_date: string;
  price: number | string | null;
  purchase_price: number | string | null;
  shop_name: string | null;
  seller: string | null;
  warranty_duration: number | null;
  warranty_unit: string | null;
  warranty_months: number | null;
  warranty_start_date: string | null;
  warranty_expiry_date: string | null;
  description: string | null;
  notes: string | null;
  receipt_url: string | null;
  receipt_storage_path: string | null;
  receipt_file_name: string | null;
  receipt_mime_type: string | null;
  receipt_size_bytes: number | string | null;
  receipt_local_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReceiptRow {
  id: string;
  user_id: string;
  product_id: string;
  storage_path: string | null;
  file_path: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number | string | null;
  file_size: number | string | null;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface WarrantyRow {
  id: string;
  user_id: string;
  product_id: string;
  start_date: string;
  duration: number;
  unit: 'months' | 'years';
  months: number;
  expiry_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationPreferencesRow {
  user_id: string;
  warranty_reminders_enabled: boolean;
  emi_reminders_enabled: boolean;
  card_reminders_enabled: boolean;
  email_reminders_enabled: boolean;
  push_reminders_enabled: boolean;
  reminder_intervals: number[];
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface EmiRow {
  id: string;
  user_id: string;
  loan_name: string;
  lender_name: string;
  total_loan_amount: number | string;
  monthly_amount: number | string;
  has_interest_rate: boolean;
  interest_rate: number | string;
  start_date: string;
  first_due_date: string;
  due_day: number;
  end_date: string;
  total_instalments: number | null;
  total_installments: number | null;
  paid_instalments: number;
  last_paid_cycle: string;
  status: 'active' | 'completed';
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface EmiPaymentRow {
  id: string;
  user_id: string;
  emi_id: string;
  instalment_number: number;
  cycle_key: string;
  amount: number | string;
  paid_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface CreditCardRow {
  id: string;
  user_id: string;
  bank_name: string;
  card_network: string;
  nickname: string;
  last_four: string;
  statement_day: number;
  billing_cycle_day: number;
  due_day: number;
  outstanding_amount: number | string;
  minimum_due_amount: number | string;
  last_paid_cycle: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface CardPaymentRow {
  id: string;
  user_id: string;
  card_id: string;
  cycle_key: string;
  amount: number | string;
  paid_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentHistoryRow {
  id: string;
  user_id: string;
  source_type: 'emi' | 'credit_card';
  source_id: string;
  title: string;
  institution: string;
  amount: number | string;
  cycle_key: string;
  instalment_number: number;
  paid_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationStateRow {
  id: string;
  user_id: string;
  read: boolean;
  deleted: boolean;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  category: 'warranty' | 'emi' | 'credit_card';
  reminder_type: string;
  title: string;
  message: string;
  related_name: string;
  target_section: 'warranties' | 'emis' | 'cards';
  target_id: string;
  due_date: string;
  delivery_status: 'pending' | 'sent' | 'partial' | 'skipped' | 'failed';
  email_status: 'sent' | 'skipped' | 'failed';
  push_status: 'sent' | 'skipped' | 'failed';
  email_attempts: number;
  push_attempts: number;
  last_error: string;
  read: boolean;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}
