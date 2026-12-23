import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  isSupabaseConfigured,
  mapSupabaseUser,
  supabase,
} from "../integrations/supabase/client";
import { computeSmartNotifications } from "../services/notifications";
import {
  CARD_NETWORK_OPTIONS,
  DEFAULT_CURRENCY,
  DEFAULT_DATE_FORMAT,
  DEFAULT_LOCALE,
  DEFAULT_REMINDER_INTERVALS,
  DEFAULT_TIMEZONE,
  FIELD_LIMITS,
  type AppAuthUser,
  type CardNetwork,
  type CreditCardRecord,
  type CurrencyCode,
  type DateFormatOption,
  type EmiRecord,
  type NotificationHistoryDoc,
  type NotificationStateRecord,
  type PaymentHistoryRecord,
  type ProductRecord,
  type SmartNotification,
  type UserProfile,
  type WarrantyUnit,
} from "../types/billbox";
import type {
  CreditCardRow,
  EmiRow,
  NotificationRow,
  NotificationStateRow,
  PaymentHistoryRow,
  ProductRow,
  ProfileRow,
  ReceiptRow,
} from "../types/database";
import {
  addMonthsToIsoDate,
  getCurrentCycleKey,
  getDateInTimeZone,
  getIsoForDayInMonth,
  getTodayIso,
  getTodayIsoInTimeZone,
  isSafeAssetUrl,
  isValidIsoCalendarDate,
  parseIsoDateLocal,
} from "../utils/dates";
import {
  createReceiptDeletionPlan,
  deleteProductWithReceiptActions,
  deleteReceiptWithActions,
} from "../utils/receiptDeletion";
import {
  getSignedAvatarUrl,
  getSignedReceiptUrl,
  removeProfileAvatarAsset,
  removeReceiptAsset,
  uploadProfileAvatar,
  uploadReceiptAsset,
} from "../utils/receiptStorage";

export interface ProductInput {
  id?: string;
  name: string;
  category: ProductRecord["category"];
  brand: string;
  model?: string;
  purchaseDate: string;
  warrantyStartDate?: string;
  price: number;
  shopName: string;
  warrantyDuration: number;
  warrantyUnit: WarrantyUnit;
  description: string;
  notes: string;
  receiptFile?: File | null;
  clearExistingReceipt?: boolean;
  onUploadProgress?: (percent: number) => void;
}

export interface EmiInput {
  id?: string;
  loanName: string;
  lenderName: string;
  totalLoanAmount: number;
  monthlyAmount: number;
  hasInterestRate: boolean;
  interestRate: number;
  startDate: string;
  firstDueDate: string;
  dueDay: number;
  totalInstalments: number;
  paidInstalments: number;
  notes: string;
}

export interface CreditCardInput {
  id?: string;
  bankName: string;
  cardNetwork?: CardNetwork;
  nickname: string;
  lastFour: string;
  statementDay?: number;
  billingCycleDay: number;
  dueDay: number;
  outstandingAmount: number;
  minimumDueAmount: number;
  notes: string;
}

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  needsEmailConfirmation?: boolean;
}

interface BillBoxContextValue {
  supabaseConfigured: boolean;
  authReady: boolean;
  isPasswordRecovery: boolean;
  user: AppAuthUser | null;
  loadingData: boolean;
  authError: string | null;
  profile: UserProfile | null;
  products: ProductRecord[];
  emis: EmiRecord[];
  creditCards: CreditCardRecord[];
  paymentHistory: PaymentHistoryRecord[];
  notifications: SmartNotification[];
  unreadCount: number;
  currency: CurrencyCode;
  dateFormat: DateFormatOption;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<AuthActionResult>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName: string,
  ) => Promise<AuthActionResult>;
  resendVerificationEmail: (email: string) => Promise<AuthActionResult>;
  sendPasswordResetEmail: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  clearPasswordRecovery: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateAccountProfile: (updates: {
    displayName?: string;
    photoFile?: File | null;
  }) => Promise<void>;
  deleteAccount: (confirmationText: string) => Promise<AuthActionResult>;
  refreshReceiptUrl: (storagePath: string) => Promise<string>;
  saveProduct: (input: ProductInput) => Promise<ProductRecord>;
  deleteReceipt: (product: ProductRecord) => Promise<void>;
  deleteProduct: (product: ProductRecord) => Promise<void>;
  saveEmi: (input: EmiInput) => Promise<EmiRecord>;
  markEmiInstalmentPaid: (
    emi: EmiRecord,
    paidDate?: string,
    notes?: string,
  ) => Promise<void>;
  undoEmiInstalmentPaid: (emi: EmiRecord) => Promise<void>;
  deleteEmi: (emiId: string) => Promise<void>;
  saveCreditCard: (input: CreditCardInput) => Promise<CreditCardRecord>;
  markCardPaymentPaid: (
    card: CreditCardRecord,
    amountPaid?: number,
    paidDate?: string,
    notes?: string,
    cycleKeyOverride?: string,
  ) => Promise<void>;
  reopenCardCycle: (
    card: CreditCardRecord,
    cycleKeyOverride?: string,
  ) => Promise<void>;
  updateCardOutstanding: (
    card: CreditCardRecord,
    amount: number,
  ) => Promise<void>;
  deleteCreditCard: (cardId: string) => Promise<void>;
  setNotificationRead: (notificationId: string, read: boolean) => Promise<void>;
  deleteNotification: (notification: SmartNotification) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateUserPreferences: (updates: {
    currency?: CurrencyCode;
    dateFormat?: DateFormatOption;
    warrantyRemindersEnabled?: boolean;
    emiRemindersEnabled?: boolean;
    cardRemindersEnabled?: boolean;
    emailRemindersEnabled?: boolean;
    pushRemindersEnabled?: boolean;
    reminderIntervals?: number[];
    timezone?: string;
  }) => Promise<void>;
}

const BillBoxContext = createContext<BillBoxContextValue | null>(null);

function generateId(): string {
  return crypto.randomUUID();
}

function normalizeCurrency(raw: string | undefined): CurrencyCode {
  if (
    raw === "INR" ||
    raw === "USD" ||
    raw === "EUR" ||
    raw === "GBP" ||
    raw === "CAD" ||
    raw === "AUD"
  ) {
    return raw;
  }
  return DEFAULT_CURRENCY;
}

function normalizeDateFormat(raw: string | undefined): DateFormatOption {
  if (raw === "DD MMM YYYY" || raw === "YYYY-MM-DD" || raw === "MM/DD/YYYY") {
    return raw;
  }
  return DEFAULT_DATE_FORMAT;
}

function normalizeCardNetwork(raw: string | undefined): CardNetwork {
  if (raw && (CARD_NETWORK_OPTIONS as readonly string[]).includes(raw)) {
    return raw as CardNetwork;
  }
  return "Other";
}

interface NotificationPrefsRow {
  user_id?: string;
  warranty_reminders_enabled?: boolean;
  emi_reminders_enabled?: boolean;
  card_reminders_enabled?: boolean;
  email_reminders_enabled?: boolean;
  push_reminders_enabled?: boolean;
  reminder_intervals?: number[];
  timezone?: string;
}

