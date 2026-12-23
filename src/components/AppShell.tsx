import { useEffect, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CreditCard,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import {
  ActiveNavSection,
  CreditCardRecord,
  EmiRecord,
  ProductRecord,
  SmartNotification,
} from '../types/billbox';
import { isSafeAssetUrl } from '../utils/dates';
import { subscribeForegroundPushMessages } from '../utils/pushNotifications';
import { BrandMark } from './BrandMark';
import { CreditCardDetailDrawer } from './CreditCardDetailDrawer';
import { CreditCardFormModal } from './CreditCardFormModal';
import { CreditCardManagerView } from './CreditCardManagerView';
import { DashboardView } from './DashboardView';
import { EmiDetailDrawer } from './EmiDetailDrawer';
import { EmiFormModal } from './EmiFormModal';
import { EmiManagerView } from './EmiManagerView';
import { GlobalSearchModal } from './GlobalSearchModal';
import { NotificationsView } from './NotificationsView';
import { PaymentCalendarView } from './PaymentCalendarView';
import { PaymentDashboardView } from './PaymentDashboardView';
import { ProductDetailDrawer } from './ProductDetailDrawer';
import { ProductFormModal } from './ProductFormModal';
import { ReceiptVaultView } from './ReceiptVaultView';
import { SettingsView } from './SettingsView';
import { WarrantyTrackerView } from './WarrantyTrackerView';

const NAV_ITEMS: {
  id: ActiveNavSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'vault', label: 'Receipt Vault', icon: FileText },
  { id: 'warranties', label: 'Warranty Tracker', icon: ShieldCheck },
  { id: 'payments', label: 'Payment Dashboard', icon: Wallet },
  { id: 'emis', label: 'EMI Manager', icon: Landmark },
  { id: 'cards', label: 'Credit Cards', icon: CreditCard },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const {
    user,
    profile,
    products,
    emis,
    creditCards,
    unreadCount,
    signOutUser,
  } = useBillBox();

  const [activeSection, setActiveSection] = useState<ActiveNavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [inspectingProduct, setInspectingProduct] = useState<ProductRecord | null>(null);

  const [emiModalOpen, setEmiModalOpen] = useState(false);
  const [editingEmi, setEditingEmi] = useState<EmiRecord | null>(null);
  const [inspectingEmiId, setInspectingEmiId] = useState<string | null>(null);

  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardRecord | null>(null);
  const [inspectingCardId, setInspectingCardId] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!profile?.pushRemindersEnabled) return;
    let active = true;
    let unsub = () => {};
    subscribeForegroundPushMessages((payload) => {
      if (active) setToastMsg(payload);
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      active = false;
      unsub();
    };
  }, [profile?.pushRemindersEnabled]);

  const currentNavLabel =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Dashboard';

  const openAddBill = () => {
    setEditingProduct(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: ProductRecord) => {
    setInspectingProduct(null);
    setEditingProduct(product);
    setProductModalOpen(true);
  };

  const openAddEmi = () => {
    setEditingEmi(null);
    setEmiModalOpen(true);
  };

  const openEditEmi = (emi: EmiRecord) => {
    setEditingEmi(emi);
    setEmiModalOpen(true);
  };

  const openAddCard = () => {
    setEditingCard(null);
    setCardModalOpen(true);
  };

  const openEditCard = (card: CreditCardRecord) => {
    setEditingCard(card);
    setCardModalOpen(true);
  };

  const handleNavigate = (section: ActiveNavSection) => {
    setActiveSection(section);
    setMobileNavOpen(false);
  };

  const handleOpenRelatedRecord = (notification: SmartNotification) => {
    handleNavigate(notification.targetSection);
    if (notification.targetSection === 'warranties') {
      const match = products.find((p) => p.id === notification.targetId);
      if (match) setInspectingProduct(match);
    } else if (notification.targetSection === 'emis') {
      setInspectingEmiId(notification.targetId);
    } else if (notification.targetSection === 'cards') {
      setInspectingCardId(notification.targetId);
    }
  };

  const inspectingEmi = inspectingEmiId
    ? emis.find((e) => e.id === inspectingEmiId) || null
    : null;
  const inspectingCard = inspectingCardId
    ? creditCards.find((c) => c.id === inspectingCardId) || null
    : null;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          <BrandMark className="w-7 h-7" />
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Bill Box
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-violet-300' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>

              {item.id === 'notifications' && unreadCount > 0 && (
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'bg-violet-100 text-violet-800'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {user?.photoURL && isSafeAssetUrl(user.photoURL) ? (
              <img
                src={user.photoURL}
                alt={profile?.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-violet-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {(profile?.displayName || user?.email || 'B')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {profile?.displayName || user?.displayName || 'Household Vault'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {profile?.email || user?.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOutUser}
            title="Sign Out"
            aria-label="Sign Out"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <aside className="hidden lg:block w-56 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-[2px] flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-64 max-w-[85vw] h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-5 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-semibold text-slate-900">Bill Box</span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Open global search"
            >
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">Search...</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-slate-400 ml-0.5">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('notifications')}
              className="relative p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="View notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-3.5 px-1 rounded-full bg-violet-700 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openAddBill}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Bill</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 max-w-7xl w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigate}
              onAddBill={openAddBill}
              onInspectProduct={(p) => setInspectingProduct(p)}
            />
          )}

          {activeSection === 'vault' && (
            <ReceiptVaultView
              onAddBill={openAddBill}
              onEditProduct={openEditProduct}
              onInspectProduct={(p) => setInspectingProduct(p)}
            />
          )}

          {activeSection === 'warranties' && (
            <WarrantyTrackerView
              onAddBill={openAddBill}
              onInspectProduct={(p) => setInspectingProduct(p)}
            />
          )}

          {activeSection === 'payments' && (
            <PaymentDashboardView
              onNavigate={handleNavigate}
              onAddEmi={openAddEmi}
              onAddCard={openAddCard}
            />
          )}

          {activeSection === 'emis' && (
            <EmiManagerView onAddEmi={openAddEmi} onEditEmi={openEditEmi} />
          )}

          {activeSection === 'cards' && (
            <CreditCardManagerView onAddCard={openAddCard} onEditCard={openEditCard} />
          )}

          {activeSection === 'calendar' && <PaymentCalendarView />}

          {activeSection === 'notifications' && (
            <NotificationsView
              onNavigate={handleNavigate}
              onOpenRelatedRecord={handleOpenRelatedRecord}
            />
          )}

          {activeSection === 'settings' && <SettingsView />}
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={handleNavigate}
        onSelectProduct={(p) => setInspectingProduct(p)}
        onSelectEmi={(emi) => openEditEmi(emi)}
        onSelectCard={(card) => openEditCard(card)}
      />

      <ProductFormModal
        open={productModalOpen}
        editingProduct={editingProduct}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
        }}
      />

      <ProductDetailDrawer
        product={inspectingProduct}
        onClose={() => setInspectingProduct(null)}
        onEdit={openEditProduct}
      />

      <EmiFormModal
        open={emiModalOpen}
        editingEmi={editingEmi}
        onClose={() => {
          setEmiModalOpen(false);
          setEditingEmi(null);
        }}
      />

      <CreditCardFormModal
        open={cardModalOpen}
        editingCard={editingCard}
        onClose={() => {
          setCardModalOpen(false);
          setEditingCard(null);
        }}
      />

      <EmiDetailDrawer
        emi={inspectingEmi}
        onClose={() => setInspectingEmiId(null)}
        onEdit={(emi) => {
          setInspectingEmiId(null);
          openEditEmi(emi);
        }}
      />

      <CreditCardDetailDrawer
        card={inspectingCard}
        onClose={() => setInspectingCardId(null)}
        onEdit={(card) => {
          setInspectingCardId(null);
          openEditCard(card);
        }}
      />

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm bg-slate-900 text-white border border-slate-700 rounded-xl shadow-xl p-3.5 flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{toastMsg.title}</p>
            {toastMsg.body && (
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">
                {toastMsg.body}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="p-1 text-slate-400 hover:text-white shrink-0"
            aria-label="Dismiss alert"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
