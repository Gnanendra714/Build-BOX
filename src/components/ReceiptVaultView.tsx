import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Edit3,
  Eye,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import {
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductRecord,
  WarrantyHealth,
} from '../types/billbox';
import {
  formatCurrency,
  formatReadableDate,
  getWarrantyDetails,
} from '../utils/dates';
import { CategoryVisual } from './CategoryVisual';

interface ReceiptVaultViewProps {
  onAddBill: () => void;
  onEditProduct: (product: ProductRecord) => void;
  onInspectProduct: (product: ProductRecord) => void;
}

const PAGE_SIZE = 20;

export function ReceiptVaultView({
  onAddBill,
  onEditProduct,
  onInspectProduct,
}: ReceiptVaultViewProps) {
  const { products, currency, deleteProduct } = useBillBox();
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [warrantyFilter, setWarrantyFilter] = useState<'all' | WarrantyHealth>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);

  const [pendingDelete, setPendingDelete] = useState<ProductRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteInFlightRef = useRef(false);

  const filteredProducts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      const w = getWarrantyDetails(p);
      if (warrantyFilter !== 'all' && w.health !== warrantyFilter) return false;
      if (q) {
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? b.purchaseDate.localeCompare(a.purchaseDate)
        : a.purchaseDate.localeCompare(b.purchaseDate)
    );
  }, [products, searchText, categoryFilter, warrantyFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedProducts = useMemo(
    () => filteredProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredProducts, safePage]
  );

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleteInFlightRef.current) return;
    deleteInFlightRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProduct(pendingDelete);
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      deleteInFlightRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Digital Receipt Vault
          </h1>
          <p className="text-xs text-slate-500">
            Search, filter, and preview purchase invoices and warranty records.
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

      {/* Compact Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              setPage(1);
            }}
            placeholder="Search by product name or brand..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as 'all' | ProductCategory);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20"
          >
            <option value="all">All Categories</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'));
              setPage(1);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            {sortOrder === 'newest' ? 'Date: Newest' : 'Date: Oldest'}
          </button>

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'expiring_soon', label: 'Expiring' },
                { id: 'expired', label: 'Expired' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setWarrantyFilter(tab.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  warrantyFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Vault Table / Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            {products.length === 0 ? 'No receipts added yet' : 'No matching receipts found'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
            {products.length === 0
              ? 'Add your first product receipt to archive your bill and track warranty expiration.'
              : 'Adjust your search term, category filter, or warranty status filter.'}
          </p>
          {products.length === 0 && (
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
        <>
          {/* Compact Desktop / Tablet Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Seller</th>
                    <th className="py-2.5 px-3">Purchase Date</th>
                    <th className="py-2.5 px-3 text-right">Price</th>
                    <th className="py-2.5 px-3">Warranty</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {pagedProducts.map((product) => {
                    const w = getWarrantyDetails(product);
                    return (
                      <tr
                        key={product.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <CategoryVisual category={product.category} size="sm" />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate max-w-[200px]">
                                {product.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {product.brand}
                                {product.receiptFileName
                                  ? ` · ${product.receiptFileName}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {product.category}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 truncate max-w-[130px]">
                          {product.shopName || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatReadableDate(product.purchaseDate)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatCurrency(product.price, currency)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              w.health === 'active'
                                ? 'text-emerald-700'
                                : w.health === 'expiring_soon'
                                ? 'text-amber-700'
                                : 'text-red-700'
                            }`}
                          >
                            {w.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onInspectProduct(product)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-md transition-colors cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditProduct(product)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              aria-label={`Edit ${product.name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(product)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              aria-label={`Delete ${product.name}`}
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

          {/* Compact Mobile Cards */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {pagedProducts.map((product) => {
              const w = getWarrantyDetails(product);
              return (
                <article
                  key={product.id}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryVisual category={product.category} size="sm" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {product.brand} · {formatReadableDate(product.purchaseDate)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {formatCurrency(product.price, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span
                      className={`font-semibold ${
                        w.health === 'active'
                          ? 'text-emerald-700'
                          : w.health === 'expiring_soon'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {w.label}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-violet-700 bg-violet-50 rounded-md"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditProduct(product)}
                        className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
                        aria-label={`Edit ${product.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(product)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                        aria-label={`Delete ${product.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span>
                Page {safePage} of {totalPages} ({filteredProducts.length} receipts)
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
        </>
      )}

      {/* Delete Confirmation Dialog */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete product"
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Delete product permanently?
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                This will remove the product, warranty information, and uploaded bill. This cannot be undone.
              </p>
              {deleteError && (
                <p className="mt-2 p-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                  {deleteError}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
