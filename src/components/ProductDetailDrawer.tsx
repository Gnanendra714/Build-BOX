import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  ShieldAlert,
  ShieldX,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { ProductRecord } from '../types/billbox';
import {
  formatCurrency,
  formatFileSize,
  formatReadableDate,
  getWarrantyDetails,
  isSafeAssetUrl,
} from '../utils/dates';
import { getLocalReceiptBlob } from '../utils/receiptStorage';
import { CategoryVisual } from './CategoryVisual';

interface ProductDetailDrawerProps {
  product: ProductRecord | null;
  onClose: () => void;
  onEdit: (product: ProductRecord) => void;
}

export function ProductDetailDrawer({
  product,
  onClose,
  onEdit,
}: ProductDetailDrawerProps) {
  const { currency, dateFormat, deleteProduct, refreshReceiptUrl } = useBillBox();
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteInFlightRef = useRef(false);

  useEffect(() => {
    setZoom(1);
    setConfirmDelete(false);
    setDeleteError(null);
    setReceiptError(null);
    let activeObjectUrl: string | null = null;
    let cancelled = false;

    async function loadPreview() {
      if (!product) {
        setResolvedUrl(null);
        return;
      }
      if (product.receiptStoragePath) {
        setLoadingReceipt(true);
        try {
          const signed = await refreshReceiptUrl(product.receiptStoragePath);
          if (!cancelled && signed && isSafeAssetUrl(signed)) {
            setResolvedUrl(signed);
            setLoadingReceipt(false);
            return;
          }
        } catch (error) {
          if (!cancelled) {
            setReceiptError(
              error instanceof Error
                ? error.message
                : 'Unable to load the receipt from cloud storage.',
            );
          }
        }
        setLoadingReceipt(false);
      }
      if (product.receiptUrl && isSafeAssetUrl(product.receiptUrl)) {
        setResolvedUrl(product.receiptUrl);
        return;
      }
      if (product.receiptLocalId) {
        setLoadingReceipt(true);
        const blob = await getLocalReceiptBlob(product.receiptLocalId);
        if (!cancelled && blob) {
          activeObjectUrl = URL.createObjectURL(blob);
          setResolvedUrl(activeObjectUrl);
        } else if (!cancelled) {
          setResolvedUrl(null);
        }
        setLoadingReceipt(false);
        return;
      }
      setResolvedUrl(null);
    }

    loadPreview();
    return () => {
      cancelled = true;
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    };
  }, [product, refreshReceiptUrl]);

  if (!product) return null;

  const warranty = getWarrantyDetails(product);
  const isPdf =
    product.receiptMimeType === 'application/pdf' ||
    product.receiptFileName.toLowerCase().endsWith('.pdf');

  const durationLabel =
    product.warrantyUnit === 'years'
      ? `${product.warrantyDuration} ${product.warrantyDuration === 1 ? 'year' : 'years'}`
      : `${product.warrantyMonths} ${product.warrantyMonths === 1 ? 'month' : 'months'}`;

  const handleDelete = async () => {
    if (deleteInFlightRef.current) return;
    deleteInFlightRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProduct(product);
      onClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      deleteInFlightRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex justify-end"
      onClick={() => {
        if (!deleting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${product.name} receipt preview`}
    >
      <div
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CategoryVisual category={product.category} size="sm" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {product.name}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {product.brand}
                {product.model ? ` · ${product.model}` : ''} · {product.category}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={deleting}
              onClick={() => onEdit(product)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {deleteError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {deleteError}
            </div>
          )}

          {/* Compact Warranty Strip */}
          <div
            className={`px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-3 ${
              warranty.health === 'active'
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : warranty.health === 'expiring_soon'
                ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                : 'bg-red-50/70 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {warranty.health === 'active' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : warranty.health === 'expiring_soon' ? (
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <ShieldX className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold">{warranty.label}</p>
                <p className="text-[11px] opacity-85 truncate">
                  {product.warrantyMonths === 0
                    ? 'No warranty coverage'
                    : warranty.remainingDays < 0
                    ? `Expired ${Math.abs(warranty.remainingDays)} days ago (${formatReadableDate(warranty.expiryDate, dateFormat)})`
                    : warranty.remainingDays === 0
                    ? `Expires today (${formatReadableDate(warranty.expiryDate, dateFormat)})`
                    : `${warranty.remainingDays} days left · Expires ${formatReadableDate(warranty.expiryDate, dateFormat)}`}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold font-mono tabular-nums shrink-0">
              {durationLabel}
            </span>
          </div>

          {/* Metadata Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Purchase Date</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatReadableDate(product.purchaseDate, dateFormat)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Price</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatCurrency(product.price, currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Warranty Start</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatReadableDate(product.warrantyStartDate || product.purchaseDate, dateFormat)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Expiry Date</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {product.warrantyMonths > 0 ? formatReadableDate(warranty.expiryDate, dateFormat) : '—'}
              </p>
            </div>
          </div>

          {product.notes && (
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-1">Notes</p>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {product.notes}
              </p>
            </div>
          )}

          {/* Original Bill Preview */}
          <div className="space-y-2">
            {receiptError && (
              <p className="text-xs text-red-700" role="alert">
                {receiptError}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-900">
                  Original Purchase Bill
                </h3>
                {product.receiptFileName && (
                  <p className="text-[11px] text-slate-500 truncate">
                    {product.receiptFileName} · {formatFileSize(product.receiptSizeBytes)}
                    {!product.receiptUrl && product.receiptLocalId
                      ? ' · Saved locally on this browser'
                      : ''}
                  </p>
                )}
              </div>

              {resolvedUrl && (
                <div className="flex items-center gap-1 shrink-0">
                  {!isPdf && (
                    <>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                        className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                        aria-label="Zoom out receipt"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                        className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                        aria-label="Zoom in receipt"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <a
                    href={resolvedUrl}
                    download={product.receiptFileName || 'receipt'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl bg-slate-50 overflow-hidden min-h-[260px] flex items-center justify-center">
              {loadingReceipt ? (
                <p className="text-xs text-slate-500">Loading receipt preview...</p>
              ) : resolvedUrl && isSafeAssetUrl(resolvedUrl) ? (
                isPdf ? (
                  <iframe
                    src={resolvedUrl}
                    title={`Receipt PDF for ${product.name}`}
                    className="w-full h-[440px] border-0"
                  />
                ) : (
                  <div className="w-full max-h-[460px] overflow-auto p-3 flex items-center justify-center">
                    <img
                      src={resolvedUrl}
                      alt={`Receipt for ${product.name}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                      className="max-w-full rounded-md shadow-sm transition-transform duration-150"
                    />
                  </div>
                )
              ) : (
                <div className="p-6 text-center">
                  <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    {product.receiptFileName
                      ? 'Receipt preview unavailable on this device (upload again to sync to cloud)'
                      : 'No bill file attached to this record'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onEdit(product)}
                    className="px-3 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-md transition-colors"
                  >
                    Upload Bill File
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Delete Confirmation */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          {confirmDelete ? (
            <div className="flex items-center justify-between w-full gap-3">
              <p className="text-xs font-medium text-red-700">
                Delete product permanently? This will remove the product, warranty information, and uploaded bill. This cannot be undone.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md disabled:opacity-60 cursor-pointer"
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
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
                Delete Product
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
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
