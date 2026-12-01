import React, { useEffect, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Icon } from '../ui/Icon';
import { GlobalLoader } from '../common/GlobalLoader';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { CommandPaletteModal } from '../ui/CommandPaletteModal';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/overview', label: 'Overview', icon: 'space_dashboard' },
  { to: '/repositories', label: 'Repositories', icon: 'folder_code' },
  { to: '/ast-explorer', label: 'AST Explorer', icon: 'account_tree' },
  { to: '/multi-agent-center', label: 'Multi-Agent Center', icon: 'smart_toy', badge: '11 AGENTS' },
  { to: '/refactoring-studio', label: 'Refactoring Studio', icon: 'auto_fix_high' },
  { to: '/code-quality', label: 'Code Quality', icon: 'verified' },
  { to: '/bug-detection', label: 'Bug Detection', icon: 'bug_report' },
  { to: '/security-analysis', label: 'Security Analysis', icon: 'shield_with_heart' },
  { to: '/testing-center', label: 'Testing Center', icon: 'science' },
  { to: '/reports', label: 'Reports', icon: 'insights' },
  { to: '/history', label: 'History', icon: 'history' },
  { to: '/notifications', label: 'Notifications', icon: 'notifications' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);

  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const { user, logout, firebaseStatus } = useAuth();
  const {
    repos,
    activeRepo,
    setActiveRepo,
    notifications,
    unreadCount,
    markAllNotificationsRead,
    markNotificationRead,
    loadingRepos,
  } = useWorkspace();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setRepoMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSignOut = async () => {
    await logout();
    addToast({
      title: 'Signed out cleanly',
      description: 'Workspace session terminated.',
      variant: 'info',
    });
    navigate('/auth/login');
  };

  const SidebarBody = ({ isMobile = false }: { isMobile?: boolean }) => {
    const compact = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full justify-between bg-surface-container-low border-r border-outline-variant/45">
        <div className="flex flex-col flex-1 overflow-y-auto codepilot-scrollbar">
          {/* Brand Bar */}
          <div className="h-14 px-3.5 flex items-center justify-between border-b border-outline-variant/35 shrink-0">
            <Link to="/overview" className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-sm">
                <Icon name="terminal" className="text-[18px]" />
              </div>
              {!compact && (
                <div className="flex flex-col leading-none min-w-0">
                  <span className="font-geist text-sm font-bold tracking-tight text-on-surface truncate">
                    CodePilot AI
                  </span>
                  <span className="font-mono-code text-[9px] tracking-wider uppercase text-primary font-semibold mt-0.5">
                    AST Swarm Studio
                  </span>
                </div>
              )}
            </Link>
            {!isMobile ? (
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                title="Toggle Sidebar (⌘B)"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors shrink-0"
              >
                <Icon name={compact ? 'dock_to_right' : 'dock_to_left'} className="text-[18px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            )}
          </div>

          {/* Primary Navigation */}
          <nav className="px-2.5 py-3 space-y-0.5">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                title={compact ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-primary text-on-primary font-semibold shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface font-medium'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon name={item.icon} className="text-[18px] shrink-0" filled={isActive} />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </div>
                    {!compact && item.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code font-semibold shrink-0 ${
                          isActive
                            ? 'bg-on-primary/20 text-on-primary'
                            : 'bg-secondary/15 text-secondary'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    {!compact && item.to === '/notifications' && unreadCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code font-semibold shrink-0 ${
                          isActive
                            ? 'bg-on-primary/20 text-on-primary'
                            : 'bg-error/15 text-error'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Active Workspaces */}
          {!compact && repos.length > 0 && (
            <div className="px-3 pt-2 pb-3 border-t border-outline-variant/25">
              <div className="px-2 pb-1.5 text-[10px] font-mono-code uppercase tracking-wider text-on-surface-variant font-semibold">
                Connected Repositories
              </div>
              <div className="space-y-1">
                {repos.slice(0, 3).map((repo) => (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => {
                      setActiveRepo(repo);
                      addToast({
                        title: `Switched workspace to ${repo.name}`,
                        description: `Branch ${repo.branch} (${repo.commitSha})`,
                        variant: 'info',
                      });
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                      activeRepo?.id === repo.id
                        ? 'bg-surface-container-high text-on-surface'
                        : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon name="folder_code" className="text-[15px] shrink-0 text-secondary" />
                      <span className="font-mono-code text-xs truncate">{repo.name}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-code font-semibold bg-surface-container-highest text-on-surface shrink-0">
                      {repo.langBadge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Docs, Help & Workspace Link */}
        <div className="p-2.5 border-t border-outline-variant/35 space-y-1 shrink-0">
          <NavLink
            to="/documentation"
            title={compact ? 'Docs & API Reference' : undefined}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-primary text-on-primary font-semibold'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`
            }
          >
            <Icon name="menu_book" className="text-[18px] shrink-0" />
            {!compact && <span>Docs &amp; API Guides</span>}
          </NavLink>
          <NavLink
            to="/help"
            title={compact ? 'Help Center' : undefined}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-primary text-on-primary font-semibold'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`
            }
          >
            <Icon name="help" className="text-[18px] shrink-0" />
            {!compact && <span>Help Center</span>}
          </NavLink>
          <NavLink
            to="/profile"
            title={compact ? 'Developer Profile' : undefined}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-primary text-on-primary font-semibold'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`
            }
          >
            <Icon name="person" className="text-[18px] shrink-0" />
            {!compact && <span>Profile</span>}
          </NavLink>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block fixed left-0 top-0 bottom-0 z-40 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <SidebarBody />
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden bg-black/55 backdrop-blur-xs flex"
            onClick={() => setMobileOpen(false)}
          >
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="w-72 max-w-[85vw] h-full"
              onClick={(e) => e.stopPropagation()}
            >
              <SidebarBody isMobile />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 h-14 bg-surface/90 backdrop-blur-xl border-b border-outline-variant/45 px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile Toggle + Repo Switcher */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center bg-surface-container text-on-surface hover:bg-surface-container-high"
              aria-label="Open navigation menu"
            >
              <Icon name="menu" className="text-[20px]" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setRepoMenuOpen((v) => !v)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-xs font-mono-code transition-colors"
              >
                <Icon name="layers" className="text-[16px] text-primary shrink-0" />
                <span className="font-semibold text-on-surface truncate max-w-[140px] sm:max-w-[220px]">
                  {activeRepo ? activeRepo.fullName : 'Select Repository'}
                </span>
                {activeRepo && (
                  <span className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] text-secondary">
                    <Icon name="fork_right" className="text-[12px]" />
                    {activeRepo.branch}
                  </span>
                )}
                <Icon name="unfold_more" className="text-[15px] text-on-surface-variant shrink-0" />
              </button>

              {repoMenuOpen && (
                <div className="absolute left-0 mt-2 w-72 rounded-xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-xl p-1.5 z-50">
                  <div className="px-2.5 py-1.5 text-[10px] font-mono-code uppercase tracking-wider text-on-surface-variant font-semibold">
                    Switch Active Repository
                  </div>
                  {repos.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-on-surface-variant">
                      No repositories loaded yet. Connect one in Repositories.
                    </div>
                  ) : (
                    repos.map((repo) => (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => {
                          setActiveRepo(repo);
                          setRepoMenuOpen(false);
                          addToast({
                            title: `Context: ${repo.fullName}`,
                            description: `Active branch ${repo.branch} (${repo.commitSha})`,
                            variant: 'info',
                          });
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                          activeRepo?.id === repo.id
                            ? 'bg-primary/15 text-primary font-semibold'
                            : 'text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono-code">{repo.fullName}</div>
                          <div className="text-[10px] text-on-surface-variant font-mono-code">
                            {repo.branch} · {repo.astNodes.toLocaleString()} AST nodes
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-mono-code">
                          {repo.langBadge}
                        </span>
                      </button>
                    ))
                  )}
                  <div className="mt-1 pt-1 border-t border-outline-variant/30 flex gap-1">
                    <button
                      type="button"
                      onClick={() => navigate('/repositories/github')}
                      className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold text-primary hover:bg-primary/10"
                    >
                      + GitHub Repo
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/repositories/upload')}
                      className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold text-secondary hover:bg-secondary/10"
                    >
                      + Upload ZIP
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Center: Command Search Bar */}
          <div className="hidden md:flex flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="w-full h-9 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 flex items-center justify-between gap-2 text-xs text-on-surface-variant transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Icon name="search" className="text-[16px]" />
                <span className="truncate">Search routes, AST symbols, diffs, security findings...</span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest font-mono-code text-[10px] text-on-surface-variant shrink-0">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right: Sync Indicator, Quick Upload, Theme Toggle, Notifications, Authenticated Profile */}
          <div className="flex items-center gap-2 shrink-0">
            {loadingRepos && (
              <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 border border-primary/30 text-[11px] font-mono-code text-primary">
                <GlobalLoader variant="inline" message="Syncing..." />
              </div>
            )}
            <button
              type="button"
              onClick={() => navigate('/repositories/upload')}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-xs font-medium text-on-surface transition-colors whitespace-nowrap"
            >
              <Icon name="upload_file" className="text-[16px] text-secondary" />
              <span>Upload ZIP</span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container text-on-surface-variant hover:text-on-surface"
              aria-label="Open search"
            >
              <Icon name="search" className="text-[18px]" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-primary transition-colors"
              aria-label="Toggle color theme"
            >
              <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} className="text-[18px]" />
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-on-surface transition-colors"
                aria-label="Notifications"
              >
                <Icon name="notifications" className="text-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-error text-on-error font-mono-code text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-xl overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 border-b border-outline-variant/40 flex items-center justify-between">
                    <span className="text-xs font-semibold text-on-surface">
                      Alerts &amp; Pipeline Events ({unreadCount})
                    </span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-[11px] font-mono-code text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="divide-y divide-outline-variant/30 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-on-surface-variant text-center">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.slice(0, 5).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            setNotifOpen(false);
                            navigate(n.route);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left hover:bg-surface-container transition-colors ${
                            n.read ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-on-surface truncate">
                              {n.title}
                            </span>
                            <span className="text-[10px] font-mono-code text-on-surface-variant shrink-0">
                              {n.time}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant mt-1 leading-snug line-clamp-2">
                            {n.detail}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="px-3.5 py-2 border-t border-outline-variant/35 bg-surface-container-low/60 text-center">
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      View all notifications →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Authenticated User Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-2 pr-1.5 py-1 rounded-lg hover:bg-surface-container transition-colors"
              >
                <div className="text-right hidden sm:block leading-tight">
                  <div className="flex items-center justify-end gap-1.5">
                    <span className="text-xs font-semibold text-on-surface">
                      {user?.name || 'Developer'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold bg-primary/15 text-primary uppercase">
                      {user?.plan || 'Pro'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono-code text-on-surface-variant">
                    {user?.role || 'Member'}
                  </span>
                </div>
                <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center font-geist text-xs font-bold shadow-sm">
                  {user?.avatarInitials || 'CP'}
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-xl p-1.5 z-50">
                  <div className="px-3 py-2 border-b border-outline-variant/30 mb-1">
                    <div className="text-xs font-semibold text-on-surface truncate">
                      {user?.name}
                    </div>
                    <div className="text-[11px] font-mono-code text-on-surface-variant truncate">
                      {user?.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/profile')}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <Icon name="person" className="text-[16px]" />
                    <span>Developer Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <Icon name="settings" className="text-[16px]" />
                    <span>Account Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/help')}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <Icon name="help" className="text-[16px]" />
                    <span>Help Center</span>
                  </button>
                  <div className="my-1 border-t border-outline-variant/30" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-error hover:bg-error/10 transition-colors"
                  >
                    <Icon name="logout" className="text-[16px]" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Honest Firebase Provisioning Status Banner when Firebase is not yet configured */}
        {!firebaseStatus.configured && location.pathname === '/settings' && (
          <div className="mx-4 lg:mx-6 mt-4 p-3 rounded-xl bg-warning/10 border border-warning/35 text-xs text-on-surface flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Icon name="info" className="text-[18px] text-warning shrink-0" />
              <span>{firebaseStatus.message}</span>
            </div>
          </div>
        )}

        {/* Main Viewport with smooth Motion transition */}
        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 lg:px-6 py-6">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      <CommandPaletteModal open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
