import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { CreditCardRecord } from '../types/billbox';
import {
  formatCurrency,
  formatDayOrdinal,
  formatReadableDate,
  getCardComputedState,
  getTodayIso,
} from '../utils/dates';

interface CreditCardDetailDrawerProps {
  card: CreditCardRecord | null;
  onClose: () => void;
  onEdit: (card: CreditCardRecord) => void;
}

export function CreditCardDetailDrawer({
  card,
  onClose,
  onEdit,
}: CreditCardDetailDrawerProps) {
  const {
    currency,
    paymentHistory,
    markCardPaymentPaid,
    reopenCardCycle,
    updateCardOutstanding,
    deleteCreditCard,
  } = useBillBox();

  const [balanceInput, setBalanceInput] = useState('');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [paidDate, setPaidDate] = useState(getTodayIso());
  const [payNotes, setPayNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!card) return;
    setBalanceInput(String(card.outstandingAmount || 0));
    const defaultPay =
      card.outstandingAmount > 0
        ? card.outstandingAmount
        : card.minimumDueAmount > 0
        ? card.minimumDueAmount
        : 0;
    setPayAmountInput(defaultPay > 0 ? String(defaultPay) : '');
    setPaidDate(getTodayIso());
    setPayNotes('');
    setErrorMsg(null);
    setConfirmDelete(false);
  }, [card]);

  const cardHistory = useMemo(() => {
    if (!card) return [];
    return paymentHistory
      .filter((h) => h.sourceType === 'credit_card' && h.sourceId === card.id)
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
  }, [card, paymentHistory]);

  if (!card) return null;

  const state = getCardComputedState(card);

  const handleUpdateBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const val = Number(balanceInput);
    if (Number.isNaN(val) || val < 0) {
      setErrorMsg('Outstanding balance cannot be negative.');
      return;
    }
    setBusy(true);
    try {
      await updateCardOutstanding(card, val);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update balance.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const amt = payAmountInput.trim() === '' ? undefined : Number(payAmountInput);
    if (amt !== undefined && (Number.isNaN(amt) || amt < 0)) {
      setErrorMsg('Payment amount cannot be negative.');
      return;
    }
    setBusy(true);
    try {
      await markCardPaymentPaid(card, amt, paidDate, payNotes, state.currentCycleKey);
      setPayNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record card payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await reopenCardCycle(card, state.currentCycleKey);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reopen card cycle.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteCreditCard(card.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete credit card.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${card.nickname} details`}
    >
      <div
        className="w-full max-w-lg bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {card.nickname} · <span className="font-mono">•••• {card.lastFour}</span>
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {card.bankName} · {card.cardNetwork || 'Card'} · Statement{' '}
              {formatDayOrdinal(card.statementDay || card.billingCycleDay)} · Due{' '}
              {formatDayOrdinal(card.dueDay)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(card)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Status Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[11px] text-slate-500">Outstanding</p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatCurrency(card.outstandingAmount, currency)}
              </p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[11px] text-slate-500">Minimum Due</p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {card.minimumDueAmount > 0
                  ? formatCurrency(card.minimumDueAmount, currency)
                  : '—'}
              </p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 col-span-2 sm:col-span-1">
              <p className="text-[11px] text-slate-500">Current Cycle</p>
              <p
                className={`text-xs font-semibold mt-1 inline-flex items-center gap-1 ${
                  state.isPaidThisCycle
                    ? 'text-emerald-700'
                    : state.isOverdue
                    ? 'text-red-700'
                    : state.isDueSoon
                    ? 'text-amber-700'
                    : 'text-slate-700'
                }`}
              >
                {state.isPaidThisCycle ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : state.isOverdue ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {state.statusLabel}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                Due {formatReadableDate(state.nextDueDateIso)}
              </p>
            </div>
          </div>

          {/* Update Outstanding Balance */}
          <form
            onSubmit={handleUpdateBalance}
            className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">
                Update Outstanding Balance
              </h3>
              <span className="text-[11px] text-slate-400">Manual statement sync</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="0.01"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                aria-label="Outstanding balance amount"
                className="flex-1 px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-50"
              >
                Update Balance
              </button>
            </div>
          </form>

          {/* Record Payment / Reopen Cycle */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">
                {state.isPaidThisCycle
                  ? `Cycle ${state.currentCycleKey} Marked Paid`
                  : `Record Payment (${state.currentCycleKey})`}
              </h3>
              {state.isPaidThisCycle && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReopen}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reopen Cycle
                </button>
              )}
            </div>

            {!state.isPaidThisCycle && (
              <form onSubmit={handleRecordPayment} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="card-pay-amt"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Amount Paid
                    </label>
                    <input
                      id="card-pay-amt"
                      type="number"
                      min="0"
                      step="0.01"
                      value={payAmountInput}
                      onChange={(e) => setPayAmountInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="card-pay-date"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Payment Date
                    </label>
                    <input
                      id="card-pay-date"
                      type="date"
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Payment reference or note (optional)"
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors disabled:opacity-50 shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Paid
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Payment History */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-900">
              Card Payment History ({cardHistory.length})
            </h3>
            {cardHistory.length === 0 ? (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                No payments recorded for this card yet.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {cardHistory.map((h) => (
                  <div
                    key={h.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        Cycle {h.cycleKey} · Paid {formatReadableDate(h.paidDate)}
                      </p>
                      {h.notes && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{h.notes}</p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                      {formatCurrency(h.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Delete */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          {confirmDelete ? (
            <div className="flex items-center justify-between w-full gap-2">
              <span className="text-xs font-medium text-red-700">
                Delete {card.nickname}?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Card
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
