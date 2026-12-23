import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { CreditCardRecord, EmiRecord, ProductRecord } from '../types/billbox';
import {
  daysUntilIso,
  formatCurrency,
  formatReadableDate,
  generateEmiSchedule,
  getCurrentCycleKey,
  getDateInTimeZone,
  getEmiComputedState,
  getIsoForDayInMonth,
  getTodayIsoInTimeZone,
  getWarrantyDetails,
  toIsoDate,
} from '../utils/dates';

interface CalendarEvent {
  id: string;
  dateIso: string;
  cycleKey: string;
  sourceType: 'emi' | 'credit_card' | 'warranty';
  title: string;
  subtitle: string;
  amount: number;
  status: 'paid' | 'overdue' | 'due_soon' | 'upcoming';
  emi?: EmiRecord;
  instalmentNumber?: number;
  card?: CreditCardRecord;
  product?: ProductRecord;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function extractCreatedCycleKey(createdAt: unknown, fallback: string): string {
  if (typeof createdAt === 'string' && createdAt.length >= 7) {
    const dt = new Date(createdAt);
    if (!Number.isNaN(dt.getTime())) {
      return getCurrentCycleKey(dt);
    }
  }
  if (createdAt instanceof Date && !Number.isNaN(createdAt.getTime())) {
    return getCurrentCycleKey(createdAt);
  }
  return fallback;
}

export function PaymentCalendarView() {
  const {
    products,
    emis,
    creditCards,
    paymentHistory,
    currency,
    dateFormat,
    profile,
    markEmiInstalmentPaid,
    markCardPaymentPaid,
  } = useBillBox();

  const tz = profile?.timezone || 'Asia/Kolkata';
  const today = useMemo(() => getDateInTimeZone(tz), [tz]);
  const todayIso = useMemo(() => toIsoDate(today), [today]);
  const currentCycleKey = useMemo(() => getCurrentCycleKey(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [filterType, setFilterType] = useState<'all' | 'emi' | 'credit_card' | 'warranty'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const viewCycleKey = useMemo(() => {
    const m = String(viewMonth + 1).padStart(2, '0');
    return `${viewYear}-${m}`;
  }, [viewYear, viewMonth]);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    const addEvent = (ev: CalendarEvent) => {
      if (!map[ev.dateIso]) map[ev.dateIso] = [];
      map[ev.dateIso].push(ev);
    };

    // 1. EMI schedule events for visible month
    for (const emi of emis) {
      const schedule = generateEmiSchedule(emi, today);
      for (const item of schedule) {
        if (!item.dueDateIso.startsWith(viewCycleKey)) continue;
        addEvent({
          id: `emi_${emi.id}_${item.instalmentNumber}`,
          dateIso: item.dueDateIso,
          cycleKey: item.cycleKey,
          sourceType: 'emi',
          title: emi.loanName,
          subtitle: `${emi.lenderName} · #${item.instalmentNumber}/${emi.totalInstalments}`,
          amount: item.amount,
          status: item.status,
          emi,
          instalmentNumber: item.instalmentNumber,
        });
      }
    }

    // 2. Credit card due date events for visible month
    for (const card of creditCards) {
      const dueIso = getIsoForDayInMonth(viewYear, viewMonth, card.dueDay);
      const historyPaid = paymentHistory.some(
        (h) =>
          h.sourceType === 'credit_card' &&
          h.sourceId === card.id &&
          h.cycleKey === viewCycleKey
      );
      const isPaid = historyPaid || card.lastPaidCycle === viewCycleKey;
      const createdCycle = extractCreatedCycleKey(card.createdAt, currentCycleKey);

      let status: CalendarEvent['status'];
      if (isPaid) {
        status = 'paid';
      } else if (viewCycleKey < currentCycleKey) {
        // Past cycle only flagged overdue if card existed in that cycle
        status = viewCycleKey >= createdCycle ? 'overdue' : 'upcoming';
      } else if (dueIso < todayIso) {
        status = 'overdue';
      } else if (daysUntilIso(dueIso, today) <= 7) {
        status = 'due_soon';
      } else {
        status = 'upcoming';
      }

      addEvent({
        id: `card_${card.id}_${viewCycleKey}`,
        dateIso: dueIso,
        cycleKey: viewCycleKey,
        sourceType: 'credit_card',
        title: `${card.nickname} ••${card.lastFour}`,
        subtitle: card.bankName,
        amount:
          card.outstandingAmount > 0 ? card.outstandingAmount : card.minimumDueAmount,
        status,
        card,
      });
    }

    // 3. Warranty expiry dates for visible month
    for (const product of products) {
      if (!product.warrantyMonths || product.warrantyMonths <= 0) continue;
      const details = getWarrantyDetails(product, today);
      if (!details.expiryDate.startsWith(viewCycleKey)) continue;
      const wStatus: CalendarEvent['status'] =
        details.health === 'expired'
          ? 'overdue'
          : details.health === 'expiring_soon'
          ? 'due_soon'
          : 'upcoming';
      addEvent({
        id: `war_${product.id}_${details.expiryDate}`,
        dateIso: details.expiryDate,
        cycleKey: viewCycleKey,
        sourceType: 'warranty',
        title: `${product.name}`,
        subtitle: `Warranty Expiry · ${product.brand}`,
        amount: 0,
        status: wStatus,
        product,
      });
    }

    // Apply type filter
    if (filterType !== 'all') {
      for (const dateKey of Object.keys(map)) {
        const filtered = map[dateKey].filter((e) => e.sourceType === filterType);
        if (filtered.length > 0) map[dateKey] = filtered;
        else delete map[dateKey];
      }
    }

    return map;
  }, [
    products,
    emis,
    creditCards,
    paymentHistory,
    filterType,
    viewYear,
    viewMonth,
    viewCycleKey,
    currentCycleKey,
    today,
    todayIso,
  ]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: ({ day: number; iso: string } | null)[] = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${viewCycleKey}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [viewYear, viewMonth, viewCycleKey]);

  const monthStats = useMemo(() => {
    const all = Object.values(eventsByDate).flat();
    return {
      total: all.length,
      paid: all.filter((e) => e.status === 'paid').length,
      overdue: all.filter((e) => e.status === 'overdue').length,
      unpaid: all.filter((e) => e.status === 'upcoming' || e.status === 'due_soon').length,
    };
  }, [eventsByDate]);

  const selectedEvents = eventsByDate[selectedIso] || [];

  const goToMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    const nextCycle = getCurrentCycleKey(next);
    setSelectedIso(`${nextCycle}-01`);
  };

