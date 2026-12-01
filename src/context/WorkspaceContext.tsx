import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

export interface WorkspaceRepo {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  language: string;
  langBadge: string;
  branch: string;
  commitSha: string;
  filesCount: number;
  astNodes: number;
  qualityScore: number;
  qualityDelta: string;
  issuesCount: number;
  status: 'Active' | 'Indexed' | 'Synced' | 'Attention';
  lastAnalyzed: string;
  description: string;
  sourceType: 'github' | 'zip' | 'sample';
}

export interface WorkspaceNotification {
  id: string;
  title: string;
  detail: string;
  category: 'security' | 'refactor' | 'pipeline' | 'system';
  read: boolean;
  time: string;
  route: string;
}

interface WorkspaceContextValue {
  repos: WorkspaceRepo[];
  activeRepo: WorkspaceRepo | null;
  setActiveRepo: (repo: WorkspaceRepo) => void;
  notifications: WorkspaceNotification[];
  unreadCount: number;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  refreshWorkspace: () => Promise<void>;
  loadingRepos: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const [repos, setRepos] = useState<WorkspaceRepo[]>([]);
  const [activeRepo, setActiveRepo] = useState<WorkspaceRepo | null>(null);
  const [notifications, setNotifications] = useState<WorkspaceNotification[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    if (!token || !user) return;
    setLoadingRepos(true);
    try {
      const [repoRes, notifRes] = await Promise.all([
        fetch('/api/repos', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (repoRes.ok) {
        const data = await repoRes.json();
        const list: WorkspaceRepo[] = data.repos || [];
        setRepos(list);
        setActiveRepo((prev) => {
          if (prev && list.some((r) => r.id === prev.id)) {
            return list.find((r) => r.id === prev.id) || list[0] || null;
          }
          return list[0] || null;
        });
      }
      if (notifRes.ok) {
        const ndata = await notifRes.json();
        setNotifications(ndata.notifications || []);
      }
    } catch {
      // handled silently if offline
    } finally {
      setLoadingRepos(false);
    }
  }, [token, user]);

  useEffect(() => {
    if (user && token) {
      refreshWorkspace();
    } else {
      setRepos([]);
      setActiveRepo(null);
      setNotifications([]);
    }
  }, [user, token, refreshWorkspace]);

  const markAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (token) {
      await fetch('/api/notifications/read-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (token) {
      await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <WorkspaceContext.Provider
      value={{
        repos,
        activeRepo,
        setActiveRepo,
        notifications,
        unreadCount,
        markAllNotificationsRead,
        markNotificationRead,
        refreshWorkspace,
        loadingRepos,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