function mapProfileRow(
  row: Partial<ProfileRow> & { id: string },
  prefsRow: NotificationPrefsRow | null = null,
  fallbackAvatar = "",
): UserProfile {
  const intervals = Array.isArray(prefsRow?.reminder_intervals)
    ? prefsRow.reminder_intervals
    : Array.isArray(row.reminder_intervals)
      ? row.reminder_intervals
      : [...DEFAULT_REMINDER_INTERVALS];

  return {
    uid: row.id,
    displayName: row.display_name || "",
    email: row.email || "",
    photoURL: fallbackAvatar || row.photo_url || "",
    currency: normalizeCurrency(row.currency),
    locale: row.locale || DEFAULT_LOCALE,
    dateFormat: normalizeDateFormat(row.date_format),
    warrantyRemindersEnabled:
      prefsRow?.warranty_reminders_enabled ??
      row.warranty_reminders_enabled ??
      true,
    emiRemindersEnabled:
      prefsRow?.emi_reminders_enabled ?? row.emi_reminders_enabled ?? true,
    cardRemindersEnabled:
      prefsRow?.card_reminders_enabled ?? row.card_reminders_enabled ?? true,
    emailRemindersEnabled:
      prefsRow?.email_reminders_enabled ?? row.email_reminders_enabled ?? false,
    pushRemindersEnabled:
      prefsRow?.push_reminders_enabled ?? row.push_reminders_enabled ?? false,
    reminderIntervals: intervals,
    timezone: prefsRow?.timezone || row.timezone || DEFAULT_TIMEZONE,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProductRow(row: ProductRow): ProductRecord {
  const months = Number(row.warranty_months || 0);
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name || row.product_name || "Untitled product",
    category: row.category as ProductRecord["category"],
    brand: row.brand || "",
    model: row.model || "",
    purchaseDate: row.purchase_date,
    price: Number(row.price ?? row.purchase_price ?? 0),
    shopName: row.shop_name || row.seller || "",
    warrantyDuration:
      typeof row.warranty_duration === "number"
        ? row.warranty_duration
        : months,
    warrantyUnit: row.warranty_unit === "years" ? "years" : "months",
    warrantyMonths: months,
    warrantyStartDate: row.warranty_start_date || row.purchase_date,
    warrantyExpiryDate:
      row.warranty_expiry_date ||
      addMonthsToIsoDate(row.warranty_start_date || row.purchase_date, months),
    description: row.description || "",
    notes: row.notes || "",
    receiptUrl: row.receipt_url || "",
    receiptStoragePath: row.receipt_storage_path || "",
    receiptFileName: row.receipt_file_name || "",
    receiptMimeType: row.receipt_mime_type || "",
    receiptSizeBytes: Number(row.receipt_size_bytes || 0),
    receiptLocalId: row.receipt_local_id || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEmiRow(row: EmiRow): EmiRecord {
  return {
    id: row.id,
    userId: row.user_id,
    loanName: row.loan_name,
    lenderName: row.lender_name || "",
    totalLoanAmount: Number(row.total_loan_amount || 0),
    monthlyAmount: Number(row.monthly_amount || 0),
    hasInterestRate: Boolean(row.has_interest_rate),
    interestRate: Number(row.interest_rate || 0),
    startDate: row.start_date,
    firstDueDate: row.first_due_date || row.start_date || getTodayIso(),
    dueDay: Number(row.due_day || 1),
    endDate: row.end_date,
    totalInstalments: Number(
      row.total_instalments ?? row.total_installments ?? 1,
    ),
    paidInstalments: Number(row.paid_instalments || 0),
    lastPaidCycle: row.last_paid_cycle || "",
    status: row.status === "completed" ? "completed" : "active",
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCardRow(row: CreditCardRow): CreditCardRecord {
  return {
    id: row.id,
    userId: row.user_id,
    bankName: row.bank_name,
    cardNetwork: normalizeCardNetwork(row.card_network),
    nickname: row.nickname || "",
    lastFour: row.last_four,
    statementDay: Number(row.statement_day || row.billing_cycle_day || 1),
    billingCycleDay: Number(row.billing_cycle_day || 1),
    dueDay: Number(row.due_day || 1),
    outstandingAmount: Number(row.outstanding_amount || 0),
    minimumDueAmount: Number(row.minimum_due_amount || 0),
    lastPaidCycle: row.last_paid_cycle || "",
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapHistoryRow(row: PaymentHistoryRow): PaymentHistoryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    title: row.title,
    institution: row.institution || "",
    amount: Number(row.amount || 0),
    cycleKey: row.cycle_key,
    instalmentNumber: Number(row.instalment_number || 0),
    paidDate: row.paid_date,
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNotificationRow(row: NotificationRow): NotificationHistoryDoc {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    reminderType: row.reminder_type as NotificationHistoryDoc["reminderType"],
    title: row.title,
    message: row.message,
    relatedName: row.related_name,
    targetSection: row.target_section,
    targetId: row.target_id,
    dueDate: row.due_date,
    deliveryStatus: row.delivery_status,
    emailStatus: row.email_status,
    pushStatus: row.push_status,
    read: Boolean(row.read),
    deleted: Boolean(row.deleted),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function BillBoxProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [user, setUser] = useState<AppAuthUser | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [emis, setEmis] = useState<EmiRecord[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardRecord[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryRecord[]>(
    [],
  );
  const [notificationStates, setNotificationStates] = useState<
    Record<string, NotificationStateRecord>
  >({});
  const [serverNotifications, setServerNotifications] = useState<
    NotificationHistoryDoc[]
  >([]);
  const inFlightPaymentsRef = useRef<Set<string>>(new Set());

  const clearAllUserState = useCallback(() => {
    setProfile(null);
    setProducts([]);
    setEmis([]);
    setCreditCards([]);
    setPaymentHistory([]);
    setNotificationStates({});
    setServerNotifications([]);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError("Your previous session expired. Please sign in again.");
        setUser(null);
        clearAllUserState();
      } else {
        setUser(mapSupabaseUser(data.session?.user ?? null));
      }
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        if (event === "PASSWORD_RECOVERY") {
          setIsPasswordRecovery(true);
        }
        if (event === "SIGNED_OUT") {
          setUser(null);
          clearAllUserState();
          setIsPasswordRecovery(false);
          return;
        }
        const mapped = mapSupabaseUser(session?.user ?? null);
        setUser(mapped);
        if (!mapped) {
          clearAllUserState();
        }
        setAuthReady(true);
      },
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [clearAllUserState]);

  const loadAllUserData = useCallback(
    async (authUser: AppAuthUser) => {
      if (!supabase) return;
      const uid = authUser.uid;
      clearAllUserState();
      setLoadingData(true);

      try {
        // Ensure profile row exists with regional defaults (INR, en-IN, Asia/Kolkata, DD MMM YYYY)
        let { data: profileRow, error: profileFetchErr } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", uid)
          .maybeSingle();

        if (profileFetchErr) {
          throw profileFetchErr;
        }

        if (!profileRow) {
          const safePhoto =
            authUser.photoURL && isSafeAssetUrl(authUser.photoURL)
              ? authUser.photoURL.slice(0, 500)
              : "";
          const coreProfile = {
            id: uid,
            email: authUser.email.slice(0, 254),
            display_name: (authUser.displayName || "Household Member").slice(
              0,
              120,
            ),
            photo_url: safePhoto,
            currency: DEFAULT_CURRENCY,
            timezone: DEFAULT_TIMEZONE,
          };
          const { data: insertedProfile, error: insertErr } = await supabase
            .from("profiles")
            .upsert(
              {
                ...coreProfile,
                locale: DEFAULT_LOCALE,
                date_format: DEFAULT_DATE_FORMAT,
              },
              { onConflict: "id" },
            )
            .select("*")
            .single();
          if (insertErr) throw insertErr;
          if (insertedProfile) profileRow = insertedProfile;

          const { error: preferencesErr } = await supabase
            .from("notification_preferences")
            .upsert({ user_id: uid }, { onConflict: "user_id" });
          if (preferencesErr) throw preferencesErr;
        }

        const { data: prefsRow, error: prefsErr } = await supabase
          .from("notification_preferences")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();
        if (prefsErr) throw prefsErr;

        let avatarUrl = "";
        const rawPhoto = (profileRow as ProfileRow | null)?.photo_url || "";
        if (
          rawPhoto &&
          !rawPhoto.startsWith("http") &&
          !rawPhoto.startsWith("blob:")
        ) {
          avatarUrl = await getSignedAvatarUrl(rawPhoto);
        }

        if (profileRow) {
          setProfile(
            mapProfileRow(
              profileRow as Partial<ProfileRow> & { id: string },
              (prefsRow as NotificationPrefsRow | null) ?? null,
              avatarUrl,
            ),
          );
        }

        const [
          productsRes,
          receiptsRes,
          emisRes,
          cardsRes,
          historyRes,
          statesRes,
          notifsRes,
        ] = await Promise.all([
          supabase
            .from("products")
            .select("*")
            .eq("user_id", uid)
            .order("purchase_date", { ascending: false })
            .limit(200),
          supabase
            .from("receipts")
            .select(
              "id, user_id, product_id, storage_path, file_path, file_name, mime_type, size_bytes, file_size, is_primary",
            )
            .eq("user_id", uid)
            .eq("is_primary", true)
            .limit(200),
          supabase
            .from("emis")
            .select("*")
            .eq("user_id", uid)
            .order("due_day", { ascending: true })
            .limit(200),
          supabase
            .from("credit_cards")
            .select("*")
            .eq("user_id", uid)
            .order("due_day", { ascending: true })
            .limit(200),
          supabase
            .from("payment_history")
            .select("*")
            .eq("user_id", uid)
            .order("paid_date", { ascending: false })
            .limit(300),
          supabase
            .from("notification_states")
            .select("*")
            .eq("user_id", uid)
            .limit(300),
          supabase
            .from("notifications")
            .select("*")
            .eq("user_id", uid)
            .order("created_at", { ascending: false })
            .limit(150),
        ]);

        const firstQueryErr =
          productsRes.error ||
          receiptsRes.error ||
          emisRes.error ||
          cardsRes.error ||
          historyRes.error ||
          statesRes.error ||
          notifsRes.error;
        if (firstQueryErr) {
          throw firstQueryErr;
        }

        if (productsRes.data) {
          const receiptsByProduct = new Map(
            ((receiptsRes.data || []) as ReceiptRow[]).map((receipt) => [
              receipt.product_id,
              receipt,
            ]),
          );
          setProducts(
            (productsRes.data as ProductRow[]).map((row) => {
              const product = mapProductRow(row);
              const receipt = receiptsByProduct.get(product.id);
              if (!receipt) return product;
              return {
                ...product,
                receiptStoragePath:
                  receipt.storage_path || receipt.file_path || product.receiptStoragePath,
                receiptFileName: receipt.file_name || product.receiptFileName,
                receiptMimeType: receipt.mime_type || product.receiptMimeType,
                receiptSizeBytes: Number(
                  receipt.size_bytes ?? receipt.file_size ?? product.receiptSizeBytes,
                ),
              };
            }),
          );
        }
        if (emisRes.data) {
          setEmis((emisRes.data as EmiRow[]).map(mapEmiRow));
        }
        if (cardsRes.data) {
          setCreditCards((cardsRes.data as CreditCardRow[]).map(mapCardRow));
        }
        if (historyRes.data) {
          setPaymentHistory(
            (historyRes.data as PaymentHistoryRow[]).map(mapHistoryRow),
          );
        }
        if (statesRes.data) {
          const map: Record<string, NotificationStateRecord> = {};
          for (const raw of statesRes.data as NotificationStateRow[]) {
            map[raw.id] = {
              id: raw.id,
              userId: raw.user_id,
              read: Boolean(raw.read),
              deleted: Boolean(raw.deleted),
              readAt: raw.read_at,
              createdAt: raw.created_at,
              updatedAt: raw.updated_at,
            };
          }
          setNotificationStates(map);
        }
        if (notifsRes.data) {
          setServerNotifications(
            (notifsRes.data as NotificationRow[]).map(mapNotificationRow),
          );
        }
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : "Unable to load vault data.";
        if (
          msg.toLowerCase().includes("jwt") ||
          msg.toLowerCase().includes("expired")
        ) {
          setAuthError("Your session expired. Please sign in again.");
        } else {
          setAuthError(msg);
        }
      } finally {
        setLoadingData(false);
      }
    },
    [clearAllUserState],
  );

  useEffect(() => {
    if (!authReady || !user) return;
    loadAllUserData(user);
  }, [authReady, user, loadAllUserData]);

  // ---------------------------------------------------------------------------
  // Authentication Methods
  // ---------------------------------------------------------------------------
  const signInWithEmail = async (
    email: string,
    password: string,
  ): Promise<AuthActionResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setAuthError(error.message);
      return { ok: false, message: error.message };
    }
    return { ok: true };
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    fullName: string,
  ): Promise<AuthActionResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    setAuthError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
        data: {
          full_name: fullName.trim().slice(0, 120),
        },
      },
    });
    if (error) {
      setAuthError(error.message);
      return { ok: false, message: error.message };
    }
    if (!data.session) {
      return {
        ok: true,
        needsEmailConfirmation: true,
        message:
          "Account created! Check your inbox to verify your email address before signing in.",
      };
    }
    return { ok: true, message: "Account created and signed in." };
  };

  const resendVerificationEmail = async (
    email: string,
  ): Promise<AuthActionResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      message: "Verification email sent. Check your inbox and spam folder.",
    };
  };

  const sendPasswordResetEmail = async (
    email: string,
  ): Promise<AuthActionResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/`,
    });
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      message: "Password reset link sent to your email address.",
    };
  };

  const updatePassword = async (
    newPassword: string,
  ): Promise<AuthActionResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    if (newPassword.length < 8) {
      return {
        ok: false,
        message: "Password must be at least 8 characters long.",
      };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, message: error.message };
    setIsPasswordRecovery(false);
    return { ok: true, message: "Password updated successfully." };
  };

  const clearPasswordRecovery = () => setIsPasswordRecovery(false);

  const signInWithGoogle = async () => {
    if (!supabase) {
      setAuthError("Supabase is not configured.");
      return;
    }
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
    if (error) {
      setAuthError(error.message);
    }
  };

  const signOutUser = async () => {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(error.message);
    }
    setUser(null);
    clearAllUserState();
    setAuthError(null);
  };

  const updateAccountProfile = async (updates: {
    displayName?: string;
    photoFile?: File | null;
  }) => {
    if (!supabase || !user) throw new Error("You must be signed in.");
    let nextDisplayPhoto = profile?.photoURL || "";
    let previousPhotoPath = "";
    let uploadedPhotoPath = "";

    if (updates.photoFile) {
      const { data: currentProfile, error: profileFetchErr } = await supabase
        .from("profiles")
        .select("photo_url")
        .eq("id", user.uid)
        .single();
      if (profileFetchErr) throw new Error(profileFetchErr.message);
      previousPhotoPath = currentProfile.photo_url || "";
      const uploaded = await uploadProfileAvatar(updates.photoFile, user.uid);
      uploadedPhotoPath = uploaded.storagePath;
      nextDisplayPhoto = uploaded.signedUrl;
    }

    const nextName =
      typeof updates.displayName === "string"
        ? updates.displayName.trim().slice(0, 120)
        : profile?.displayName || user.displayName;
    const previousName = profile?.displayName || user.displayName;

    const payload: Record<string, unknown> = { display_name: nextName };
    if (updates.photoFile) {
      payload.photo_url = uploadedPhotoPath;
    }

    const { error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", user.uid);
    if (error) {
      if (uploadedPhotoPath) {
        try {
          await removeProfileAvatarAsset(uploadedPhotoPath);
        } catch (cleanupError) {
          throw new Error(
            `${error.message}; uploaded profile photo cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`,
          );
        }
      }
      throw new Error(error.message);
    }

    const { error: authUpdateErr } = await supabase.auth.updateUser({
      data: { full_name: nextName },
    });
    if (authUpdateErr) {
      const rollbackPatch: Record<string, unknown> = {
        display_name: previousName,
      };
      if (updates.photoFile) rollbackPatch.photo_url = previousPhotoPath;
      const { error: rollbackErr } = await supabase
        .from("profiles")
        .update(rollbackPatch)
        .eq("id", user.uid);
      let cleanupErr: Error | null = null;
      if (uploadedPhotoPath) {
        try {
          await removeProfileAvatarAsset(uploadedPhotoPath);
        } catch (error) {
          cleanupErr =
            error instanceof Error ? error : new Error(String(error));
        }
      }
      const followUpErrors = [
        rollbackErr ? `profile rollback failed: ${rollbackErr.message}` : "",
        cleanupErr
          ? `uploaded profile photo cleanup failed: ${cleanupErr.message}`
          : "",
      ].filter(Boolean);
      throw new Error(
        followUpErrors.length > 0
          ? `${authUpdateErr.message}; ${followUpErrors.join("; ")}`
          : authUpdateErr.message,
      );
    }

    setUser((prev) =>
      prev
        ? {
            ...prev,
            displayName: nextName,
            photoURL: updates.photoFile ? nextDisplayPhoto : prev.photoURL,
          }
        : prev,
    );
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            displayName: nextName,
            photoURL: updates.photoFile ? nextDisplayPhoto : prev.photoURL,
          }
        : prev,
    );
    if (
      uploadedPhotoPath &&
      previousPhotoPath &&
      previousPhotoPath !== uploadedPhotoPath &&
      previousPhotoPath.startsWith(`${user.uid}/`)
    ) {
      await removeProfileAvatarAsset(previousPhotoPath);
    }
  };

  const deleteAccount = async (
    confirmationText: string,
  ): Promise<AuthActionResult> => {
    if (!supabase || !user)
      return { ok: false, message: "You must be signed in." };
    if (confirmationText.trim() !== "DELETE") {
      return {
        ok: false,
        message: "Type DELETE to confirm permanent account deletion.",
      };
    }

    const { data, error } = await supabase.functions.invoke("delete-account", {
      body: { confirmation: "DELETE" },
    });
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      return {
        ok: false,
        message:
          error?.message ||
          "Account deletion requires the delete-account Supabase Edge Function to be deployed.",
      };
    }

    await signOutUser();
    return {
      ok: true,
      message: "Your account and vault records have been permanently deleted.",
    };
  };

  const refreshReceiptUrl = useCallback(async (storagePath: string) => {
    return getSignedReceiptUrl(storagePath);
  }, []);

  const currency: CurrencyCode = profile?.currency || DEFAULT_CURRENCY;
  const dateFormat: DateFormatOption =
    profile?.dateFormat || DEFAULT_DATE_FORMAT;

  const notifications = useMemo(
    () =>
      computeSmartNotifications(
        products,
        emis,
        creditCards,
        notificationStates,
        currency,
        profile,
        serverNotifications,
      ),
    [
      products,
      emis,
      creditCards,
      notificationStates,
      currency,
      profile,
      serverNotifications,
    ],
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  // ---------------------------------------------------------------------------
  // Products, Warranties & Receipts CRUD
  // ---------------------------------------------------------------------------
  const saveProduct = async (input: ProductInput): Promise<ProductRecord> => {
    if (!supabase || !user)
      throw new Error("You must be signed in to save a receipt.");
    if (!isValidIsoCalendarDate(input.purchaseDate)) {
      throw new Error("Please provide a valid purchase calendar date.");
    }
    const warrantyStartDate =
      input.warrantyStartDate && isValidIsoCalendarDate(input.warrantyStartDate)
        ? input.warrantyStartDate
        : input.purchaseDate;

    const uid = user.uid;
    const existing = input.id
      ? products.find((p) => p.id === input.id)
      : undefined;
    const productId = existing?.id || generateId();
    const warrantyUnit: WarrantyUnit =
      input.warrantyUnit === "years" ? "years" : "months";
    const rawDuration = Math.max(
      0,
      Math.round(Number(input.warrantyDuration) || 0),
    );
    const maxForUnit =
      warrantyUnit === "years"
        ? Math.floor(FIELD_LIMITS.MAX_WARRANTY_MONTHS / 12)
        : FIELD_LIMITS.MAX_WARRANTY_MONTHS;
    const warrantyDuration = Math.min(maxForUnit, rawDuration);
    const warrantyMonths =
      warrantyUnit === "years" ? warrantyDuration * 12 : warrantyDuration;
    const warrantyExpiryDate = addMonthsToIsoDate(
      warrantyStartDate,
      warrantyMonths,
    );

    let receiptUrl = existing?.receiptUrl || "";
    let receiptStoragePath = existing?.receiptStoragePath || "";
    let receiptFileName = existing?.receiptFileName || "";
    let receiptMimeType = existing?.receiptMimeType || "";
    let receiptSizeBytes = existing?.receiptSizeBytes || 0;
    let receiptLocalId = existing?.receiptLocalId || "";

    const previousStoragePath = existing?.receiptStoragePath || "";
    const previousLocalId = existing?.receiptLocalId || "";
    let newlyUploadedStoragePath = "";
    let newlyUploadedLocalId = "";
    let shouldDeletePreviousAsset = false;
    let shouldDeleteReceiptRow = false;

    if (input.clearExistingReceipt && !input.receiptFile) {
      shouldDeletePreviousAsset = Boolean(
        previousStoragePath || previousLocalId,
      );
      shouldDeleteReceiptRow = true;
      receiptUrl = "";
      receiptStoragePath = "";
      receiptFileName = "";
      receiptMimeType = "";
      receiptSizeBytes = 0;
      receiptLocalId = "";
    }

    if (input.receiptFile) {
      // Upload new asset FIRST so an interrupted/failed upload never destroys the existing receipt
      const uploaded = await uploadReceiptAsset(
        input.receiptFile,
        uid,
        productId,
        input.onUploadProgress,
      );
      newlyUploadedStoragePath = uploaded.receiptStoragePath;
      newlyUploadedLocalId = uploaded.receiptLocalId;
      shouldDeletePreviousAsset = Boolean(
        previousStoragePath || previousLocalId,
      );
      receiptUrl = uploaded.receiptUrl;
      receiptStoragePath = uploaded.receiptStoragePath;
      receiptFileName = uploaded.receiptFileName;
      receiptMimeType = uploaded.receiptMimeType;
      receiptSizeBytes = uploaded.receiptSizeBytes;
      receiptLocalId = uploaded.receiptLocalId;
    }

    const sanitized: ProductRecord = {
      id: productId,
      userId: uid,
      name: input.name.trim().slice(0, FIELD_LIMITS.NAME_MAX),
      category: input.category,
      brand: input.brand.trim().slice(0, FIELD_LIMITS.BRAND_MAX),
      model: (input.model || "").trim().slice(0, FIELD_LIMITS.MODEL_MAX),
      purchaseDate: input.purchaseDate,
      price: Math.max(0, Math.min(100000000, Number(input.price) || 0)),
      shopName: input.shopName.trim().slice(0, FIELD_LIMITS.SHOP_MAX),
      warrantyDuration,
      warrantyUnit,
      warrantyMonths,
      warrantyStartDate,
      warrantyExpiryDate,
      description: input.description
        .trim()
        .slice(0, FIELD_LIMITS.DESCRIPTION_MAX),
      notes: input.notes.trim().slice(0, FIELD_LIMITS.NOTES_MAX),
      receiptUrl: isSafeAssetUrl(receiptUrl) ? receiptUrl.slice(0, 2000) : "",
      receiptStoragePath: receiptStoragePath.slice(0, 500),
      receiptFileName: receiptFileName.slice(0, 255),
      receiptMimeType: receiptMimeType.slice(0, 100),
      receiptSizeBytes: Math.max(0, Math.round(receiptSizeBytes)),
      receiptLocalId: receiptLocalId.slice(0, 128),
    };

    const { error } = await supabase.from("products").upsert(
      {
        id: sanitized.id,
        user_id: uid,
        name: sanitized.name,
        product_name: sanitized.name,
        category: sanitized.category,
        brand: sanitized.brand,
        model: sanitized.model,
        purchase_date: sanitized.purchaseDate,
        price: sanitized.price,
        purchase_price: sanitized.price,
        shop_name: sanitized.shopName,
        seller: sanitized.shopName,
        warranty_duration: sanitized.warrantyDuration,
        warranty_unit: sanitized.warrantyUnit,
        warranty_months: sanitized.warrantyMonths,
        warranty_start_date: sanitized.warrantyStartDate,
        warranty_expiry_date: sanitized.warrantyExpiryDate,
        description: sanitized.description,
        notes: sanitized.notes,
        receipt_url: "", // Signed URLs are generated on demand — never persisted statically
        receipt_storage_path: sanitized.receiptStoragePath,
        receipt_file_name: sanitized.receiptFileName,
        receipt_mime_type: sanitized.receiptMimeType,
        receipt_size_bytes: sanitized.receiptSizeBytes,
        receipt_local_id: sanitized.receiptLocalId,
      },
      { onConflict: "id" },
    );
    if (error) {
      // Avoid leaving an orphaned file if DB write fails after a new upload
      if (newlyUploadedStoragePath || newlyUploadedLocalId) {
        try {
          await removeReceiptAsset(
            newlyUploadedStoragePath,
            newlyUploadedLocalId,
          );
        } catch (cleanupError) {
          throw new Error(
            `${error.message}; uploaded receipt cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`,
          );
        }
      }
      throw new Error(error.message);
    }

    // Sync 1:1 warranty row (prevents duplicate warranties per product)
    try {
      const { error: warrantyErr } = await supabase.from("warranties").upsert(
        {
          // Let Supabase generate the UUID for the warranty ID.
          user_id: uid,
          product_id: sanitized.id,
          start_date: sanitized.warrantyStartDate,
          duration: sanitized.warrantyDuration,
          unit: sanitized.warrantyUnit,
          months: sanitized.warrantyMonths,
          expiry_date: sanitized.warrantyExpiryDate,
          end_date: sanitized.warrantyExpiryDate,
          notes: "",
        },
        { onConflict: "product_id" },
      );

      if (warrantyErr) throw new Error(warrantyErr.message);

      if (shouldDeleteReceiptRow) {
        const { data: receiptRows, error: receiptLookupErr } = await supabase
          .from("receipts")
          .select("id")
          .eq("product_id", sanitized.id)
          .eq("user_id", uid)
          .eq("is_primary", true);
        if (receiptLookupErr) throw new Error(receiptLookupErr.message);
        for (const receiptRow of receiptRows || []) {
          const { error: receiptDeleteErr } = await supabase
            .from("receipts")
            .delete()
            .eq("id", receiptRow.id)
            .eq("product_id", sanitized.id)
            .eq("user_id", uid);
          if (receiptDeleteErr) throw new Error(receiptDeleteErr.message);
        }
      } else if (sanitized.receiptStoragePath && sanitized.receiptMimeType) {
        const { data: receiptRow, error: receiptLookupErr } = await supabase
          .from("receipts")
          .select("id")
          .eq("product_id", sanitized.id)
          .eq("user_id", uid)
          .eq("is_primary", true)
          .limit(1)
          .maybeSingle();
        if (receiptLookupErr) throw new Error(receiptLookupErr.message);

        const receiptPayload = {
          user_id: uid,
          product_id: sanitized.id,
          storage_path: sanitized.receiptStoragePath,
          file_path: sanitized.receiptStoragePath,
          file_name: sanitized.receiptFileName,
          mime_type: sanitized.receiptMimeType,
          size_bytes: sanitized.receiptSizeBytes,
          file_size: sanitized.receiptSizeBytes,
          is_primary: true,
        };
        const receiptWrite = receiptRow
          ? await supabase
              .from("receipts")
              .update(receiptPayload)
              .eq("id", receiptRow.id)
              .eq("product_id", sanitized.id)
              .eq("user_id", uid)
          : await supabase.from("receipts").insert({
              id: generateId(),
              ...receiptPayload,
            });
        if (receiptWrite.error) throw new Error(receiptWrite.error.message);
      }
    } catch (error) {
      let cleanupFailure = "";
      if (newlyUploadedStoragePath || newlyUploadedLocalId) {
        try {
          await removeReceiptAsset(
            newlyUploadedStoragePath,
            newlyUploadedLocalId,
          );
        } catch (cleanupError) {
          cleanupFailure =
            cleanupError instanceof Error
              ? cleanupError.message
              : String(cleanupError);
        }
      }
      if (existing) {
        const { error: restoreErr } = await supabase
          .from("products")
          .update({
            receipt_url: "",
            receipt_storage_path: existing.receiptStoragePath,
            receipt_file_name: existing.receiptFileName,
            receipt_mime_type: existing.receiptMimeType,
            receipt_size_bytes: existing.receiptSizeBytes,
            receipt_local_id: existing.receiptLocalId,
          })
          .eq("id", existing.id)
          .eq("user_id", uid);
        if (restoreErr) {
          throw new Error(
            `${error instanceof Error ? error.message : String(error)}; product rollback failed: ${restoreErr.message}${cleanupFailure ? `; ${cleanupFailure}` : ""}`,
          );
        }
      } else {
        const { error: deleteErr } = await supabase
          .from("products")
          .delete()
          .eq("id", sanitized.id)
          .eq("user_id", uid);
        if (deleteErr) {
          throw new Error(
            `${error instanceof Error ? error.message : String(error)}; product rollback failed: ${deleteErr.message}${cleanupFailure ? `; ${cleanupFailure}` : ""}`,
          );
        }
      }
      if (cleanupFailure) {
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}; ${cleanupFailure}`,
        );
      }
      throw error;
    }

    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== sanitized.id);
      next.push(sanitized);
      return next.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
    });

    if (shouldDeletePreviousAsset) {
      await removeReceiptAsset(previousStoragePath, previousLocalId);
    }

    return sanitized;
  };

  const deleteReceipt = async (product: ProductRecord) => {
    const client = supabase;
    if (!client || !user) {
      throw new Error("You must be signed in to delete a receipt.");
    }
    const uid = user.uid;
    const { data: receiptRows, error: receiptLookupErr } = await client
      .from("receipts")
      .select(
        "id, user_id, product_id, storage_path, file_path, file_name, mime_type, size_bytes, file_size, is_primary",
      )
      .eq("product_id", product.id)
      .eq("user_id", uid)
      .eq("is_primary", true);
    if (receiptLookupErr) throw new Error(receiptLookupErr.message);

    const plan = createReceiptDeletionPlan(
      product,
      uid,
      (receiptRows || []) as ReceiptRow[],
    );
    await deleteReceiptWithActions(plan, {
      removeAsset: removeReceiptAsset,
      clearProductReceipt: async (productId, userId) => {
        const { data, error } = await client
          .from("products")
          .update({
            receipt_url: "",
            receipt_storage_path: "",
            receipt_file_name: "",
            receipt_mime_type: "",
            receipt_size_bytes: 0,
            receipt_local_id: "",
          })
          .eq("id", productId)
          .eq("user_id", userId)
          .select("id")
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error("The product no longer exists.");
      },
      deleteReceiptRow: async (receiptId, productId, userId) => {
        const { error } = await client
          .from("receipts")
          .delete()
          .eq("id", receiptId)
          .eq("product_id", productId)
          .eq("user_id", userId);
        if (error) throw new Error(error.message);
      },
    });

    setProducts((prev) =>
      prev.map((item) =>
        item.id === product.id
          ? {
              ...item,
              receiptUrl: "",
              receiptStoragePath: "",
              receiptFileName: "",
              receiptMimeType: "",
              receiptSizeBytes: 0,
              receiptLocalId: "",
            }
          : item,
      ),
    );
  };

  const deleteProduct = async (product: ProductRecord) => {
    const client = supabase;
    if (!client || !user) {
      throw new Error("You must be signed in to delete a product.");
    }
    const uid = user.uid;
    const { data: receiptRows, error: receiptLookupErr } = await client
      .from("receipts")
      .select(
        "id, user_id, product_id, storage_path, file_path, file_name, mime_type, size_bytes, file_size, is_primary",
      )
      .eq("product_id", product.id)
      .eq("user_id", uid);
    if (receiptLookupErr) throw new Error(receiptLookupErr.message);

    const plan = createReceiptDeletionPlan(
      product,
      uid,
      (receiptRows || []) as ReceiptRow[],
    );
    await deleteProductWithReceiptActions(plan, {
      removeAsset: removeReceiptAsset,
      deleteReceiptRow: async (receiptId, productId, userId) => {
        const { error } = await client
          .from("receipts")
          .delete()
          .eq("id", receiptId)
          .eq("product_id", productId)
          .eq("user_id", userId);
        if (error) throw new Error(error.message);
      },
      deleteWarrantyRows: async (productId, userId) => {
        const { error } = await client
          .from("warranties")
          .delete()
          .eq("product_id", productId)
          .eq("user_id", userId);
        if (error) throw new Error(error.message);
      },
      deleteProductRow: async (productId, userId) => {
        const { data, error } = await client
          .from("products")
          .delete()
          .eq("id", productId)
          .eq("user_id", userId)
          .select("id")
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error("The product no longer exists.");
      },
    });
    setProducts((prev) => prev.filter((p) => p.id !== product.id));
  };

  // ---------------------------------------------------------------------------
  // EMI Manager CRUD
  // ---------------------------------------------------------------------------
  const saveEmi = async (input: EmiInput): Promise<EmiRecord> => {
    if (!supabase || !user)
      throw new Error("You must be signed in to save an EMI.");
    if (
      !isValidIsoCalendarDate(input.startDate) ||
      !isValidIsoCalendarDate(input.firstDueDate)
    ) {
      throw new Error(
        "Please provide valid calendar dates for start and first due date.",
      );
    }

    const uid = user.uid;
    const existing = input.id ? emis.find((e) => e.id === input.id) : undefined;
    const emiId = existing?.id || generateId();
    const totalInstalments = Math.max(
      1,
      Math.min(
        FIELD_LIMITS.MAX_INSTALMENTS,
        Math.round(Number(input.totalInstalments) || 1),
      ),
    );
    const paidInstalments = Math.max(
      0,
      Math.min(
        totalInstalments,
        Math.round(Number(input.paidInstalments) || 0),
      ),
    );
    const status: EmiRecord["status"] =
      paidInstalments >= totalInstalments ? "completed" : "active";
    const dueDay = Math.max(
      1,
      Math.min(31, Math.round(Number(input.dueDay) || 1)),
    );
    const firstDate = parseIsoDateLocal(input.firstDueDate);
    const endDate =
      totalInstalments === 1
        ? input.firstDueDate
        : getIsoForDayInMonth(
            firstDate.getFullYear(),
            firstDate.getMonth() + (totalInstalments - 1),
            dueDay,
          );

    const lastPaidCycle =
      paidInstalments === 0 ||
      (existing && paidInstalments < existing.paidInstalments)
        ? ""
        : existing?.lastPaidCycle || "";

    const sanitized: EmiRecord = {
      id: emiId,
      userId: uid,
      loanName: input.loanName.trim().slice(0, FIELD_LIMITS.NAME_MAX),
      lenderName: input.lenderName.trim().slice(0, FIELD_LIMITS.LENDER_MAX),
      totalLoanAmount: Math.max(
        0,
        Math.min(100000000, Number(input.totalLoanAmount) || 0),
      ),
      monthlyAmount: Math.max(
        0.01,
        Math.min(10000000, Number(input.monthlyAmount) || 0),
      ),
      hasInterestRate: Boolean(input.hasInterestRate),
      interestRate: input.hasInterestRate
        ? Math.max(0, Math.min(100, Number(input.interestRate) || 0))
        : 0,
      startDate: input.startDate,
      firstDueDate: input.firstDueDate,
      dueDay,
      endDate,
      totalInstalments,
      paidInstalments,
      lastPaidCycle,
      status,
      notes: input.notes.trim().slice(0, FIELD_LIMITS.DESCRIPTION_MAX),
    };

    const { error } = await supabase.from("emis").upsert(
      {
        id: sanitized.id,
        user_id: uid,
        loan_name: sanitized.loanName,
        lender_name: sanitized.lenderName,
        total_loan_amount: sanitized.totalLoanAmount,
        monthly_amount: sanitized.monthlyAmount,
        has_interest_rate: sanitized.hasInterestRate,
        interest_rate: sanitized.interestRate,
        start_date: sanitized.startDate,
        first_due_date: sanitized.firstDueDate,
        due_day: sanitized.dueDay,
        end_date: sanitized.endDate,
        total_instalments: sanitized.totalInstalments,
        total_installments: sanitized.totalInstalments,
        paid_instalments: sanitized.paidInstalments,
        last_paid_cycle: sanitized.lastPaidCycle,
        status: sanitized.status,
        notes: sanitized.notes,
      },
      { onConflict: "id" },
    );
    if (error) throw new Error(error.message);

    setEmis((prev) => {
      const next = prev.filter((e) => e.id !== sanitized.id);
      next.push(sanitized);
      return next.sort((a, b) => a.dueDay - b.dueDay);
    });

    return sanitized;
  };

  const markEmiInstalmentPaid = async (
    emi: EmiRecord,
    paidDate?: string,
    notes: string = "",
  ) => {
    if (!supabase || !user || emi.paidInstalments >= emi.totalInstalments)
      return;
    const uid = user.uid;
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const safePaidDate =
      paidDate && isValidIsoCalendarDate(paidDate)
        ? paidDate
        : getTodayIsoInTimeZone(tz);

    const instalmentNumber = emi.paidInstalments + 1;
    const nextStatus: EmiRecord["status"] =
      instalmentNumber >= emi.totalInstalments ? "completed" : "active";
    const firstDate = parseIsoDateLocal(emi.firstDueDate || emi.startDate);
    const instalmentDueIso =
      instalmentNumber === 1
        ? emi.firstDueDate || emi.startDate
        : getIsoForDayInMonth(
            firstDate.getFullYear(),
            firstDate.getMonth() + (instalmentNumber - 1),
            emi.dueDay,
          );
    const cycleKey = instalmentDueIso.slice(0, 7);
    const paymentKey = `emi:${emi.id}:${instalmentNumber}`;
    if (
      paymentHistory.some(
        (h) =>
          h.sourceType === "emi" &&
          h.sourceId === emi.id &&
          h.instalmentNumber === instalmentNumber,
      ) ||
      inFlightPaymentsRef.current.has(paymentKey)
    ) {
      return;
    }
    inFlightPaymentsRef.current.add(paymentKey);

    try {
      const { data: existingPayment, error: paymentLookupErr } = await supabase
        .from("emi_payments")
        .select("id")
        .eq("user_id", uid)
        .eq("emi_id", emi.id)
        .eq("instalment_number", instalmentNumber)
        .maybeSingle();
      if (paymentLookupErr) throw new Error(paymentLookupErr.message);

      let paymentId = existingPayment?.id || generateId();
      let insertedPayment = false;
      if (!existingPayment) {
        const { data: inserted, error: paymentInsertErr } = await supabase
          .from("emi_payments")
          .insert({
            id: paymentId,
            user_id: uid,
            emi_id: emi.id,
            instalment_number: instalmentNumber,
            cycle_key: cycleKey,
            amount: emi.monthlyAmount,
            paid_date: safePaidDate,
            notes: notes.trim().slice(0, 500),
          })
          .select("id")
          .single();
        if (paymentInsertErr?.code === "23505") {
          const retry = await supabase
            .from("emi_payments")
            .select("id")
            .eq("user_id", uid)
            .eq("emi_id", emi.id)
            .eq("instalment_number", instalmentNumber)
            .single();
          if (retry.error) throw new Error(retry.error.message);
          paymentId = retry.data.id;
        } else if (paymentInsertErr) {
          throw new Error(paymentInsertErr.message);
        } else {
          paymentId = inserted.id;
          insertedPayment = true;
        }
      }

      const historyItem: PaymentHistoryRecord = {
        id: paymentId,
        userId: uid,
        sourceType: "emi",
        sourceId: emi.id,
        title: emi.loanName.slice(0, 120),
        institution: emi.lenderName.slice(0, 120),
        amount: emi.monthlyAmount,
        cycleKey,
        instalmentNumber,
        paidDate: safePaidDate,
        notes: notes.trim().slice(0, 500),
      };

      const { error: histErr } = await supabase.from("payment_history").upsert(
        {
          id: historyItem.id,
          user_id: uid,
          source_type: historyItem.sourceType,
          source_id: historyItem.sourceId,
          title: historyItem.title,
          institution: historyItem.institution,
          amount: historyItem.amount,
          cycle_key: historyItem.cycleKey,
          instalment_number: historyItem.instalmentNumber,
          paid_date: historyItem.paidDate,
          notes: historyItem.notes,
        },
        { onConflict: "id" },
      );
      if (histErr) {
        if (insertedPayment) {
          const { error: cleanupErr } = await supabase
            .from("emi_payments")
            .delete()
            .eq("id", paymentId)
            .eq("user_id", uid);
          if (cleanupErr) {
            throw new Error(
              `${histErr.message}; EMI payment rollback failed: ${cleanupErr.message}`,
            );
          }
        }
        throw new Error(histErr.message);
      }

      const { error: emiErr } = await supabase
        .from("emis")
        .update({
          paid_instalments: instalmentNumber,
          last_paid_cycle: cycleKey,
          status: nextStatus,
        })
        .eq("id", emi.id)
        .eq("user_id", uid);
      if (emiErr) {
        if (insertedPayment) {
          const { error: historyCleanupErr } = await supabase
            .from("payment_history")
            .delete()
            .eq("id", paymentId)
            .eq("user_id", uid);
          const { error: paymentCleanupErr } = await supabase
            .from("emi_payments")
            .delete()
            .eq("id", paymentId)
            .eq("user_id", uid);
          const cleanupErrors = [
            historyCleanupErr?.message,
            paymentCleanupErr?.message,
          ].filter(Boolean);
          if (cleanupErrors.length > 0) {
            throw new Error(
              `${emiErr.message}; payment rollback failed: ${cleanupErrors.join("; ")}`,
            );
          }
        }
        throw new Error(emiErr.message);
      }

      setEmis((prev) =>
        prev.map((e) =>
          e.id === emi.id
            ? {
                ...e,
                paidInstalments: instalmentNumber,
                lastPaidCycle: cycleKey,
                status: nextStatus,
              }
            : e,
        ),
      );
      setPaymentHistory((prev) =>
        [
          historyItem,
          ...prev.filter(
            (h) =>
              !(
                h.sourceType === "emi" &&
                h.sourceId === emi.id &&
                h.instalmentNumber === instalmentNumber
              ),
          ),
        ].sort((a, b) => b.paidDate.localeCompare(a.paidDate)),
      );
    } finally {
      inFlightPaymentsRef.current.delete(paymentKey);
    }
  };

  const undoEmiInstalmentPaid = async (emi: EmiRecord) => {
    if (!supabase || !user || emi.paidInstalments <= 0) return;
    const uid = user.uid;
    const removedInstalment = emi.paidInstalments;
    const nextPaid = removedInstalment - 1;
    const paymentKey = `emi:${emi.id}:${removedInstalment}`;
    const { data: previousPayment, error: previousPaymentErr } = await supabase
      .from("emi_payments")
      .select("cycle_key")
      .eq("user_id", uid)
      .eq("emi_id", emi.id)
      .eq("instalment_number", nextPaid)
      .maybeSingle();
    if (previousPaymentErr) throw new Error(previousPaymentErr.message);
    const restoredCycle = previousPayment?.cycle_key || "";
    const { error: emiErr } = await supabase
      .from("emis")
      .update({
        paid_instalments: nextPaid,
        last_paid_cycle: restoredCycle,
        status: nextPaid >= emi.totalInstalments ? "completed" : "active",
      })
      .eq("id", emi.id)
      .eq("user_id", uid);
    if (emiErr) throw new Error(emiErr.message);

    const { error: payDelErr } = await supabase
      .from("emi_payments")
      .delete()
      .eq("emi_id", emi.id)
      .eq("instalment_number", removedInstalment)
      .eq("user_id", uid);
    if (payDelErr) throw new Error(payDelErr.message);
    const { error: histDelErr } = await supabase
      .from("payment_history")
      .delete()
      .eq("source_type", "emi")
      .eq("source_id", emi.id)
      .eq("instalment_number", removedInstalment)
      .eq("user_id", uid);
    if (histDelErr) throw new Error(histDelErr.message);

    setEmis((prev) =>
      prev.map((e) =>
        e.id === emi.id
          ? {
              ...e,
              paidInstalments: nextPaid,
              lastPaidCycle: restoredCycle,
              status: nextPaid >= emi.totalInstalments ? "completed" : "active",
            }
          : e,
      ),
    );
    setPaymentHistory((prev) =>
      prev.filter(
        (h) =>
          !(
            h.sourceType === "emi" &&
            h.sourceId === emi.id &&
            h.instalmentNumber === removedInstalment
          ),
      ),
    );
  };

  const deleteEmi = async (emiId: string) => {
    if (!supabase || !user) return;
    const { error } = await supabase
      .from("emis")
      .delete()
      .eq("id", emiId)
      .eq("user_id", user.uid);
    if (error) throw new Error(error.message);
    setEmis((prev) => prev.filter((e) => e.id !== emiId));
  };

  // ---------------------------------------------------------------------------
  // Credit Card Manager CRUD
  // ---------------------------------------------------------------------------
  const saveCreditCard = async (
    input: CreditCardInput,
  ): Promise<CreditCardRecord> => {
    if (!supabase || !user)
      throw new Error("You must be signed in to save a credit card.");
    const rawDigits = input.lastFour.replace(/\D/g, "");
    if (
      rawDigits.length !== 4 ||
      !FIELD_LIMITS.LAST_FOUR_PATTERN.test(rawDigits)
    ) {
      throw new Error(
        "Please enter exactly the last 4 digits of your card (never a full card number).",
      );
    }
    const cleanLastFour = rawDigits;

    const uid = user.uid;
    const existing = input.id
      ? creditCards.find((c) => c.id === input.id)
      : undefined;
    const cardId = existing?.id || generateId();
    const statementDay = Math.max(
      1,
      Math.min(
        31,
        Math.round(Number(input.statementDay ?? input.billingCycleDay) || 1),
      ),
    );

    const sanitized: CreditCardRecord = {
      id: cardId,
      userId: uid,
      bankName: input.bankName.trim().slice(0, FIELD_LIMITS.BANK_MAX),
      cardNetwork: normalizeCardNetwork(input.cardNetwork),
      nickname: input.nickname.trim().slice(0, FIELD_LIMITS.CARD_NICKNAME_MAX),
      lastFour: cleanLastFour,
      statementDay,
      billingCycleDay: statementDay,
      dueDay: Math.max(1, Math.min(31, Math.round(Number(input.dueDay) || 1))),
      outstandingAmount: Math.max(
        0,
        Math.min(100000000, Number(input.outstandingAmount) || 0),
      ),
      minimumDueAmount: Math.max(
        0,
        Math.min(100000000, Number(input.minimumDueAmount) || 0),
      ),
      lastPaidCycle: existing?.lastPaidCycle || "",
      notes: input.notes.trim().slice(0, FIELD_LIMITS.CARD_NOTES_MAX),
    };

    const { error } = await supabase.from("credit_cards").upsert(
      {
        id: sanitized.id,
        user_id: uid,
        bank_name: sanitized.bankName,
        card_network: sanitized.cardNetwork,
        nickname: sanitized.nickname,
        last_four: sanitized.lastFour,
        statement_day: sanitized.statementDay,
        billing_cycle_day: sanitized.billingCycleDay,
        due_day: sanitized.dueDay,
        outstanding_amount: sanitized.outstandingAmount,
        minimum_due_amount: sanitized.minimumDueAmount,
        last_paid_cycle: sanitized.lastPaidCycle,
        notes: sanitized.notes,
      },
      { onConflict: "id" },
    );
    if (error) throw new Error(error.message);

    setCreditCards((prev) => {
      const next = prev.filter((c) => c.id !== sanitized.id);
      next.push(sanitized);
      return next.sort((a, b) => a.dueDay - b.dueDay);
    });

    return sanitized;
  };

  const markCardPaymentPaid = async (
    card: CreditCardRecord,
    amountPaid?: number,
    paidDate?: string,
    notes: string = "",
    cycleKeyOverride?: string,
  ) => {
    if (!supabase || !user) return;
    const uid = user.uid;
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const tzDate = getDateInTimeZone(tz);
    const safePaidDate =
      paidDate && isValidIsoCalendarDate(paidDate)
        ? paidDate
        : getTodayIsoInTimeZone(tz);
    const cycleKey =
      cycleKeyOverride && FIELD_LIMITS.CYCLE_PATTERN.test(cycleKeyOverride)
        ? cycleKeyOverride
        : getCurrentCycleKey(tzDate);
    const paymentKey = `card:${card.id}:${cycleKey}`;
    const alreadyRecorded = paymentHistory.some(
      (h) =>
        h.sourceType === "credit_card" &&
        h.sourceId === card.id &&
        h.cycleKey === cycleKey,
    );
    if (
      alreadyRecorded ||
      card.lastPaidCycle === cycleKey ||
      inFlightPaymentsRef.current.has(paymentKey)
    ) {
      return;
    }
    inFlightPaymentsRef.current.add(paymentKey);

    try {
      const resolvedAmount =
        typeof amountPaid === "number" && amountPaid > 0
          ? amountPaid
          : card.outstandingAmount > 0
            ? card.outstandingAmount
            : card.minimumDueAmount > 0
              ? card.minimumDueAmount
              : 0;

      const nextOutstanding = Math.max(
        0,
        Math.round((card.outstandingAmount - resolvedAmount) * 100) / 100,
      );

      let historyItem: PaymentHistoryRecord | null = null;
      let paymentId = "";
      let insertedPayment = false;
      if (resolvedAmount > 0) {
        const { data: existingPayment, error: paymentLookupErr } =
          await supabase
            .from("card_payments")
            .select("id")
            .eq("user_id", uid)
            .eq("card_id", card.id)
            .eq("cycle_key", cycleKey)
            .maybeSingle();
        if (paymentLookupErr) throw new Error(paymentLookupErr.message);

        paymentId = existingPayment?.id || generateId();
        if (!existingPayment) {
          const { data: inserted, error: paymentInsertErr } = await supabase
            .from("card_payments")
            .insert({
              id: paymentId,
              user_id: uid,
              card_id: card.id,
              cycle_key: cycleKey,
              amount: resolvedAmount,
              paid_date: safePaidDate,
              notes: notes.trim().slice(0, 500),
            })
            .select("id")
            .single();
          if (paymentInsertErr?.code === "23505") {
            const retry = await supabase
              .from("card_payments")
              .select("id")
              .eq("user_id", uid)
              .eq("card_id", card.id)
              .eq("cycle_key", cycleKey)
              .single();
            if (retry.error) throw new Error(retry.error.message);
            paymentId = retry.data.id;
          } else if (paymentInsertErr) {
            throw new Error(paymentInsertErr.message);
          } else {
            paymentId = inserted.id;
            insertedPayment = true;
          }
        }

        historyItem = {
          id: paymentId,
          userId: uid,
          sourceType: "credit_card",
          sourceId: card.id,
          title: `${card.nickname} •••• ${card.lastFour}`.slice(0, 120),
          institution: card.bankName.slice(0, 120),
          amount: resolvedAmount,
          cycleKey,
          instalmentNumber: 0,
          paidDate: safePaidDate,
          notes: notes.trim().slice(0, 500),
        };

        const { error: histErr } = await supabase
          .from("payment_history")
          .upsert(
            {
              id: historyItem.id,
              user_id: uid,
              source_type: historyItem.sourceType,
              source_id: historyItem.sourceId,
              title: historyItem.title,
              institution: historyItem.institution,
              amount: historyItem.amount,
              cycle_key: historyItem.cycleKey,
              instalment_number: 0,
              paid_date: historyItem.paidDate,
              notes: historyItem.notes,
            },
            { onConflict: "id" },
          );
        if (histErr) {
          if (insertedPayment) {
            const { error: cleanupErr } = await supabase
              .from("card_payments")
              .delete()
              .eq("id", paymentId)
              .eq("user_id", uid);
            if (cleanupErr) {
              throw new Error(
                `${histErr.message}; card payment rollback failed: ${cleanupErr.message}`,
              );
            }
          }
          throw new Error(histErr.message);
        }
      }

      const { error } = await supabase
        .from("credit_cards")
        .update({
          last_paid_cycle: cycleKey,
          outstanding_amount: nextOutstanding,
        })
        .eq("id", card.id)
        .eq("user_id", uid);
      if (error) {
        if (insertedPayment) {
          const { error: historyCleanupErr } = await supabase
            .from("payment_history")
            .delete()
            .eq("id", paymentId)
            .eq("user_id", uid);
          const { error: paymentCleanupErr } = await supabase
            .from("card_payments")
            .delete()
            .eq("id", paymentId)
            .eq("user_id", uid);
          const cleanupErrors = [
            historyCleanupErr?.message,
            paymentCleanupErr?.message,
          ].filter(Boolean);
          if (cleanupErrors.length > 0) {
            throw new Error(
              `${error.message}; payment rollback failed: ${cleanupErrors.join("; ")}`,
            );
          }
        }
        throw new Error(error.message);
      }

      if (historyItem) {
        setPaymentHistory((prev) =>
          [
            historyItem,
            ...prev.filter(
              (h) =>
                !(
                  h.sourceType === "credit_card" &&
                  h.sourceId === card.id &&
                  h.cycleKey === cycleKey
                ),
            ),
          ].sort((a, b) => b.paidDate.localeCompare(a.paidDate)),
        );
      }

      setCreditCards((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? {
                ...c,
                lastPaidCycle: cycleKey,
                outstandingAmount: nextOutstanding,
              }
            : c,
        ),
      );
    } finally {
      inFlightPaymentsRef.current.delete(paymentKey);
    }
  };

  const reopenCardCycle = async (
    card: CreditCardRecord,
    cycleKeyOverride?: string,
  ) => {
    const client = supabase;
    if (!client || !user) return;
    const uid = user.uid;
    const tzDate = getDateInTimeZone(profile?.timezone || DEFAULT_TIMEZONE);
    const cycleKey =
      cycleKeyOverride && FIELD_LIMITS.CYCLE_PATTERN.test(cycleKeyOverride)
        ? cycleKeyOverride
        : getCurrentCycleKey(tzDate);
    const existingHistory = paymentHistory.find(
      (h) =>
        h.sourceType === "credit_card" &&
        h.sourceId === card.id &&
        h.cycleKey === cycleKey,
    );
    if (card.lastPaidCycle !== cycleKey && !existingHistory) return;
    const restoredOutstanding = existingHistory
      ? Math.round((card.outstandingAmount + existingHistory.amount) * 100) /
        100
      : card.outstandingAmount;
    const restoredPaidCycle =
      card.lastPaidCycle === cycleKey ? "" : card.lastPaidCycle;

    const { error: cardErr } = await client
      .from("credit_cards")
      .update({
        last_paid_cycle: restoredPaidCycle,
        outstanding_amount: restoredOutstanding,
      })
      .eq("id", card.id)
      .eq("user_id", uid);
    if (cardErr) throw new Error(cardErr.message);
    const restoreCard = async () => {
      const { error } = await client
        .from("credit_cards")
        .update({
          last_paid_cycle: card.lastPaidCycle,
          outstanding_amount: card.outstandingAmount,
        })
        .eq("id", card.id)
        .eq("user_id", uid);
      return error;
    };
    if (existingHistory) {
      const { error: cpDelErr } = await client
        .from("card_payments")
        .delete()
        .eq("card_id", card.id)
        .eq("cycle_key", cycleKey)
        .eq("user_id", uid);
      if (cpDelErr) {
        const rollbackErr = await restoreCard();
        throw new Error(
          rollbackErr
            ? `${cpDelErr.message}; card rollback failed: ${rollbackErr.message}`
            : cpDelErr.message,
        );
      }
      const { error: histDelErr } = await client
        .from("payment_history")
        .delete()
        .eq("source_type", "credit_card")
        .eq("source_id", card.id)
        .eq("cycle_key", cycleKey)
        .eq("user_id", uid);
      if (histDelErr) {
        const rollbackErr = await restoreCard();
        throw new Error(
          rollbackErr
            ? `${histDelErr.message}; card rollback failed: ${rollbackErr.message}`
            : histDelErr.message,
        );
      }
    } else {
      const { error: cpDelErr } = await client
        .from("card_payments")
        .delete()
        .eq("card_id", card.id)
        .eq("cycle_key", cycleKey)
        .eq("user_id", uid);
      if (cpDelErr) {
        const rollbackErr = await restoreCard();
        throw new Error(
          rollbackErr
            ? `${cpDelErr.message}; card rollback failed: ${rollbackErr.message}`
            : cpDelErr.message,
        );
      }
    }

    setCreditCards((prev) =>
      prev.map((c) =>
        c.id === card.id
          ? {
              ...c,
              lastPaidCycle: restoredPaidCycle,
              outstandingAmount: restoredOutstanding,
            }
          : c,
      ),
    );
    setPaymentHistory((prev) =>
      prev.filter(
        (h) =>
          !(
            h.sourceType === "credit_card" &&
            h.sourceId === card.id &&
            h.cycleKey === cycleKey
          ),
      ),
    );
  };

  const updateCardOutstanding = async (
    card: CreditCardRecord,
    amount: number,
  ) => {
    if (!supabase || !user) return;
    const cleanAmount = Math.max(0, Math.min(100000000, Number(amount) || 0));
    const { error } = await supabase
      .from("credit_cards")
      .update({ outstanding_amount: cleanAmount })
      .eq("id", card.id)
      .eq("user_id", user.uid);
    if (error) throw new Error(error.message);
    setCreditCards((prev) =>
      prev.map((c) =>
        c.id === card.id ? { ...c, outstandingAmount: cleanAmount } : c,
      ),
    );
  };

  const deleteCreditCard = async (cardId: string) => {
    if (!supabase || !user) return;
    const { error } = await supabase
      .from("credit_cards")
      .delete()
      .eq("id", cardId)
      .eq("user_id", user.uid);
    if (error) throw new Error(error.message);
    setCreditCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  // ---------------------------------------------------------------------------
  // Notifications & Preferences
  // ---------------------------------------------------------------------------
  const setNotificationRead = async (notificationId: string, read: boolean) => {
    if (!supabase || !user) return;
    const safeId = notificationId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
    const deleted = Boolean(notificationStates[safeId]?.deleted);
    const { error } = await supabase.from("notification_states").upsert(
      {
        id: safeId,
        user_id: user.uid,
        read,
        deleted,
        read_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) throw new Error(error.message);

    if (serverNotifications.some((s) => s.id === safeId)) {
      const { error: serverErr } = await supabase
        .from("notifications")
        .update({ read })
        .eq("id", safeId)
        .eq("user_id", user.uid);
      if (serverErr) throw new Error(serverErr.message);
      setServerNotifications((prev) =>
        prev.map((s) => (s.id === safeId ? { ...s, read } : s)),
      );
    }

    setNotificationStates((prev) => ({
      ...prev,
      [safeId]: { id: safeId, userId: user.uid, read, deleted },
    }));
  };

  const deleteNotification = async (notification: SmartNotification) => {
    if (!supabase || !user) return;
    const safeId = notification.id
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 128);
    const { error } = await supabase.from("notification_states").upsert(
      {
        id: safeId,
        user_id: user.uid,
        read: true,
        deleted: true,
        read_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) throw new Error(error.message);
    if (notification.fromServerLog) {
      const { error: srvErr } = await supabase
        .from("notifications")
        .update({ read: true, deleted: true })
        .eq("id", safeId)
        .eq("user_id", user.uid);
      if (srvErr) throw new Error(srvErr.message);
      setServerNotifications((prev) =>
        prev.map((s) =>
          s.id === safeId ? { ...s, read: true, deleted: true } : s,
        ),
      );
    }
    setNotificationStates((prev) => ({
      ...prev,
      [safeId]: { id: safeId, userId: user.uid, read: true, deleted: true },
    }));
  };

  const markAllNotificationsRead = async () => {
    if (!supabase || !user) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const rows = unread.map((n) => {
      const safeId = n.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
      return {
        id: safeId,
        user_id: user.uid,
        read: true,
        deleted: Boolean(notificationStates[safeId]?.deleted),
        read_at: new Date().toISOString(),
      };
    });
    const { error } = await supabase
      .from("notification_states")
      .upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);

    const serverUnreadIds = unread
      .filter((n) => n.fromServerLog)
      .map((n) => n.id);
    if (serverUnreadIds.length > 0) {
      const { error: serverErr } = await supabase
        .from("notifications")
        .update({ read: true })
        .eq("user_id", user.uid)
        .in("id", serverUnreadIds);
      if (serverErr) throw new Error(serverErr.message);
      const idSet = new Set(serverUnreadIds);
      setServerNotifications((prev) =>
        prev.map((s) => (idSet.has(s.id) ? { ...s, read: true } : s)),
      );
    }

    setNotificationStates((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        next[r.id] = {
          id: r.id,
          userId: user.uid,
          read: true,
          deleted: r.deleted,
        };
      }
      return next;
    });
  };

  const updateUserPreferences = async (updates: {
    currency?: CurrencyCode;
    dateFormat?: DateFormatOption;
    warrantyRemindersEnabled?: boolean;
    emiRemindersEnabled?: boolean;
    cardRemindersEnabled?: boolean;
    emailRemindersEnabled?: boolean;
    pushRemindersEnabled?: boolean;
    reminderIntervals?: number[];
    timezone?: string;
  }) => {
    if (!supabase || !user) return;
    const current = profile;
    const nextCurrency =
      updates.currency ?? current?.currency ?? DEFAULT_CURRENCY;
    const nextDateFormat =
      updates.dateFormat ?? current?.dateFormat ?? DEFAULT_DATE_FORMAT;
    const nextWarranty =
      updates.warrantyRemindersEnabled ??
      current?.warrantyRemindersEnabled ??
      true;
    const nextEmi =
      updates.emiRemindersEnabled ?? current?.emiRemindersEnabled ?? true;
    const nextCard =
      updates.cardRemindersEnabled ?? current?.cardRemindersEnabled ?? true;
    const nextEmail =
      updates.emailRemindersEnabled ?? current?.emailRemindersEnabled ?? false;
    const nextPush =
      updates.pushRemindersEnabled ?? current?.pushRemindersEnabled ?? false;
    const nextIntervals = (
      updates.reminderIntervals ??
      current?.reminderIntervals ??
      DEFAULT_REMINDER_INTERVALS
    )
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 30)
      .slice(0, 6);
    const nextTimezone = (
      updates.timezone ??
      current?.timezone ??
      DEFAULT_TIMEZONE
    ).slice(0, FIELD_LIMITS.TIMEZONE_MAX);

    // 1. Update display/regional fields on public.profiles ONLY when requested
    const wantsProfileUpdate =
      updates.currency !== undefined || updates.dateFormat !== undefined;

    if (wantsProfileUpdate) {
      const profilePatch: Record<string, unknown> = {
        currency: nextCurrency,
      };
      if (updates.dateFormat !== undefined) {
        profilePatch.date_format = nextDateFormat;
      }

      const { error: profileErr } = await supabase
        .from("profiles")
        .update(profilePatch)
        .eq("id", user.uid);
      if (profileErr) throw new Error(profileErr.message);
    }

    // 2. Persist only the changed reminder preference fields in public.notification_preferences
    const prefsPatch: Record<string, unknown> = {};
    if (updates.warrantyRemindersEnabled !== undefined) {
      prefsPatch.warranty_reminders_enabled = nextWarranty;
    }
    if (updates.emiRemindersEnabled !== undefined) {
      prefsPatch.emi_reminders_enabled = nextEmi;
    }
    if (updates.cardRemindersEnabled !== undefined) {
      prefsPatch.card_reminders_enabled = nextCard;
    }
    if (updates.emailRemindersEnabled !== undefined) {
      prefsPatch.email_reminders_enabled = nextEmail;
    }
    if (updates.pushRemindersEnabled !== undefined) {
      prefsPatch.push_reminders_enabled = nextPush;
    }
    if (updates.reminderIntervals !== undefined) {
      prefsPatch.reminder_intervals = nextIntervals;
    }
    if (updates.timezone !== undefined) {
      prefsPatch.timezone = nextTimezone;
    }

    if (Object.keys(prefsPatch).length > 0) {
      const { error: prefsErr } = await supabase
        .from("notification_preferences")
        .upsert(
          { user_id: user.uid, ...prefsPatch },
          { onConflict: "user_id" },
        );

      if (prefsErr) {
        throw new Error(prefsErr.message);
      }
    }

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            currency: nextCurrency,
            dateFormat: nextDateFormat,
            warrantyRemindersEnabled: nextWarranty,
            emiRemindersEnabled: nextEmi,
            cardRemindersEnabled: nextCard,
            emailRemindersEnabled: nextEmail,
            pushRemindersEnabled: nextPush,
            reminderIntervals: nextIntervals,
            timezone: nextTimezone,
          }
        : prev,
    );
  };

  const value: BillBoxContextValue = useMemo(
    () => ({
      supabaseConfigured: isSupabaseConfigured,
      authReady,
      isPasswordRecovery,
      user,
      loadingData,
      authError,
      profile,
      products,
      emis,
      creditCards,
      paymentHistory,
      notifications,
      unreadCount,
      currency,
      dateFormat,
      signInWithEmail,
      signUpWithEmail,
      resendVerificationEmail,
      sendPasswordResetEmail,
      updatePassword,
      clearPasswordRecovery,
      signInWithGoogle,
      signOutUser,
      updateAccountProfile,
      deleteAccount,
      refreshReceiptUrl,
      saveProduct,
      deleteReceipt,
      deleteProduct,
      saveEmi,
      markEmiInstalmentPaid,
      undoEmiInstalmentPaid,
      deleteEmi,
      saveCreditCard,
      markCardPaymentPaid,
      reopenCardCycle,
      updateCardOutstanding,
      deleteCreditCard,
      setNotificationRead,
      deleteNotification,
      markAllNotificationsRead,
      updateUserPreferences,
    }),
    [
      authReady,
      isPasswordRecovery,
      user,
      loadingData,
      authError,
      profile,
      products,
      emis,
      creditCards,
      paymentHistory,
      notifications,
      unreadCount,
      currency,
      dateFormat,
      refreshReceiptUrl,
    ],
  );

  return (
    <BillBoxContext.Provider value={value}>{children}</BillBoxContext.Provider>
  );
}

export function useBillBox() {
  const ctx = useContext(BillBoxContext);
  if (!ctx) {
    throw new Error("useBillBox must be used inside BillBoxProvider");
  }
  return ctx;
}