  const goToToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedIso(todayIso);
  };

  const handleMarkEventPaid = async (ev: CalendarEvent) => {
    setBusyId(ev.id);
    setActionError(null);
    const paidDateIso = getTodayIsoInTimeZone(tz);
    try {
      if (ev.sourceType === 'emi' && ev.emi) {
        const emiState = getEmiComputedState(ev.emi, today);
        if (
          !emiState.isCompleted &&
          ev.instalmentNumber === emiState.nextInstalmentNumber
        ) {
          await markEmiInstalmentPaid(ev.emi, paidDateIso);
        }
      } else if (ev.sourceType === 'credit_card' && ev.card) {
        await markCardPaymentPaid(ev.card, undefined, paidDateIso, '', ev.cycleKey);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to record payment. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Month Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Payment Calendar
          </h1>
          <p className="text-xs text-slate-500">
            Monthly view of EMI instalments and credit card payment deadlines.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => goToMonth(-1)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
          >
            Today
          </button>
          <div className="min-w-[130px] text-center text-xs font-semibold text-slate-900 px-2">
            {monthLabel}
          </div>
          <button
            type="button"
            onClick={() => goToMonth(1)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compact Legend, Filters & Month Totals */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'emi', label: 'EMIs' },
              { id: 'credit_card', label: 'Cards' },
              { id: 'warranty', label: 'Warranties' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                filterType === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Paid ({monthStats.paid})
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            Upcoming ({monthStats.unpaid})
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-red-700">
            <AlertTriangle className="w-3.5 h-3.5" />
            Overdue/Expired ({monthStats.overdue})
          </span>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
        >
          {actionError}
        </div>
      )}

      {/* Calendar + Day Details Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Month Grid */}
        <div className="lg:col-span-8 min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2 text-center text-[11px] font-semibold text-slate-500"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="min-h-[82px] bg-slate-50/50" />;
              }

              const dayEvents = eventsByDate[cell.iso] || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedIso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedIso(cell.iso)}
                  className={`min-h-[82px] p-1.5 text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-violet-50/80 ring-1 ring-inset ring-violet-500'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-[11px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded ${
                        isToday
                          ? 'bg-slate-900 text-white'
                          : isSelected
                          ? 'text-violet-800'
                          : 'text-slate-700'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 mt-1 w-full">
                    {dayEvents.slice(0, 2).map((ev) => {
                      const chipStyle =
                        ev.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : ev.status === 'overdue'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : ev.status === 'due_soon'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-800 border-slate-200';

                      return (
                        <div
                          key={ev.id}
                          className={`px-1 py-0.5 rounded border text-[10px] font-medium truncate flex items-center gap-1 ${chipStyle}`}
                        >
                          {ev.sourceType === 'emi' ? (
                            <Landmark className="w-2.5 h-2.5 shrink-0" />
                          ) : ev.sourceType === 'warranty' ? (
                            <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <CreditCard className="w-2.5 h-2.5 shrink-0" />
                          )}
                          <span className="truncate">{ev.title}</span>
                        </div>
                      );
                    })}
                    {dayEvents.length > 2 && (
                      <p className="text-[10px] text-slate-500 font-medium pl-0.5">
                        +{dayEvents.length - 2} more
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Agenda */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">
                {formatReadableDate(selectedIso, dateFormat)}
              </h2>
              <p className="text-[11px] text-slate-500">
                {selectedEvents.length} item{selectedEvents.length === 1 ? '' : 's'} scheduled
              </p>
            </div>
          </div>

          <div className="p-3.5 flex-1">
            {selectedEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No EMIs or credit card dues on this date.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedEvents.map((ev) => {
                  const statusColor =
                    ev.status === 'paid'
                      ? 'text-emerald-700'
                      : ev.status === 'overdue'
                      ? 'text-red-700'
                      : ev.status === 'due_soon'
                      ? 'text-amber-700'
                      : 'text-slate-700';

                  const StatusIcon =
                    ev.status === 'paid'
                      ? CheckCircle2
                      : ev.status === 'overdue'
                      ? AlertTriangle
                      : Clock;

                  const statusText =
                    ev.status === 'paid'
                      ? 'Paid'
                      : ev.status === 'overdue'
                      ? 'Overdue'
                      : ev.status === 'due_soon'
                      ? 'Due Soon'
                      : 'Upcoming';

                  const canPayEmi =
                    ev.sourceType === 'emi' &&
                    ev.emi &&
                    ev.status !== 'paid' &&
                    ev.instalmentNumber === getEmiComputedState(ev.emi).nextInstalmentNumber;

                  const canPayCard =
                    ev.sourceType === 'credit_card' && ev.card && ev.status !== 'paid';

                  return (
                    <div
                      key={ev.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {ev.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {ev.subtitle}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                          {ev.amount > 0 ? formatCurrency(ev.amount, currency) : '—'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${statusColor}`}
                        >
                          <StatusIcon className="w-3.5 h-3.5" />
                          {statusText}
                        </span>

                        {(canPayEmi || canPayCard) && (
                          <button
                            type="button"
                            disabled={busyId === ev.id}
                            onClick={() => handleMarkEventPaid(ev)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-md disabled:opacity-50 cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
