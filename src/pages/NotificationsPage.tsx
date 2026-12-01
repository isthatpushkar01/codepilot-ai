import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';

type CategoryFilter = 'all' | 'security' | 'refactor' | 'pipeline' | 'system';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead } = useWorkspace();
  const { addToast } = useToast();
  const [filter, setFilter] = useState<CategoryFilter>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((n) => n.category === filter);
  }, [notifications, filter]);

  const iconForCategory = (cat: string) => {
    switch (cat) {
      case 'security':
        return { name: 'shield_with_heart', tone: 'bg-error/15 text-error' };
      case 'refactor':
        return { name: 'auto_fix_high', tone: 'bg-primary/15 text-primary' };
      case 'pipeline':
        return { name: 'deployed_code', tone: 'bg-secondary/15 text-secondary' };
      default:
        return { name: 'notifications', tone: 'bg-tertiary/15 text-tertiary' };
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-code text-on-surface-variant mb-1">
            Event Stream &amp; Security Alerts · {unreadCount} Unread
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Notifications Center
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Track repository imports, AST indexing completions, security findings, and refactoring verification results.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            markAllNotificationsRead();
            addToast({
              title: 'All Notifications Marked Read',
              description: 'Notification badge cleared across workspace.',
              variant: 'success',
            });
          }}
          disabled={unreadCount === 0}
          className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm disabled:opacity-50 self-start sm:self-auto whitespace-nowrap"
        >
          Mark All Read
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'security', 'refactor', 'pipeline', 'system'] as CategoryFilter[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono-code capitalize transition-colors ${
              filter === cat
                ? 'bg-primary text-on-primary font-semibold'
                : 'bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 divide-y divide-outline-variant/30 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Icon name="notifications_none" className="text-[34px] text-on-surface-variant mx-auto" />
            <div className="font-geist text-base font-semibold text-on-surface">
              No notifications in this category
            </div>
            <p className="text-xs text-on-surface-variant">
              Trigger an AST scan, upload a ZIP repository, or run the multi-agent pipeline to generate activity events.
            </p>
          </div>
        ) : (
          filtered.map((n) => {
            const ic = iconForCategory(n.category);
            return (
              <div
                key={n.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  n.read ? 'opacity-75' : 'bg-primary/5'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ic.tone}`}>
                    <Icon name={ic.name} className="text-[20px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-geist text-sm font-semibold text-on-surface">
                        {n.title}
                      </span>
                      {!n.read && (
                        <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[10px] font-bold">
                          NEW
                        </span>
                      )}
                      <span className="font-mono-code text-[11px] text-on-surface-variant">
                        · {n.time}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">{n.detail}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface-variant"
                    >
                      Mark Read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id);
                      navigate(n.route || '/overview');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-xs font-mono-code font-semibold whitespace-nowrap"
                  >
                    Open →
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
