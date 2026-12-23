import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Landmark,
  Plus,
  Trash2,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { EmiRecord } from '../types/billbox';
import {
  formatCurrency,
  formatDayOrdinal,
  formatReadableDate,
  getEmiComputedState,
} from '../utils/dates';
import { EmiDetailDrawer } from './EmiDetailDrawer';

interface EmiManagerViewProps {
  onAddEmi: () => void;
  onEditEmi: (emi: EmiRecord) => void;
}

type EmiFilter = 'all' | 'upcoming' | 'overdue' | 'paid';

const PAGE_SIZE = 20;

export function EmiManagerView({ onAddEmi, onEditEmi }: EmiManagerViewProps) {
  const { emis, currency, markEmiInstalmentPaid, deleteEmi } = useBillBox();
  const [filter, setFilter] = useState<EmiFilter>('all');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EmiRecord | null>(null);

  const enriched = useMemo(() => {
    return emis.map((emi) => ({
      emi,
      state: getEmiComputedState(emi),
    }));
  }, [emis]);

  const inspectingEmi = useMemo(
    () => emis.find((e) => e.id === inspectingId) || null,
    [emis, inspectingId]
  );

  const summary = useMemo(() => {
    let monthlyTotal = 0;
    let remainingScheduled = 0;
    let overdueCount = 0;
    let upcomingCount = 0;
    let paidOrCompletedCount = 0;

    for (const { emi, state } of enriched) {
      if (!state.isCompleted) {
        monthlyTotal += emi.monthlyAmount;
        remainingScheduled += state.remainingScheduledTotal;
      }
      if (state.isOverdue) overdueCount += 1;
      else if (state.isCompleted || state.isPaidThisCycle) paidOrCompletedCount += 1;
      else upcomingCount += 1;
    }

    return {
      monthlyTotal,
      remainingScheduled,
      overdueCount,
      upcomingCount,
      paidOrCompletedCount,
    };
  }, [enriched]);

  const visible = useMemo(() => {
    return enriched.filter(({ state }) => {
      if (filter === 'overdue') return state.isOverdue;
      if (filter === 'upcoming')
        return !state.isCompleted && !state.isOverdue && !state.isPaidThisCycle;
      if (filter === 'paid') return state.isCompleted || state.isPaidThisCycle;
      return true;
    });
  }, [enriched, filter]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedVisible = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage]
  );

  const handleQuickPay = async (emi: EmiRecord) => {
    setBusyId(emi.id);
    setActionError(null);
    try {
      await markEmiInstalmentPaid(emi);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark EMI as paid.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    setActionError(null);
    try {
      await deleteEmi(pendingDelete.id);
      setPendingDelete(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete EMI plan.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            EMI Manager
          </h1>
          <p className="text-xs text-slate-500">
            Manage recurring loan instalments, monthly schedules, and payment history.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddEmi}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add EMI
        </button>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Monthly EMI Total</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatCurrency(summary.monthlyTotal, currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Remaining Scheduled Payments</p>
          <p className="text-xl font-bold font-mono tabular-nums text-violet-700 mt-0.5">
            {formatCurrency(summary.remainingScheduled, currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Overdue EMIs</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              summary.overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {summary.overdueCount}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      {actionError && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {actionError}
        </div>
      )}
      <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'all', label: `All (${enriched.length})` },
            { id: 'upcoming', label: `Upcoming (${summary.upcomingCount})` },
            { id: 'overdue', label: `Overdue (${summary.overdueCount})` },
            { id: 'paid', label: `Paid / Done (${summary.paidOrCompletedCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setFilter(tab.id);
              setPage(1);
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Empty State or Compact Table */}
      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Landmark className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            {emis.length === 0 ? 'No EMIs added yet' : 'No EMIs match this filter'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
            {emis.length === 0
              ? 'Add your first loan or product EMI to generate monthly schedules and track payments.'
              : 'Switch tabs to view your other EMI plans.'}
          </p>
          {emis.length === 0 && (
            <button
              type="button"
              onClick={onAddEmi}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Add Your First EMI
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Loan / Lender</th>
                  <th className="py-2.5 px-3 text-right">Monthly EMI</th>
                  <th className="py-2.5 px-3">Progress</th>
                  <th className="py-2.5 px-3">Next Due</th>
                  <th className="py-2.5 px-3 text-right">Principal</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedVisible.map(({ emi, state }) => {
                  const tone = state.isCompleted
                    ? 'text-emerald-700'
                    : state.isOverdue
                    ? 'text-red-700'
                    : state.isPaidThisCycle
                    ? 'text-emerald-700'
                    : state.isDueSoon
                    ? 'text-amber-700'
                    : 'text-slate-700';

                  const StatusIcon = state.isOverdue
                    ? AlertTriangle
                    : state.isCompleted || state.isPaidThisCycle
                    ? CheckCircle2
                    : Clock;

                  const statusLabel = state.isCompleted
                    ? 'Completed'
                    : state.isOverdue
                    ? `Overdue (${state.overdueCount})`
                    : state.isPaidThisCycle
                    ? 'Paid This Month'
                    : state.daysUntilDue === 0
                    ? 'Due Today'
                    : `In ${state.daysUntilDue}d`;

                  return (
                    <tr
                      key={emi.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900 truncate max-w-[190px]">
                          {emi.loanName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {emi.lenderName} · Due {formatDayOrdinal(emi.dueDay)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(emi.monthlyAmount, currency)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="w-28 space-y-1">
                          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600">
                            <span>
                              {emi.paidInstalments}/{emi.totalInstalments}
                            </span>
                            <span>{state.remainingInstalments} left</span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${state.progressPercent}%` }}
                              className={`h-full ${
                                state.isCompleted
                                  ? 'bg-emerald-600'
                                  : state.isOverdue
                                  ? 'bg-red-600'
                                  : 'bg-violet-600'
                              }`}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {state.isCompleted
                          ? 'Settled'
                          : formatReadableDate(state.nextDueDateIso)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {state.remainingPrincipal.available &&
                        state.remainingPrincipal.amount !== null
                          ? formatCurrency(state.remainingPrincipal.amount, currency)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}>
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!state.isCompleted && (
                            <button
                              type="button"
                              disabled={busyId === emi.id}
                              onClick={() => handleQuickPay(emi)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectingId(emi.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Schedule
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditEmi(emi)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            aria-label={`Edit ${emi.loanName}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(emi)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            aria-label={`Delete ${emi.loanName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <span>
            Page {safePage} of {totalPages} ({visible.length} EMIs)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 border border-slate-200 rounded-md bg-white disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 border border-slate-200 rounded-md bg-white disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <EmiDetailDrawer
        emi={inspectingEmi}
        onClose={() => setInspectingId(null)}
        onEdit={(item) => {
          setInspectingId(null);
          onEditEmi(item);
        }}
      />

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPendingDelete(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete EMI"
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Delete EMI plan?</h3>
              <p className="text-xs text-slate-600 mt-1">
                Remove <strong className="font-semibold text-slate-900">{pendingDelete.loanName}</strong> from your active EMI schedules?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={handleConfirmDelete}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
