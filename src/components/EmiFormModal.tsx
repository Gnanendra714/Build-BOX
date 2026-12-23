import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { EmiInput, useBillBox } from '../context/BillBoxContext';
import { EmiRecord, FIELD_LIMITS } from '../types/billbox';
import {
  formatReadableDate,
  getIsoForDayInMonth,
  getTodayIso,
  isValidIsoCalendarDate,
  parseIsoDateLocal,
} from '../utils/dates';

interface EmiFormModalProps {
  open: boolean;
  editingEmi: EmiRecord | null;
  onClose: () => void;
}

export function EmiFormModal({ open, editingEmi, onClose }: EmiFormModalProps) {
  const { saveEmi } = useBillBox();

  const [loanName, setLoanName] = useState('');
  const [lenderName, setLenderName] = useState('');
  const [totalLoanAmount, setTotalLoanAmount] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [interestRateInput, setInterestRateInput] = useState('');
  const [startDate, setStartDate] = useState(getTodayIso());
  const [firstDueDate, setFirstDueDate] = useState(getTodayIso());
  const [dueDay, setDueDay] = useState('5');
  const [totalInstalments, setTotalInstalments] = useState('12');
  const [paidInstalments, setPaidInstalments] = useState('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingEmi) {
      setLoanName(editingEmi.loanName);
      setLenderName(editingEmi.lenderName);
      setTotalLoanAmount(
        editingEmi.totalLoanAmount > 0 ? String(editingEmi.totalLoanAmount) : ''
      );
      setMonthlyAmount(String(editingEmi.monthlyAmount));
      setInterestRateInput(
        editingEmi.hasInterestRate ? String(editingEmi.interestRate) : ''
      );
      setStartDate(editingEmi.startDate);
      setFirstDueDate(editingEmi.firstDueDate || editingEmi.startDate);
      setDueDay(String(editingEmi.dueDay));
      setTotalInstalments(String(editingEmi.totalInstalments));
      setPaidInstalments(String(editingEmi.paidInstalments));
      setNotes(editingEmi.notes);
    } else {
      const today = getTodayIso();
      setLoanName('');
      setLenderName('');
      setTotalLoanAmount('');
      setMonthlyAmount('');
      setInterestRateInput('');
      setStartDate(today);
      setFirstDueDate(today);
      setDueDay(String(new Date().getDate()));
      setTotalInstalments('12');
      setPaidInstalments('0');
      setNotes('');
    }
  }, [open, editingEmi]);

  const derivedStatus = useMemo(() => {
    const total = Math.max(1, Math.round(Number(totalInstalments) || 1));
    const paid = Math.max(0, Math.round(Number(paidInstalments) || 0));
    return paid >= total ? 'Completed' : 'Active';
  }, [totalInstalments, paidInstalments]);

  const derivedEndDate = useMemo(() => {
    if (!isValidIsoCalendarDate(firstDueDate)) return '—';
    const d = parseIsoDateLocal(firstDueDate);
    if (Number.isNaN(d.getTime())) return '—';
    const total = Math.max(1, Math.round(Number(totalInstalments) || 1));
    const day = Math.max(1, Math.min(31, Math.round(Number(dueDay) || d.getDate())));
    const endIso =
      total === 1
        ? firstDueDate
        : getIsoForDayInMonth(d.getFullYear(), d.getMonth() + (total - 1), day);
    return formatReadableDate(endIso);
  }, [firstDueDate, totalInstalments, dueDay]);

  if (!open) return null;

  const handleFirstDueDateChange = (nextDate: string) => {
    setFirstDueDate(nextDate);
    if (FIELD_LIMITS.DATE_PATTERN.test(nextDate)) {
      const parsed = parseIsoDateLocal(nextDate);
      if (!Number.isNaN(parsed.getTime())) {
        setDueDay(String(parsed.getDate()));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!loanName.trim()) {
      setErrorMsg('Loan or product name is required.');
      return;
    }
    if (!lenderName.trim()) {
      setErrorMsg('Bank or lender name is required.');
      return;
    }
    const parsedLoanAmt = Number(totalLoanAmount || 0);
    if (Number.isNaN(parsedLoanAmt) || parsedLoanAmt < 0) {
      setErrorMsg('Total loan amount cannot be negative.');
      return;
    }
    const amt = Number(monthlyAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      setErrorMsg('Monthly EMI amount must be greater than 0.');
      return;
    }
    const hasRate = interestRateInput.trim() !== '';
    const parsedRate = hasRate ? Number(interestRateInput) : 0;
    if (hasRate && (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100)) {
      setErrorMsg('Interest rate must be between 0% and 100%.');
      return;
    }
    if (
      !isValidIsoCalendarDate(startDate) ||
      !isValidIsoCalendarDate(firstDueDate)
    ) {
      setErrorMsg('Please enter valid calendar dates for start and first EMI due date.');
      return;
    }
    if (firstDueDate < startDate) {
      setErrorMsg('First EMI due date cannot be earlier than the loan start date.');
      return;
    }
    const day = Math.round(Number(dueDay));
    if (Number.isNaN(day) || day < 1 || day > 31) {
      setErrorMsg('Monthly payment due day must be between 1 and 31.');
      return;
    }
    const total = Math.round(Number(totalInstalments));
    if (Number.isNaN(total) || total < 1 || total > FIELD_LIMITS.MAX_INSTALMENTS) {
      setErrorMsg(`Loan tenure must be between 1 and ${FIELD_LIMITS.MAX_INSTALMENTS} months.`);
      return;
    }
    const paid = Math.round(Number(paidInstalments || 0));
    if (Number.isNaN(paid) || paid < 0 || paid > total) {
      setErrorMsg(`Paid instalments must be between 0 and ${total}.`);
      return;
    }

    setSubmitting(true);
    try {
      const payload: EmiInput = {
        id: editingEmi?.id,
        loanName,
        lenderName,
        totalLoanAmount: parsedLoanAmt,
        monthlyAmount: amt,
        hasInterestRate: hasRate,
        interestRate: parsedRate,
        startDate,
        firstDueDate,
        dueDay: day,
        totalInstalments: total,
        paidInstalments: paid,
        notes,
      };
      await saveEmi(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save EMI.');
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
      aria-label={editingEmi ? 'Edit EMI' : 'Add EMI'}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl my-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingEmi ? 'Edit EMI Plan' : 'Add EMI Plan'}
            </h2>
            <p className="text-xs text-slate-500">
              Register loan tenure, monthly due day, and paid instalments.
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="emi-loan" className="block text-xs font-semibold text-slate-700 mb-1">
                Loan or Product Name *
              </label>
              <input
                id="emi-loan"
                type="text"
                required
                maxLength={FIELD_LIMITS.NAME_MAX}
                value={loanName}
                onChange={(e) => setLoanName(e.target.value)}
                placeholder="e.g. Home Appliance Loan"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-lender" className="block text-xs font-semibold text-slate-700 mb-1">
                Bank or Lender Name *
              </label>
              <input
                id="emi-lender"
                type="text"
                required
                maxLength={FIELD_LIMITS.LENDER_MAX}
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                placeholder="e.g. HDFC Bank, Chase"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-total-loan" className="block text-xs font-semibold text-slate-700 mb-1">
                Total Loan Amount
              </label>
              <input
                id="emi-total-loan"
                type="number"
                min="0"
                step="0.01"
                value={totalLoanAmount}
                onChange={(e) => setTotalLoanAmount(e.target.value)}
                placeholder="Optional (for principal)"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                Monthly EMI Amount *
              </label>
              <input
                id="emi-amount"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={monthlyAmount}
                onChange={(e) => setMonthlyAmount(e.target.value)}
                placeholder="250.00"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-rate" className="block text-xs font-semibold text-slate-700 mb-1">
                Interest Rate % p.a. (Optional)
              </label>
              <input
                id="emi-rate"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={interestRateInput}
                onChange={(e) => setInterestRateInput(e.target.value)}
                placeholder="e.g. 9.5 or 0"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-dueday" className="block text-xs font-semibold text-slate-700 mb-1">
                Monthly Payment Due Day (1–31) *
              </label>
              <input
                id="emi-dueday"
                type="number"
                required
                min="1"
                max="31"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Loan Start Date *
              </label>
              <input
                id="emi-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-first-due" className="block text-xs font-semibold text-slate-700 mb-1">
                First EMI Due Date *
              </label>
              <input
                id="emi-first-due"
                type="date"
                required
                value={firstDueDate}
                onChange={(e) => handleFirstDueDateChange(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-total" className="block text-xs font-semibold text-slate-700 mb-1">
                Loan Tenure (Months) *
              </label>
              <input
                id="emi-total"
                type="number"
                required
                min="1"
                max={FIELD_LIMITS.MAX_INSTALMENTS}
                value={totalInstalments}
                onChange={(e) => setTotalInstalments(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="emi-paid" className="block text-xs font-semibold text-slate-700 mb-1">
                Instalments Already Paid *
              </label>
              <input
                id="emi-paid"
                type="number"
                required
                min="0"
                max={Number(totalInstalments) || FIELD_LIMITS.MAX_INSTALMENTS}
                value={paidInstalments}
                onChange={(e) => setPaidInstalments(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-600">
              Final Instalment: <strong className="font-mono tabular-nums text-slate-900">{derivedEndDate}</strong>
            </span>
            <span className="text-slate-600">
              Status: <strong className="text-slate-900">{derivedStatus}</strong>
            </span>
          </div>

          <div>
            <label htmlFor="emi-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              id="emi-notes"
              rows={2}
              maxLength={FIELD_LIMITS.DESCRIPTION_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Account reference, auto-debit info, or prepayment terms..."
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600 resize-none"
            />
          </div>

          <div className="pt-2.5 flex items-center justify-end gap-2.5 border-t border-slate-100">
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
              className="px-4 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving...' : editingEmi ? 'Update EMI' : 'Save EMI Plan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
