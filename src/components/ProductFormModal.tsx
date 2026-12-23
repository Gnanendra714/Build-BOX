import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProductInput, useBillBox } from '../context/BillBoxContext';
import {
  FIELD_LIMITS,
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductRecord,
  WarrantyUnit,
} from '../types/billbox';
import {
  addMonthsToIsoDate,
  formatFileSize,
  formatReadableDate,
  getTodayIso,
  isValidIsoCalendarDate,
} from '../utils/dates';
import { validateReceiptFile } from '../utils/receiptStorage';

interface ProductFormModalProps {
  open: boolean;
  editingProduct: ProductRecord | null;
  onClose: () => void;
  onSaved?: (saved: ProductRecord) => void;
}

export function ProductFormModal({
  open,
  editingProduct,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const { saveProduct, dateFormat } = useBillBox();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Electronics');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayIso());
  const [warrantyStartDate, setWarrantyStartDate] = useState(getTodayIso());
  const [price, setPrice] = useState('');
  const [shopName, setShopName] = useState('');
  const [warrantyDuration, setWarrantyDuration] = useState('12');
  const [warrantyUnit, setWarrantyUnit] = useState<WarrantyUnit>('months');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [clearExistingReceipt, setClearExistingReceipt] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadProgress(null);
    setReceiptFile(null);
    setClearExistingReceipt(false);

    if (editingProduct) {
      setName(editingProduct.name);
      setCategory(editingProduct.category);
      setBrand(editingProduct.brand);
      setModel(editingProduct.model || '');
      setPurchaseDate(editingProduct.purchaseDate);
      setWarrantyStartDate(editingProduct.warrantyStartDate || editingProduct.purchaseDate);
      setPrice(String(editingProduct.price));
      setShopName(editingProduct.shopName);
      setWarrantyDuration(
        String(
          typeof editingProduct.warrantyDuration === 'number'
            ? editingProduct.warrantyDuration
            : editingProduct.warrantyMonths
        )
      );
      setWarrantyUnit(editingProduct.warrantyUnit === 'years' ? 'years' : 'months');
      setDescription(editingProduct.description);
      setNotes(editingProduct.notes);
    } else {
      const today = getTodayIso();
      setName('');
      setCategory('Electronics');
      setBrand('');
      setModel('');
      setPurchaseDate(today);
      setWarrantyStartDate(today);
      setPrice('');
      setShopName('');
      setWarrantyDuration('1');
      setWarrantyUnit('years');
      setDescription('');
      setNotes('');
    }
  }, [open, editingProduct]);

  const computedExpiry = useMemo(() => {
    const raw = Math.max(0, Math.round(Number(warrantyDuration) || 0));
    const months = warrantyUnit === 'years' ? raw * 12 : raw;
    const baseDate = warrantyStartDate || purchaseDate;
    if (!isValidIsoCalendarDate(baseDate)) return 'Invalid date';
    if (months === 0) return 'No warranty coverage';
    return formatReadableDate(addMonthsToIsoDate(baseDate, months), dateFormat);
  }, [purchaseDate, warrantyStartDate, warrantyDuration, warrantyUnit, dateFormat]);

  if (!open) return null;

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    const err = validateReceiptFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setReceiptFile(file);
    setClearExistingReceipt(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!name.trim()) {
      setErrorMsg('Product name is required.');
      return;
    }
    if (!brand.trim()) {
      setErrorMsg('Brand name is required.');
      return;
    }
    if (!isValidIsoCalendarDate(purchaseDate)) {
      setErrorMsg('Please select a valid purchase calendar date.');
      return;
    }
    if (warrantyStartDate && !isValidIsoCalendarDate(warrantyStartDate)) {
      setErrorMsg('Please select a valid warranty start calendar date.');
      return;
    }
    const parsedPrice = Number(price || 0);
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setErrorMsg('Purchase price must be 0 or higher.');
      return;
    }
    const rawDuration = Math.round(Number(warrantyDuration || 0));
    const totalMonths = warrantyUnit === 'years' ? rawDuration * 12 : rawDuration;
    if (
      Number.isNaN(rawDuration) ||
      rawDuration < 0 ||
      totalMonths > FIELD_LIMITS.MAX_WARRANTY_MONTHS
    ) {
      setErrorMsg(
        `Warranty duration must not exceed ${FIELD_LIMITS.MAX_WARRANTY_MONTHS} months (50 years).`
      );
      return;
    }

    setSubmitting(true);
    if (receiptFile) {
      setUploadProgress(0);
    }

    try {
      const payload: ProductInput = {
        id: editingProduct?.id,
        name,
        category,
        brand,
        model,
        purchaseDate,
        warrantyStartDate: warrantyStartDate || purchaseDate,
        price: parsedPrice,
        shopName,
        warrantyDuration: rawDuration,
        warrantyUnit,
        description,
        notes,
        receiptFile,
        clearExistingReceipt,
        onUploadProgress: receiptFile ? (pct) => setUploadProgress(pct) : undefined,
      };
      const saved = await saveProduct(payload);
      setSuccessMsg(editingProduct ? 'Receipt updated.' : 'Receipt saved to vault.');
      onSaved?.(saved);
      setTimeout(() => {
        onClose();
      }, 280);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save receipt.');
      setUploadProgress(null);
    } finally {
      setSubmitting(false);
    }
  };

  const existingReceiptName =
    !clearExistingReceipt && editingProduct?.receiptFileName
      ? editingProduct.receiptFileName
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingProduct ? 'Edit Receipt' : 'Add New Receipt'}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl my-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingProduct ? 'Edit Receipt Record' : 'Add New Receipt'}
            </h2>
            <p className="text-xs text-slate-500">
              Save purchase details, bill file, and warranty coverage.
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

          {successMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {successMsg}
            </div>
          )}

          {/* Bill Uploader */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Bill Image or PDF (JPG, JPEG, PNG, PDF · max 25 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="hidden"
            />

            {receiptFile || existingReceiptName ? (
              <div className="p-3 rounded-lg border border-violet-200 bg-violet-50/50 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {receiptFile?.type === 'application/pdf' ||
                    existingReceiptName?.toLowerCase().endsWith('.pdf') ? (
                      <FileText className="w-4 h-4 text-violet-700 shrink-0" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-violet-700 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">
                        {receiptFile ? receiptFile.name : existingReceiptName}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {receiptFile
                          ? `${formatFileSize(receiptFile.size)} · Ready to upload`
                          : editingProduct?.receiptSizeBytes
                          ? formatFileSize(editingProduct.receiptSizeBytes)
                          : 'Attached bill'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setReceiptFile(null);
                        setClearExistingReceipt(true);
                      }}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      aria-label="Remove receipt file"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {uploadProgress !== null && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-violet-800 font-mono tabular-nums">
                      <span>Uploading receipt...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-violet-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${uploadProgress}%` }}
                        className="h-full bg-violet-700 transition-all duration-150"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3.5 px-4 border border-dashed border-slate-300 hover:border-violet-400 hover:bg-violet-50/30 rounded-lg flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-violet-700 shrink-0" />
                <span className="text-xs font-medium text-slate-800">
                  Upload JPG, JPEG, PNG, or PDF bill
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                id="prod-name"
                type="text"
                required
                maxLength={FIELD_LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. MacBook Air M3"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-brand" className="block text-xs font-semibold text-slate-700 mb-1">
                Brand *
              </label>
              <input
                id="prod-brand"
                type="text"
                required
                maxLength={FIELD_LIMITS.BRAND_MAX}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Apple, LG, Dyson"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-category" className="block text-xs font-semibold text-slate-700 mb-1">
                Product Category
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-shop" className="block text-xs font-semibold text-slate-700 mb-1">
                Shop or Seller Name
              </label>
              <input
                id="prod-shop"
                type="text"
                maxLength={FIELD_LIMITS.SHOP_MAX}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Amazon, Best Buy"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-model" className="block text-xs font-semibold text-slate-700 mb-1">
                Model / Serial (Optional)
              </label>
              <input
                id="prod-model"
                type="text"
                maxLength={FIELD_LIMITS.MODEL_MAX}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. MRXW3HN/A, OLED55C4"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-warranty-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Warranty Start Date
              </label>
              <input
                id="prod-warranty-start"
                type="date"
                value={warrantyStartDate}
                onChange={(e) => setWarrantyStartDate(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Date *
              </label>
              <input
                id="prod-date"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setPurchaseDate(next);
                  if (!editingProduct && (!warrantyStartDate || warrantyStartDate === purchaseDate)) {
                    setWarrantyStartDate(next);
                  }
                }}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Price
              </label>
              <input
                id="prod-price"
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
              />
            </div>

            <div>
              <label htmlFor="prod-warranty" className="block text-xs font-semibold text-slate-700 mb-1">
                Warranty Duration
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="prod-warranty"
                  type="number"
                  min="0"
                  max={warrantyUnit === 'years' ? 50 : FIELD_LIMITS.MAX_WARRANTY_MONTHS}
                  value={warrantyDuration}
                  onChange={(e) => setWarrantyDuration(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                />
                <select
                  aria-label="Warranty unit"
                  value={warrantyUnit}
                  onChange={(e) => setWarrantyUnit(e.target.value as WarrantyUnit)}
                  className="px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                >
                  <option value="months">Months</option>
                  <option value="years">Years</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col justify-end">
              <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Calculated Expiry Date</p>
                <p className="text-xs font-semibold font-mono tabular-nums text-slate-900">
                  {computedExpiry}
                </p>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="prod-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Additional Notes
            </label>
            <textarea
              id="prod-notes"
              rows={2}
              maxLength={FIELD_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Serial number, model info, or warranty claim notes..."
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600 resize-none"
            />
          </div>

          <div className="pt-2.5 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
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
              {submitting
                ? 'Saving...'
                : editingProduct
                ? 'Save Changes'
                : 'Save Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
