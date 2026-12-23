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
  name: string;
  category: string;
  brand: string;
  model: string;
  purchase_date: string;
  price: number | string;
  shop_name: string;
  warranty_duration: number;
  warranty_unit: string;
  warranty_months: number;
  warranty_start_date: string | null;
  warranty_expiry_date: string;
  description: string;
  notes: string;
  receipt_url: string;
  receipt_storage_path: string;
  receipt_file_name: string;
  receipt_mime_type: string;
  receipt_size_bytes: number;
  receipt_local_id: string;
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
  total_instalments: number;
  paid_instalments: number;
  last_paid_cycle: string;
  status: 'active' | 'completed';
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
