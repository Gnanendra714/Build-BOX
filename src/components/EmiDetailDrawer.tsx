import { useMemo, useState } from 'react';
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
import { EmiRecord } from '../types/billbox';
import {
  formatCurrency,
  formatDayOrdinal,
  formatReadableDate,
  getEmiComputedState,
  getTodayIso,
} from '../utils/dates';

interface EmiDetailDrawerProps {
  emi: EmiRecord | null;
  onClose: () => void;
  onEdit: (emi: EmiRecord) => void;
}

export function EmiDetailDrawer({ emi, onClose, onEdit }: EmiDetailDrawerProps) {
  const {
    currency,
    paymentHistory,
    markEmiInstalmentPaid,
    undoEmiInstalmentPaid,
    deleteEmi,
  } = useBillBox();

  const [paidDate, setPaidDate] = useState(getTodayIso());
  const [payNote, setPayNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const historyForEmi = useMemo(() => {
    if (!emi) return [];
    return paymentHistory
      .filter((h) => h.sourceType === 'emi' && h.sourceId === emi.id)
      .sort((a, b) => b.instalmentNumber - a.instalmentNumber);
  }, [emi, paymentHistory]);

  if (!emi) return null;

  const state = getEmiComputedState(emi);

  const handleMarkPaid = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await markEmiInstalmentPaid(emi, paidDate, payNote);
      setPayNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record EMI payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await undoEmiInstalmentPaid(emi);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to undo EMI payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteEmi(emi.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete EMI.');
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
      aria-label={`${emi.loanName} schedule`}
    >
      <div
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {emi.loanName}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {emi.lenderName} · Due {formatDayOrdinal(emi.dueDay)} monthly
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(emi)}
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

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Monthly EMI</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {formatCurrency(emi.monthlyAmount, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Remaining Instalments</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {state.remainingInstalments} of {emi.totalInstalments}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Remaining Scheduled</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {formatCurrency(state.remainingScheduledTotal, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Remaining Principal</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {state.remainingPrincipal.available &&
                state.remainingPrincipal.amount !== null
                  ? formatCurrency(state.remainingPrincipal.amount, currency)
                  : '—'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <span>
              Total Payable:{' '}
              <strong className="font-mono text-slate-900">
                {formatCurrency(state.totalPayable, currency)}
              </strong>
            </span>
            {emi.totalLoanAmount > 0 && (
              <span>
                Est. Interest:{' '}
                <strong className="font-mono text-slate-900">
                  {formatCurrency(state.totalInterestEstimate, currency)}
                </strong>
              </span>
            )}
          </div>

          {!state.remainingPrincipal.available && (
            <p className="text-[11px] text-slate-500">
              Principal balance not shown: {state.remainingPrincipal.note}.
            </p>
          )}

          {/* Record Next Payment Control */}
          {!state.isCompleted && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  Record Instalment #{state.nextInstalmentNumber}
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  Due {formatReadableDate(state.nextDueDateIso)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 bg-white rounded-lg"
                />
                <input
                  type="text"
                  maxLength={120}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Optional reference note..."
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs border border-slate-200 bg-white rounded-lg"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleMarkPaid}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Paid
                </button>
              </div>
            </div>
          )}

          {emi.paidInstalments > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Undo Instalment #{emi.paidInstalments}
              </button>
            </div>
          )}

          {/* Monthly Instalment Schedule */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Monthly Instalment Schedule ({emi.totalInstalments} months)
            </h3>
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Due Date</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.schedule.map((item) => {
                    const tone =
                      item.status === 'paid'
                        ? 'text-emerald-700'
                        : item.status === 'overdue'
                        ? 'text-red-700'
                        : item.status === 'due_soon'
                        ? 'text-amber-700'
                        : 'text-slate-600';
                    const Icon =
                      item.status === 'paid'
                        ? CheckCircle2
                        : item.status === 'overdue'
                        ? AlertTriangle
                        : Clock;
                    const label =
                      item.status === 'paid'
                        ? 'Paid'
                        : item.status === 'overdue'
                        ? 'Overdue'
                        : item.status === 'due_soon'
                        ? 'Due Soon'
                        : 'Upcoming';

                    return (
                      <tr key={item.instalmentNumber}>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                          {item.instalmentNumber}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                          {formatReadableDate(item.dueDateIso)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrency(item.amount, currency)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}>
                            <Icon className="w-3 h-3" />
                            {label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recorded Payment History */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Recorded Payment History
            </h3>
            {historyForEmi.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 px-3.5 border border-slate-200 rounded-xl">
                No payment transactions recorded via Bill Box yet.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {historyForEmi.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        Instalment #{entry.instalmentNumber}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Paid {formatReadableDate(entry.paidDate)}
                        {entry.notes ? ` · ${entry.notes}` : ''}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(entry.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          {confirmDelete ? (
            <div className="flex items-center justify-between w-full gap-3">
              <p className="text-xs font-medium text-red-700">
                Delete this EMI plan?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete EMI
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
              >
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
