import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { CreditCardRecord } from '../types/billbox';
import {
  formatCurrency,
  formatDayOrdinal,
  formatReadableDate,
  getCardComputedState,
} from '../utils/dates';
import { CreditCardDetailDrawer } from './CreditCardDetailDrawer';

interface CreditCardManagerViewProps {
  onAddCard: () => void;
  onEditCard: (card: CreditCardRecord) => void;
}

export function CreditCardManagerView({
  onAddCard,
  onEditCard,
}: CreditCardManagerViewProps) {
  const {
    creditCards,
    paymentHistory,
    currency,
    markCardPaymentPaid,
    reopenCardCycle,
    updateCardOutstanding,
    deleteCreditCard,
  } = useBillBox();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [editingBalanceId, setEditingBalanceId] = useState<string | null>(null);
  const [balanceDraft, setBalanceDraft] = useState('');
  const [pendingDelete, setPendingDelete] = useState<CreditCardRecord | null>(null);

  const enriched = useMemo(() => {
    return creditCards
      .map((card) => ({
        card,
        state: getCardComputedState(card),
      }))
      .sort((a, b) => a.state.daysUntilDue - b.state.daysUntilDue);
  }, [creditCards]);

  const cardHistoryList = useMemo(
    () => paymentHistory.filter((h) => h.sourceType === 'credit_card').slice(0, 8),
    [paymentHistory]
  );

  const summary = useMemo(() => {
    let unpaidTotal = 0;
    let attentionCount = 0;
    for (const { card, state } of enriched) {
      if (!state.isPaidThisCycle) {
        unpaidTotal += card.outstandingAmount;
        if (state.isOverdue || state.isDueSoon) attentionCount += 1;
      }
    }
    return {
      totalCards: enriched.length,
      unpaidTotal,
      attentionCount,
    };
  }, [enriched]);

  const inspectingCard = useMemo(
    () => creditCards.find((c) => c.id === inspectingId) || null,
    [creditCards, inspectingId]
  );

  const handleQuickPayOrReopen = async (card: CreditCardRecord, isPaid: boolean) => {
    setBusyId(card.id);
    setActionError(null);
    try {
      if (isPaid) {
        await reopenCardCycle(card);
      } else {
        await markCardPaymentPaid(card);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update card payment status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveInlineBalance = async (card: CreditCardRecord) => {
    const val = Number(balanceDraft);
    if (Number.isNaN(val) || val < 0) {
      setActionError('Outstanding balance must be 0 or higher.');
      return;
    }
    setBusyId(card.id);
    setActionError(null);
    try {
      await updateCardOutstanding(card, val);
      setEditingBalanceId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update outstanding balance.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    setActionError(null);
    try {
      await deleteCreditCard(pendingDelete.id);
      setPendingDelete(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete credit card.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Credit Card Manager
          </h1>
          <p className="text-xs text-slate-500">
            Track billing cycles, outstanding balances, minimum dues, and payment history safely.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddCard}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Credit Card
        </button>
      </div>

      {/* Privacy Notice */}
      <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs text-slate-600">
        <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
        <span>
          Only bank name, nickname, billing dates, and the last 4 digits are stored. Never enter full card numbers, CVV, PIN, or banking passwords.
        </span>
      </div>

      {actionError && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {actionError}
        </div>
      )}

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Registered Cards</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summary.totalCards}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Unpaid Statement Total</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatCurrency(summary.unpaidTotal, currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Due Soon or Overdue</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              summary.attentionCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {summary.attentionCount}
          </p>
        </div>
      </div>

      {/* Cards Grid or Empty State */}
      {enriched.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <CreditCard className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            No credit cards added yet
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
            Register your household credit cards with last 4 digits and due days to track cycles and payment history.
          </p>
          <button
            type="button"
            onClick={onAddCard}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add First Card
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {enriched.map(({ card, state }) => {
            const statusTone = state.isPaidThisCycle
              ? 'text-emerald-700'
              : state.isOverdue
              ? 'text-red-700'
              : state.isDueSoon
              ? 'text-amber-700'
              : 'text-slate-700';

            const StatusIcon = state.isPaidThisCycle
              ? CheckCircle2
              : state.isOverdue
              ? AlertTriangle
              : Clock;

            const countdownText = state.isPaidThisCycle
              ? `Next ${formatReadableDate(state.nextDueDateIso)}`
              : state.isOverdue
              ? `${Math.abs(state.daysUntilDue)}d overdue`
              : state.daysUntilDue === 0
              ? 'Due today'
              : `In ${state.daysUntilDue}d`;

            const isEditingBalance = editingBalanceId === card.id;

            return (
              <article
                key={card.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                {/* Compact Navy Card Header */}
                <div className="bg-slate-900 text-white px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-300 truncate">{card.bankName}</p>
                      <h3 className="text-sm font-semibold text-white truncate">
                        {card.nickname}
                      </h3>
                    </div>
                    <span className="text-xs font-mono tracking-wider text-slate-300 tabular-nums shrink-0">
                      •••• {card.lastFour}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    {isEditingBalance ? (
                      <div className="flex items-center gap-1.5 w-full">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={balanceDraft}
                          onChange={(e) => setBalanceDraft(e.target.value)}
                          aria-label="New outstanding balance"
                          className="w-28 px-2 py-1 text-xs font-mono tabular-nums text-slate-900 bg-white rounded focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyId === card.id}
                          onClick={() => handleSaveInlineBalance(card)}
                          className="px-2 py-1 text-[11px] font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBalanceId(null)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <p className="text-[10px] text-slate-400">Outstanding</p>
                          <p className="text-base font-bold font-mono tabular-nums text-white">
                            {formatCurrency(card.outstandingAmount, currency)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBalanceId(card.id);
                            setBalanceDraft(String(card.outstandingAmount || 0));
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 rounded transition-colors cursor-pointer"
                        >
                          Update Balance
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Details Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Status</span>
                      <span className={`inline-flex items-center gap-1 font-semibold ${statusTone}`}>
                        <StatusIcon className="w-3.5 h-3.5" />
                        {state.statusLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Due Date</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {formatReadableDate(state.nextDueDateIso)} · {countdownText}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Billing Cycle</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatDayOrdinal(card.billingCycleDay)} monthly
                      </span>
                    </div>

                    {card.minimumDueAmount > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Minimum Due</span>
                        <span className="font-mono tabular-nums font-medium text-slate-800">
                          {formatCurrency(card.minimumDueAmount, currency)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === card.id}
                        onClick={() => handleQuickPayOrReopen(card, state.isPaidThisCycle)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer ${
                          state.isPaidThisCycle
                            ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                            : 'text-white bg-violet-700 hover:bg-violet-600'
                        }`}
                      >
                        {state.isPaidThisCycle ? (
                          <>
                            <RotateCcw className="w-3 h-3" />
                            Reopen
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            Mark Paid
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setInspectingId(card.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Pay / History
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEditCard(card)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        aria-label={`Edit ${card.nickname}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === card.id}
                        onClick={() => setPendingDelete(card)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50 cursor-pointer"
                        aria-label={`Delete ${card.nickname}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Compact Recent Credit Card Payment History */}
      {cardHistoryList.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900">
              Recent Card Payment History
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              {cardHistoryList.length} recent
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {cardHistoryList.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{item.title}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {item.institution} · Cycle {item.cycleKey} · Paid{' '}
                    {formatReadableDate(item.paidDate)}
                  </p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                  {formatCurrency(item.amount, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail / Payment History Drawer */}
      <CreditCardDetailDrawer
        card={inspectingCard}
        onClose={() => setInspectingId(null)}
        onEdit={(card) => {
          setInspectingId(null);
          onEditCard(card);
        }}
      />

      {/* Explicit Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPendingDelete(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete credit card"
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Delete Credit Card
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Remove{' '}
                <span className="font-semibold text-slate-900">
                  {pendingDelete.nickname} (•••• {pendingDelete.lastFour})
                </span>
                ? This removes future payment reminders for this card.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={handleConfirmDelete}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60"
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
