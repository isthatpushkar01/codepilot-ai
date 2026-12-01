import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiUrl } from '../lib/apiClient';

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
  totalFolders?: number;
  totalSizeBytes?: number;
  astNodes: number;
  qualityScore: number;
  qualityDelta: string;
  issuesCount: number;
  status: 'Active' | 'Indexed' | 'Synced' | 'Attention';
  lastAnalyzed: string;
  createdAt?: string;
  updatedAt?: string;
  lastAnalyzedAt?: string | null;
  description: string;
  sourceType: 'zip' | 'multi_file' | 'folder' | 'sample';
  storageProvider?: string;
  permanentStorageConfigured?: boolean;
  accessRole?: string;
  sharedWithCount?: number;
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
    if (!user) return;
    setLoadingRepos(true);
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const [repoRes, notifRes] = await Promise.all([
        fetch(apiUrl('/api/repos'), { credentials: 'include', headers }),
        fetch(apiUrl('/api/notifications'), { credentials: 'include', headers }),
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
    if (user) {
      void refreshWorkspace();
    } else {
      setRepos([]);
      setActiveRepo(null);
      setNotifications([]);
    }
  }, [user, refreshWorkspace]);

  const markAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await fetch(apiUrl('/api/notifications/read-all'), {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => {});
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await fetch(apiUrl(`/api/notifications/${encodeURIComponent(id)}/read`), {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => {});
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
