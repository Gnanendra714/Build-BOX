import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { ProductRecord, WarrantyHealth } from '../types/billbox';
import { formatReadableDate, getWarrantyDetails } from '../utils/dates';
import { CategoryVisual } from './CategoryVisual';

interface WarrantyTrackerViewProps {
  onAddBill: () => void;
  onInspectProduct: (product: ProductRecord) => void;
}

const PAGE_SIZE = 20;

export function WarrantyTrackerView({
  onAddBill,
  onInspectProduct,
}: WarrantyTrackerViewProps) {
  const { products } = useBillBox();
  const [filter, setFilter] = useState<'all' | WarrantyHealth>('all');
  const [page, setPage] = useState(1);

  const enriched = useMemo(() => {
    return products
      .map((product) => ({
        product,
        warranty: getWarrantyDetails(product),
      }))
      .sort((a, b) => a.warranty.remainingDays - b.warranty.remainingDays);
  }, [products]);

  const counts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    for (const item of enriched) {
      if (item.warranty.health === 'active') active += 1;
      else if (item.warranty.health === 'expiring_soon') expiring += 1;
      else expired += 1;
    }
    return { active, expiring, expired };
  }, [enriched]);

  const visible = useMemo(() => {
    if (filter === 'all') return enriched;
    return enriched.filter((item) => item.warranty.health === filter);
  }, [enriched, filter]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedVisible = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Warranty Tracker
          </h1>
          <p className="text-xs text-slate-500">
            Live warranty expiry dates and remaining days calculated from purchase dates.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddBill}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Receipt
        </button>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Active (&gt; 30d)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {counts.active}
            </p>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Expiring (&le; 30d)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-0.5">
              {counts.expiring}
            </p>
          </div>
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Expired</p>
            <p className="text-lg font-bold font-mono tabular-nums text-red-700 mt-0.5">
              {counts.expired}
            </p>
          </div>
          <ShieldX className="w-4 h-4 text-red-600 shrink-0" />
        </div>
      </div>

      {/* Filter Segmented Control */}
      <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'all', label: `All (${enriched.length})` },
            { id: 'active', label: `Active (${counts.active})` },
            { id: 'expiring_soon', label: `Expiring Soon (${counts.expiring})` },
            { id: 'expired', label: `Expired (${counts.expired})` },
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

      {/* Warranty Table or Empty State */}
      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <ShieldCheck className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            {enriched.length === 0 ? 'No warranties to track' : 'No warranties match this filter'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
            {enriched.length === 0
              ? 'Add a purchase receipt with a warranty duration to automatically track expiry dates.'
              : 'Select another status tab to review your remaining product warranties.'}
          </p>
          {enriched.length === 0 && (
            <button
              type="button"
              onClick={onAddBill}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Add Your First Bill
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-3">Purchase Date</th>
                  <th className="py-2.5 px-3">Expiry Date</th>
                  <th className="py-2.5 px-3 text-right">Days Remaining</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedVisible.map(({ product, warranty }) => {
                  const statusTone =
                    warranty.health === 'active'
                      ? 'text-emerald-700'
                      : warranty.health === 'expiring_soon'
                      ? 'text-amber-700'
                      : 'text-red-700';

                  const StatusIcon =
                    warranty.health === 'active'
                      ? CheckCircle2
                      : warranty.health === 'expiring_soon'
                      ? ShieldAlert
                      : ShieldX;

                  const durationText =
                    product.warrantyUnit === 'years'
                      ? `${product.warrantyDuration}y`
                      : `${product.warrantyMonths}m`;

                  return (
                    <tr
                      key={product.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <CategoryVisual category={product.category} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[210px]">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {product.brand} · {durationText}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatReadableDate(product.purchaseDate)}
                      </td>

                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {product.warrantyMonths > 0
                          ? formatReadableDate(warranty.expiryDate)
                          : '—'}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {product.warrantyMonths === 0 ? (
                          <span className="text-slate-400">N/A</span>
                        ) : warranty.remainingDays < 0 ? (
                          <span className="text-red-700">
                            Expired ({Math.abs(warranty.remainingDays)}d ago)
                          </span>
                        ) : (
                          <span className={statusTone}>
                            {warranty.remainingDays} days
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${statusTone}`}
                        >
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          {warranty.label}
                        </span>
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectProduct(product)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-md transition-colors cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          Open Receipt
                        </button>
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
            Page {safePage} of {totalPages} ({visible.length} warranties)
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
    </div>
  );
}
