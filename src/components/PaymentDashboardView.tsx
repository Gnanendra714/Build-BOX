import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  Plus,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { ActiveNavSection, CreditCardRecord, EmiRecord } from '../types/billbox';
import {
  formatCurrency,
  formatReadableDate,
  getCardComputedState,
  getCurrentCycleKey,
  getEmiComputedState,
} from '../utils/dates';

interface PaymentDashboardViewProps {
  onNavigate: (section: ActiveNavSection) => void;
  onAddEmi: () => void;
  onAddCard: () => void;
}

export function PaymentDashboardView({
  onNavigate,
  onAddEmi,
  onAddCard,
}: PaymentDashboardViewProps) {
  const {
    emis,
    creditCards,
    paymentHistory,
    currency,
    markEmiInstalmentPaid,
    markCardPaymentPaid,
  } = useBillBox();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const currentCycle = getCurrentCycleKey();

  const emiEntries = useMemo(
    () =>
      emis
        .map((emi) => ({ emi, state: getEmiComputedState(emi) }))
        .sort((a, b) => a.state.nextDueDateIso.localeCompare(b.state.nextDueDateIso)),
    [emis]
  );

  const cardEntries = useMemo(
    () =>
      creditCards
        .map((card) => ({ card, state: getCardComputedState(card) }))
        .sort((a, b) => a.state.daysUntilDue - b.state.daysUntilDue),
    [creditCards]
  );

  const metrics = useMemo(() => {
    let totalMonthlyEmi = 0;
    let upcomingCount = 0;
    let upcomingAmount = 0;
    let overdueCount = 0;
    let overdueAmount = 0;

    let monthEmiDueCount = 0;
    let monthEmiPaidCount = 0;
    let monthEmiRemaining = 0;

    for (const { emi, state } of emiEntries) {
      if (!state.isCompleted) {
        totalMonthlyEmi += emi.monthlyAmount;
        if (state.isOverdue) {
          overdueCount += state.overdueCount;
          overdueAmount += state.overdueCount * emi.monthlyAmount;
        } else {
          upcomingCount += 1;
          upcomingAmount += emi.monthlyAmount;
        }
      }

      const thisMonthItems = state.schedule.filter((s) => s.cycleKey === currentCycle);
      for (const item of thisMonthItems) {
        monthEmiDueCount += 1;
        if (item.status === 'paid') {
          monthEmiPaidCount += 1;
        } else {
          monthEmiRemaining += item.amount;
        }
      }
    }

    let monthCardPaidCount = 0;
    let monthCardRemaining = 0;

    for (const { card, state } of cardEntries) {
      if (state.isPaidThisCycle) {
        monthCardPaidCount += 1;
      } else {
        const dueAmt =
          card.outstandingAmount > 0 ? card.outstandingAmount : card.minimumDueAmount;
        monthCardRemaining += dueAmt;
        if (state.isOverdue) {
          overdueCount += 1;
          overdueAmount += dueAmt;
        } else {
          upcomingCount += 1;
          upcomingAmount += dueAmt;
        }
      }
    }

    const thisMonthHistory = paymentHistory.filter((h) =>
      h.paidDate.startsWith(currentCycle)
    );
    const paidThisMonthAmount = thisMonthHistory.reduce((sum, h) => sum + h.amount, 0);

    return {
      totalMonthlyEmi,
      activeEmiCount: emiEntries.filter((x) => !x.state.isCompleted).length,
      upcomingCount,
      upcomingAmount,
      paidThisMonthCount: thisMonthHistory.length,
      paidThisMonthAmount,
      overdueCount,
      overdueAmount,
      monthEmiDueCount,
      monthEmiPaidCount,
      monthEmiRemaining,
      monthCardTotalCount: cardEntries.length,
      monthCardPaidCount,
      monthCardRemaining,
    };
  }, [emiEntries, cardEntries, paymentHistory, currentCycle]);

  const upcomingEmis = useMemo(
    () => emiEntries.filter((x) => !x.state.isCompleted).slice(0, 5),
    [emiEntries]
  );

  const upcomingCards = useMemo(
    () => cardEntries.filter((x) => !x.state.isPaidThisCycle).slice(0, 5),
    [cardEntries]
  );

  const recentHistory = useMemo(() => paymentHistory.slice(0, 6), [paymentHistory]);

  const handlePayEmi = async (emi: EmiRecord) => {
    setBusyKey(`emi-${emi.id}`);
    try {
      await markEmiInstalmentPaid(emi);
    } finally {
      setBusyKey(null);
    }
  };

  const handlePayCard = async (card: CreditCardRecord) => {
    setBusyKey(`card-${card.id}`);
    try {
      await markCardPaymentPaid(card);
    } finally {
      setBusyKey(null);
    }
  };

  const monthHeading = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const isEmpty =
    emis.length === 0 && creditCards.length === 0 && paymentHistory.length === 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Payment Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            Monthly EMIs, credit card dues, overdue alerts, and recorded payment history.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
            Calendar
          </button>
          <button
            type="button"
            onClick={onAddEmi}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add EMI
          </button>
          <button
            type="button"
            onClick={onAddCard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Card
          </button>
        </div>
      </div>

      {/* Compact 4-KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Monthly EMI</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatCurrency(metrics.totalMonthlyEmi, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {metrics.activeEmiCount} active schedules
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Upcoming Payments</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {metrics.upcomingCount}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {formatCurrency(metrics.upcomingAmount, currency)} scheduled
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Paid This Month</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {formatCurrency(metrics.paidThisMonthAmount, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {metrics.paidThisMonthCount} payment
            {metrics.paidThisMonthCount === 1 ? '' : 's'} logged
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Overdue Payments</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              metrics.overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {metrics.overdueCount}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {metrics.overdueCount > 0
              ? `${formatCurrency(metrics.overdueAmount, currency)} past due`
              : 'All obligations on track'}
          </p>
        </div>
      </div>

      {isEmpty ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Landmark className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            No payment schedules added yet
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
            Add your household EMIs or credit card due dates to track monthly obligations, schedules, and payment history.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onAddEmi}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First EMI
            </button>
            <button
              type="button"
              onClick={onAddCard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Card
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Upcoming EMI Payments */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-slate-500" />
                Upcoming EMI Payments
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('emis')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-600 cursor-pointer"
              >
                All EMIs
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {upcomingEmis.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No unpaid EMI instalments pending.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingEmis.map(({ emi, state }) => {
                  const tone = state.isOverdue
                    ? 'text-red-700'
                    : state.isDueSoon
                    ? 'text-amber-700'
                    : 'text-slate-600';
                  const Icon = state.isOverdue ? AlertTriangle : Clock;

                  return (
                    <div
                      key={emi.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {emi.loanName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {emi.lenderName} · #{state.nextInstalmentNumber}/{emi.totalInstalments} ·{' '}
                          {formatReadableDate(state.nextDueDateIso)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(emi.monthlyAmount, currency)}
                          </p>
                          <p className={`inline-flex items-center gap-1 text-[11px] font-medium ${tone}`}>
                            <Icon className="w-3 h-3" />
                            {state.isOverdue
                              ? `${Math.abs(state.daysUntilDue)}d overdue`
                              : state.daysUntilDue === 0
                              ? 'Due today'
                              : `In ${state.daysUntilDue}d`}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `emi-${emi.id}`}
                          onClick={() => handlePayEmi(emi)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Credit Card Payments */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                Upcoming Credit Card Payments
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('cards')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-600 cursor-pointer"
              >
                All Cards
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {upcomingCards.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {creditCards.length === 0
                  ? 'No credit cards added yet.'
                  : 'All registered cards are marked paid for this cycle.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingCards.map(({ card, state }) => {
                  const tone = state.isOverdue
                    ? 'text-red-700'
                    : state.isDueSoon
                    ? 'text-amber-700'
                    : 'text-slate-600';
                  const Icon = state.isOverdue ? AlertTriangle : Clock;

                  return (
                    <div
                      key={card.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {card.nickname} ·{' '}
                          <span className="font-mono text-slate-600">•••• {card.lastFour}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {card.bankName} · Due {formatReadableDate(state.nextDueDateIso)}
                          {card.minimumDueAmount > 0
                            ? ` · Min ${formatCurrency(card.minimumDueAmount, currency)}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className="font-mono tabular-nums font-semibold text-slate-900">
                            {card.outstandingAmount > 0
                              ? formatCurrency(card.outstandingAmount, currency)
                              : '—'}
                          </p>
                          <p className={`inline-flex items-center gap-1 text-[11px] font-medium ${tone}`}>
                            <Icon className="w-3 h-3" />
                            {state.isOverdue
                              ? `${Math.abs(state.daysUntilDue)}d overdue`
                              : state.daysUntilDue === 0
                              ? 'Due today'
                              : `In ${state.daysUntilDue}d`}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `card-${card.id}`}
                          onClick={() => handlePayCard(card)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Monthly Payment Summary */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900">
                Monthly Payment Summary
              </h2>
              <span className="text-[11px] font-medium text-slate-500">{monthHeading}</span>
            </div>

            <div className="p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">EMI Instalments This Month</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {metrics.monthEmiPaidCount} / {metrics.monthEmiDueCount} paid
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Credit Card Cycles This Month</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {metrics.monthCardPaidCount} / {metrics.monthCardTotalCount} paid
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Remaining EMI Due</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(metrics.monthEmiRemaining, currency)}
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Remaining Card Balance Due</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(metrics.monthCardRemaining, currency)}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="font-semibold text-slate-900">Total Paid This Month</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  {formatCurrency(metrics.paidThisMonthAmount, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Payment History */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900">
                Recent Payment History
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {paymentHistory.length} total
              </span>
            </div>

            {recentHistory.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No payments logged yet. Mark an EMI instalment or credit card bill paid to build your ledger.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {item.sourceType === 'emi'
                            ? `EMI #${item.instalmentNumber}`
                            : 'Credit Card'}{' '}
                          · {item.institution} · {formatReadableDate(item.paidDate)}
                        </p>
                      </div>
                    </div>

                    <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                      {formatCurrency(item.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
