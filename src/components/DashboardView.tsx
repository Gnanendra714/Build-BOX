import { useMemo } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  FileText,
  Package,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Wallet,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { ActiveNavSection, ProductRecord } from '../types/billbox';
import {
  formatCurrency,
  formatReadableDate,
  getCardComputedState,
  getDateInTimeZone,
  getEmiComputedState,
  getWarrantyDetails,
} from '../utils/dates';
import { CategoryVisual } from './CategoryVisual';

interface DashboardViewProps {
  onNavigate: (section: ActiveNavSection) => void;
  onAddBill: () => void;
  onInspectProduct: (product: ProductRecord) => void;
}

export function DashboardView({
  onNavigate,
  onAddBill,
  onInspectProduct,
}: DashboardViewProps) {
  const { products, emis, creditCards, currency, dateFormat, profile, loadingData } = useBillBox();
  const refDate = useMemo(
    () => getDateInTimeZone(profile?.timezone || 'Asia/Kolkata'),
    [profile?.timezone]
  );

  const stats = useMemo(() => {
    let activeWarranties = 0;
    let expiringSoonWarranties = 0;
    let expiredWarranties = 0;

    for (const p of products) {
      const w = getWarrantyDetails(p, refDate);
      if (w.health === 'active') activeWarranties += 1;
      else if (w.health === 'expiring_soon') expiringSoonWarranties += 1;
      else expiredWarranties += 1;
    }

    let monthlyEmiTotal = 0;
    let activeEmiCount = 0;
    let overduePayments = 0;
    for (const emi of emis) {
      const es = getEmiComputedState(emi, refDate);
      if (!es.isCompleted) {
        activeEmiCount += 1;
        monthlyEmiTotal += emi.monthlyAmount;
        if (es.isOverdue) overduePayments += es.overdueCount;
      }
    }

    let unpaidCardTotal = 0;
    let unpaidCardCount = 0;
    for (const card of creditCards) {
      const cs = getCardComputedState(card, refDate);
      if (!cs.isPaidThisCycle) {
        unpaidCardCount += 1;
        unpaidCardTotal += card.outstandingAmount;
        if (cs.isOverdue) overduePayments += 1;
      }
    }

    return {
      totalProducts: products.length,
      activeWarranties,
      expiringSoonWarranties,
      expiredWarranties,
      monthlyEmiTotal,
      activeEmiCount,
      unpaidCardTotal,
      unpaidCardCount,
      overduePayments,
    };
  }, [products, emis, creditCards, refDate]);

  const recentReceipts = useMemo(() => products.slice(0, 5), [products]);

  const upcomingWarranties = useMemo(() => {
    return products
      .filter((p) => p.warrantyMonths > 0)
      .map((product) => ({
        product,
        warranty: getWarrantyDetails(product, refDate),
      }))
      .sort((a, b) => a.warranty.remainingDays - b.warranty.remainingDays)
      .slice(0, 5);
  }, [products, refDate]);

  if (loadingData) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-20 bg-white border border-slate-200 rounded-xl p-3.5" />
          ))}
        </div>
        <div className="h-56 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            Overview of registered household products, receipts, and warranty timelines.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddBill}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add New Bill
        </button>
      </div>

      {/* Compact 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('vault')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Total Products</span>
            <Package className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.totalProducts}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('warranties')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Active Warranties</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {stats.activeWarranties}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('warranties')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Expiring Soon</span>
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {stats.expiringSoonWarranties}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('warranties')}
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Expired Warranties</span>
            <ShieldX className="w-3.5 h-3.5 text-red-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
            {stats.expiredWarranties}
          </p>
        </button>
      </div>

      {/* Slim Payments Snapshot Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Wallet className="w-3.5 h-3.5 text-violet-700" />
            Payments:
          </span>
          <span className="text-slate-600">
            Monthly EMI{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {formatCurrency(stats.monthlyEmiTotal, currency)}
            </strong>{' '}
            ({stats.activeEmiCount})
          </span>
          <span className="text-slate-600">
            Cards Due{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {formatCurrency(stats.unpaidCardTotal, currency)}
            </strong>{' '}
            ({stats.unpaidCardCount})
          </span>
          {stats.overduePayments > 0 && (
            <span className="font-semibold text-red-700 font-mono tabular-nums">
              {stats.overduePayments} overdue
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Calendar
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:text-violet-600 cursor-pointer"
          >
            Payment Dashboard
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Empty State or Compact 2-Column Data Split */}
      {products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            No receipts added yet
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
            Start building your private household vault by uploading your first product bill or invoice. Warranties are calculated automatically.
          </p>
          <button
            type="button"
            onClick={onAddBill}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Your First Bill
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Compact Recent Receipts */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Receipts
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('vault')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-600 cursor-pointer"
              >
                View Vault
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {recentReceipts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onInspectProduct(product)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryVisual category={product.category} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {product.brand} · {formatReadableDate(product.purchaseDate, dateFormat)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                    {formatCurrency(product.price, currency)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Compact Upcoming Warranties */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Upcoming Warranties
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('warranties')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-600 cursor-pointer"
              >
                Tracker
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {upcomingWarranties.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-xs text-slate-500">No warranties to track yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingWarranties.map(({ product, warranty }) => {
                  const tone =
                    warranty.health === 'active'
                      ? 'text-emerald-700'
                      : warranty.health === 'expiring_soon'
                      ? 'text-amber-700'
                      : 'text-red-700';

                  const Icon =
                    warranty.health === 'active'
                      ? CheckCircle2
                      : warranty.health === 'expiring_soon'
                      ? ShieldAlert
                      : ShieldX;

                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => onInspectProduct(product)}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {product.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Expires {formatReadableDate(warranty.expiryDate, dateFormat)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold ${tone}`}>
                          <Icon className="w-3.5 h-3.5" />
                          {warranty.remainingDays < 0
                            ? 'Expired'
                            : `${warranty.remainingDays}d left`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
