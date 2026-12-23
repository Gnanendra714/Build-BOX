import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Clock,
  Info,
  Settings,
  Trash2,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import {
  ActiveNavSection,
  NotificationCategory,
  SmartNotification,
} from '../types/billbox';
import { formatReadableDate } from '../utils/dates';

interface NotificationsViewProps {
  onNavigate: (section: ActiveNavSection) => void;
  onOpenRelatedRecord?: (notification: SmartNotification) => void;
}

const PAGE_SIZE = 20;

export function NotificationsView({
  onNavigate,
  onOpenRelatedRecord,
}: NotificationsViewProps) {
  const {
    notifications,
    unreadCount,
    profile,
    dateFormat,
    setNotificationRead,
    deleteNotification,
    markAllNotificationsRead,
  } = useBillBox();

  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === 'unread' && n.read) return false;
      if (readFilter === 'read' && !n.read) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      return true;
    });
  }, [notifications, readFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const handleToggleRead = async (id: string, currentRead: boolean) => {
    setBusyId(id);
    setActionError(null);
    try {
      await setNotificationRead(id, !currentRead);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: SmartNotification) => {
    setBusyId(item.id);
    setActionError(null);
    try {
      await deleteNotification(item);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    setActionError(null);
    try {
      await markAllNotificationsRead();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update notifications.');
    } finally {
      setMarkingAll(false);
    }
  };

  const categoryLabel = (cat: NotificationCategory) => {
    if (cat === 'warranty') return 'Warranty';
    if (cat === 'emi') return 'EMI';
    return 'Credit Card';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Smart Notification Center
          </h1>
          <p className="text-xs text-slate-500">
            Reminders for active warranties, EMIs, and credit cards in{' '}
            <span className="font-mono text-slate-700">
              {profile?.timezone || 'Asia/Kolkata'}
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            Preferences
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              {markingAll ? 'Updating...' : `Mark All Read (${unreadCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Compact Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg max-w-full overflow-x-auto">
          {(
            [
              { id: 'all', label: `All (${notifications.length})` },
              { id: 'unread', label: `Unread (${unreadCount})` },
              { id: 'read', label: `Read (${notifications.length - unreadCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setReadFilter(tab.id);
                setPage(1);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                readFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as 'all' | NotificationCategory);
            setPage(1);
          }}
          aria-label="Filter notifications by category"
          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
        >
          <option value="all">All Categories</option>
          <option value="warranty">Warranty Reminders</option>
          <option value="emi">EMI Reminders</option>
          <option value="credit_card">Credit Card Reminders</option>
        </select>
      </div>

      {actionError && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {actionError}
        </div>
      )}

      {/* Notifications List */}
      {paged.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Bell className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            {notifications.length === 0
              ? 'No active notifications'
              : 'No notifications match this filter'}
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {notifications.length === 0
              ? 'Reminders appear automatically based on your registered warranties, EMIs, credit cards, and notification preferences.'
              : 'Switch tabs or category filters to review other notifications.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {paged.map((item) => {
            const Icon =
              item.severity === 'critical'
                ? AlertTriangle
                : item.severity === 'warning'
                ? Clock
                : Info;
            const toneClass =
              item.severity === 'critical'
                ? 'text-red-600 bg-red-50'
                : item.severity === 'warning'
                ? 'text-amber-600 bg-amber-50'
                : 'text-violet-700 bg-violet-50';

            return (
              <div
                key={item.id}
                className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  item.read ? 'bg-slate-50/50 opacity-75' : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${toneClass}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <h3 className="font-semibold text-slate-900">{item.title}</h3>
                      <span className="text-[11px] font-medium text-slate-500">
                        · {categoryLabel(item.category)}
                      </span>
                      {!item.read && (
                        <span className="text-[11px] font-semibold text-violet-700">
                          · Unread
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {item.message}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                      {item.relatedName} · Date {formatReadableDate(item.dueDate, dateFormat)}
                      {item.deliveryStatus ? ` · Delivery: ${item.deliveryStatus}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRelatedRecord
                        ? onOpenRelatedRecord(item)
                        : onNavigate(item.targetSection)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Open
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleToggleRead(item.id, item.read)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    {item.read ? 'Unread' : 'Read'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleDelete(item)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50 cursor-pointer"
                    aria-label={`Delete notification ${item.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <span>
            Page {safePage} of {totalPages} ({filtered.length} notifications)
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
