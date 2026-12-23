import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { CreditCardInput, useBillBox } from '../context/BillBoxContext';
import {
  CARD_NETWORK_OPTIONS,
  type CardNetwork,
  type CreditCardRecord,
  FIELD_LIMITS,
} from '../types/billbox';

interface CreditCardFormModalProps {
  open: boolean;
  editingCard: CreditCardRecord | null;
  onClose: () => void;
}

export function CreditCardFormModal({
  open,
  editingCard,
  onClose,
}: CreditCardFormModalProps) {
  const { saveCreditCard } = useBillBox();

  const [bankName, setBankName] = useState('');
  const [cardNetwork, setCardNetwork] = useState<CardNetwork>('Visa');
  const [nickname, setNickname] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [billingCycleDay, setBillingCycleDay] = useState('5');
  const [dueDay, setDueDay] = useState('20');
  const [outstandingAmount, setOutstandingAmount] = useState('');
  const [minimumDueAmount, setMinimumDueAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingCard) {
      setBankName(editingCard.bankName);
      setCardNetwork(editingCard.cardNetwork || 'Visa');
      setNickname(editingCard.nickname);
      setLastFour(editingCard.lastFour);
      setBillingCycleDay(String(editingCard.statementDay || editingCard.billingCycleDay));
      setDueDay(String(editingCard.dueDay));
      setOutstandingAmount(
        editingCard.outstandingAmount > 0 ? String(editingCard.outstandingAmount) : ''
      );
      setMinimumDueAmount(
        editingCard.minimumDueAmount > 0 ? String(editingCard.minimumDueAmount) : ''
      );
      setNotes(editingCard.notes);
    } else {
      setBankName('');
      setCardNetwork('Visa');
      setNickname('');
      setLastFour('');
      setBillingCycleDay('5');
      setDueDay('20');
      setOutstandingAmount('');
      setMinimumDueAmount('');
      setNotes('');
    }
  }, [open, editingCard]);

  if (!open) return null;

  const handleLastFourChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 4);
    setLastFour(digits);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!bankName.trim()) {
      setErrorMsg('Bank name is required.');
      return;
    }
    if (!nickname.trim()) {
      setErrorMsg('Card nickname is required.');
      return;
    }
    if (!FIELD_LIMITS.LAST_FOUR_PATTERN.test(lastFour)) {
      setErrorMsg('Please enter exactly 4 digits for the card ending digits.');
      return;
    }
    const cycle = Math.round(Number(billingCycleDay));
    const due = Math.round(Number(dueDay));
    if (Number.isNaN(cycle) || cycle < 1 || cycle > 31) {
      setErrorMsg('Billing cycle date must be between day 1 and 31.');
      return;
    }
    if (Number.isNaN(due) || due < 1 || due > 31) {
      setErrorMsg('Payment due date must be between day 1 and 31.');
      return;
    }
    const amount = Number(outstandingAmount || 0);
    if (Number.isNaN(amount) || amount < 0) {
      setErrorMsg('Outstanding amount must be 0 or higher.');
      return;
    }
    const minDue = Number(minimumDueAmount || 0);
    if (Number.isNaN(minDue) || minDue < 0) {
      setErrorMsg('Minimum amount due must be 0 or higher.');
      return;
    }
    if (amount > 0 && minDue > amount) {
      setErrorMsg('Minimum amount due cannot exceed the outstanding balance.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreditCardInput = {
        id: editingCard?.id,
        bankName,
        cardNetwork,
        nickname,
        lastFour,
        statementDay: cycle,
        billingCycleDay: cycle,
        dueDay: due,
        outstandingAmount: amount,
        minimumDueAmount: minDue,
        notes,
      };
      await saveCreditCard(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save card.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingCard ? 'Edit Credit Card' : 'Add Credit Card'}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl my-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingCard ? 'Edit Credit Card' : 'Add Credit Card'}
            </h2>
            <p className="text-xs text-slate-500">
              Track statement cycles, balances, and monthly due dates safely.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Privacy guarantee: Only the <strong className="font-semibold text-slate-800">last 4 digits</strong> are stored. Never enter full card numbers, CVVs, PINs, or banking passwords.
            </p>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="card-bank" className="block text-xs font-semibold text-slate-700 mb-1">
                Bank Name *
              </label>
              <input
                id="card-bank"
                type="text"
                required
                maxLength={FIELD_LIMITS.BANK_MAX}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. Chase, Amex, HDFC"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="card-nick" className="block text-xs font-semibold text-slate-700 mb-1">
                Card Nickname *
              </label>
              <input
                id="card-nick"
                type="text"
                required
                maxLength={FIELD_LIMITS.CARD_NICKNAME_MAX}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Household Groceries"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="card-last4" className="block text-xs font-semibold text-slate-700 mb-1">
                Last 4 Digits Only *
              </label>
              <input
                id="card-last4"
                type="text"
                inputMode="numeric"
                required
                maxLength={4}
                pattern="[0-9]{4}"
                value={lastFour}
                onChange={(e) => handleLastFourChange(e.target.value)}
                placeholder="4829"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="card-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                Outstanding Amount
              </label>
              <input
                id="card-amount"
                type="number"
                min="0"
                step="0.01"
                value={outstandingAmount}
                onChange={(e) => setOutstandingAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="card-min-due" className="block text-xs font-semibold text-slate-700 mb-1">
                Minimum Amount Due (Optional)
              </label>
              <input
                id="card-min-due"
                type="number"
                min="0"
                step="0.01"
                value={minimumDueAmount}
                onChange={(e) => setMinimumDueAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="card-network" className="block text-xs font-semibold text-slate-700 mb-1">
                Card Network
              </label>
              <select
                id="card-network"
                value={cardNetwork}
                onChange={(e) => setCardNetwork(e.target.value as CardNetwork)}
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              >
                {CARD_NETWORK_OPTIONS.map((net) => (
                  <option key={net} value={net}>
                    {net}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="card-cycle" className="block text-xs font-semibold text-slate-700 mb-1">
                  Statement Day *
                </label>
                <input
                  id="card-cycle"
                  type="number"
                  required
                  min="1"
                  max="31"
                  value={billingCycleDay}
                  onChange={(e) => setBillingCycleDay(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                />
              </div>

              <div>
                <label htmlFor="card-due" className="block text-xs font-semibold text-slate-700 mb-1">
                  Due Day *
                </label>
                <input
                  id="card-due"
                  type="number"
                  required
                  min="1"
                  max="31"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="card-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <input
              id="card-notes"
              type="text"
              maxLength={FIELD_LIMITS.CARD_NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Autopay status, statement reminders, or shared bills"
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Saving...' : editingCard ? 'Update Card' : 'Save Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
