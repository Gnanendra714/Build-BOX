import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CreditCard,
  FileText,
  Landmark,
  Package,
  Search,
  X,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { ActiveNavSection, CreditCardRecord, EmiRecord, ProductRecord } from '../types/billbox';
import { formatCurrency, formatReadableDate, getWarrantyDetails } from '../utils/dates';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: ActiveNavSection) => void;
  onSelectProduct: (product: ProductRecord) => void;
  onSelectEmi: (emi: EmiRecord) => void;
  onSelectCard: (card: CreditCardRecord) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  onNavigate,
  onSelectProduct,
  onSelectEmi,
  onSelectCard,
}: GlobalSearchModalProps) {
  const { products, emis, creditCards, currency } = useBillBox();
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQueryText('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const trimmed = queryText.trim().toLowerCase();

  const results = useMemo(() => {
    if (!trimmed) {
      return {
        products: products.slice(0, 4),
        receipts: products.filter((p) => p.receiptFileName || p.shopName).slice(0, 3),
        emis: emis.slice(0, 3),
        cards: creditCards.slice(0, 3),
      };
    }

    const matchedProducts = products.filter(
      (p) =>
        p.name.toLowerCase().includes(trimmed) ||
        p.brand.toLowerCase().includes(trimmed) ||
        (p.model && p.model.toLowerCase().includes(trimmed)) ||
        p.category.toLowerCase().includes(trimmed) ||
        p.description.toLowerCase().includes(trimmed)
    );

    const matchedReceipts = products.filter(
      (p) =>
        (p.receiptFileName && p.receiptFileName.toLowerCase().includes(trimmed)) ||
        (p.shopName && p.shopName.toLowerCase().includes(trimmed)) ||
        (p.notes && p.notes.toLowerCase().includes(trimmed))
    );

    const matchedEmis = emis.filter(
      (e) =>
        e.loanName.toLowerCase().includes(trimmed) ||
        e.lenderName.toLowerCase().includes(trimmed) ||
        e.notes.toLowerCase().includes(trimmed)
    );

    const matchedCards = creditCards.filter(
      (c) =>
        c.bankName.toLowerCase().includes(trimmed) ||
        c.nickname.toLowerCase().includes(trimmed) ||
        c.lastFour.includes(trimmed) ||
        c.notes.toLowerCase().includes(trimmed)
    );

    return {
      products: matchedProducts,
      receipts: matchedReceipts,
      emis: matchedEmis,
      cards: matchedCards,
    };
  }, [trimmed, products, emis, creditCards]);

  if (!open) return null;

  const totalMatches =
    results.products.length +
    results.receipts.length +
    results.emis.length +
    results.cards.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-start justify-center p-4 pt-16 sm:pt-24"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search products, brands, receipts, EMIs, or cards (last 4 digits)..."
            className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
          {totalMatches === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-slate-900 mb-1">
                No matching records found
              </p>
              <p className="text-xs text-slate-500">
                Try searching by product name, brand, shop, lender, or card digits.
              </p>
            </div>
          ) : (
            <>
              {results.products.length > 0 && (
                <div className="p-3">
                  <p className="px-3 py-1.5 text-xs font-semibold text-slate-500">
                    Products &amp; Brands ({results.products.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.products.map((product) => {
                      const warranty = getWarrantyDetails(product);
                      return (
                        <button
                          key={`p-${product.id}`}
                          type="button"
                          onClick={() => {
                            onSelectProduct(product);
                            onClose();
                          }}
                          className="w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Package className="w-4 h-4 text-violet-700 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {product.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {product.brand} · {product.category} · {warranty.label}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                            {formatCurrency(product.price, currency)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.receipts.length > 0 && (
                <div className="p-3">
                  <p className="px-3 py-1.5 text-xs font-semibold text-slate-500">
                    Receipts &amp; Stores ({results.receipts.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.receipts.map((product) => (
                      <button
                        key={`r-${product.id}`}
                        type="button"
                        onClick={() => {
                          onSelectProduct(product);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="w-4 h-4 text-slate-700 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {product.receiptFileName || `${product.name} Receipt`}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {product.shopName || 'Store not specified'} ·{' '}
                              {formatReadableDate(product.purchaseDate)}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs text-violet-700 font-medium shrink-0">
                          View
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.emis.length > 0 && (
                <div className="p-3">
                  <p className="px-3 py-1.5 text-xs font-semibold text-slate-500">
                    EMI Schedules ({results.emis.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.emis.map((emi) => (
                      <button
                        key={`e-${emi.id}`}
                        type="button"
                        onClick={() => {
                          onSelectEmi(emi);
                          onNavigate('emis');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Landmark className="w-4 h-4 text-emerald-700 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {emi.loanName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {emi.lenderName} · {emi.paidInstalments}/{emi.totalInstalments} paid
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                          {formatCurrency(emi.monthlyAmount, currency)}/mo
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.cards.length > 0 && (
                <div className="p-3">
                  <p className="px-3 py-1.5 text-xs font-semibold text-slate-500">
                    Credit Cards ({results.cards.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.cards.map((card) => (
                      <button
                        key={`c-${card.id}`}
                        type="button"
                        onClick={() => {
                          onSelectCard(card);
                          onNavigate('cards');
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CreditCard className="w-4 h-4 text-slate-900 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {card.nickname} · •••• {card.lastFour}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {card.bankName} · Due day {card.dueDay}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                          {formatCurrency(card.outstandingAmount, currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
