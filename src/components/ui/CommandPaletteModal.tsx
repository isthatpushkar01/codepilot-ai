import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { useTheme } from '../../context/ThemeContext';
import { useWorkspace } from '../../context/WorkspaceContext';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Navigation' | 'Repositories' | 'Agents' | 'Actions';
  title: string;
  subtitle: string;
  icon: string;
  shortcut?: string;
  onSelect: () => void;
}

export function CommandPaletteModal({ open, onClose }: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const { toggleTheme, theme } = useTheme();
  const { repos, setActiveRepo } = useWorkspace();

  const items: PaletteItem[] = useMemo(() => {
    const navItems: PaletteItem[] = [
      { id: 'nav-overview', group: 'Navigation', title: 'Overview Dashboard', subtitle: '/overview · Telemetry & KPIs', icon: 'space_dashboard', onSelect: () => navigate('/overview') },
      { id: 'nav-repos', group: 'Navigation', title: 'Repositories & VCS', subtitle: '/repositories · Workspace Index', icon: 'folder_code', onSelect: () => navigate('/repositories') },
      { id: 'nav-github', group: 'Navigation', title: 'Connect GitHub Repository', subtitle: '/repositories/github · Import Public/Authorized Repo', icon: 'hub', onSelect: () => navigate('/repositories/github') },
      { id: 'nav-upload', group: 'Navigation', title: 'Upload ZIP Repository', subtitle: '/repositories/upload · Real Archive Inspection', icon: 'upload_file', onSelect: () => navigate('/repositories/upload') },
      { id: 'nav-explorer', group: 'Navigation', title: 'Repository Explorer', subtitle: '/repositories/explorer · Source Tree & Monaco Preview', icon: 'folder_open', onSelect: () => navigate('/repositories/explorer') },
      { id: 'nav-ast', group: 'Navigation', title: 'AST Explorer', subtitle: '/ast-explorer · Real Parser & Inspector', icon: 'account_tree', onSelect: () => navigate('/ast-explorer') },
      { id: 'nav-ast-graph', group: 'Navigation', title: 'AST Interactive Graph', subtitle: '/ast-explorer/graph · React Flow Call/AST Graph', icon: 'bubble_chart', onSelect: () => navigate('/ast-explorer/graph') },
      { id: 'nav-agents', group: 'Navigation', title: 'Multi-Agent Intelligence Center', subtitle: '/multi-agent-center · 11-Agent Swarm Orchestrator', icon: 'smart_toy', onSelect: () => navigate('/multi-agent-center') },
      { id: 'nav-refactor', group: 'Navigation', title: 'Refactoring Studio', subtitle: '/refactoring-studio · Monaco Editor & Patch Validation', icon: 'auto_fix_high', onSelect: () => navigate('/refactoring-studio') },
      { id: 'nav-diff', group: 'Navigation', title: 'Refactoring Diff Viewer', subtitle: '/refactoring-studio/diff · Side-by-Side Diff & Export', icon: 'difference', onSelect: () => navigate('/refactoring-studio/diff') },
      { id: 'nav-quality', group: 'Navigation', title: 'Code Quality Analytics', subtitle: '/code-quality · Maintainability & Complexity', icon: 'verified', onSelect: () => navigate('/code-quality') },
      { id: 'nav-bugs', group: 'Navigation', title: 'Bug Detection', subtitle: '/bug-detection · Logic & Static AST Issues', icon: 'bug_report', onSelect: () => navigate('/bug-detection') },
      { id: 'nav-security', group: 'Navigation', title: 'Security Analysis', subtitle: '/security-analysis · CWE & Taint Audit', icon: 'shield_with_heart', onSelect: () => navigate('/security-analysis') },
      { id: 'nav-testing', group: 'Navigation', title: 'Testing Center', subtitle: '/testing-center · Automated Unit & Syntax Runner', icon: 'science', onSelect: () => navigate('/testing-center') },
      { id: 'nav-reports', group: 'Navigation', title: 'Compliance & Analysis Reports', subtitle: '/reports · Exportable Dossiers', icon: 'insights', onSelect: () => navigate('/reports') },
      { id: 'nav-history', group: 'Navigation', title: 'Run Ledger & Audit Trail', subtitle: '/history · Past Analysis Runs', icon: 'history', onSelect: () => navigate('/history') },
      { id: 'nav-notifications', group: 'Navigation', title: 'Notifications', subtitle: '/notifications · Security & Pipeline Alerts', icon: 'notifications', onSelect: () => navigate('/notifications') },
      { id: 'nav-profile', group: 'Navigation', title: 'Developer Profile', subtitle: '/profile · Identity & Stack', icon: 'person', onSelect: () => navigate('/profile') },
      { id: 'nav-docs', group: 'Navigation', title: 'Documentation & API Guides', subtitle: '/documentation · AST & Agent Architecture', icon: 'menu_book', onSelect: () => navigate('/documentation') },
      { id: 'nav-help', group: 'Navigation', title: 'Help Center', subtitle: '/help · Guides & Troubleshooting', icon: 'help', onSelect: () => navigate('/help') },
      { id: 'nav-settings', group: 'Navigation', title: 'Account Settings', subtitle: '/settings · Preferences & Auth Status', icon: 'settings', onSelect: () => navigate('/settings') },
    ];

    const repoItems: PaletteItem[] = repos.map((repo) => ({
      id: repo.id,
      group: 'Repositories',
      title: repo.fullName,
      subtitle: `${repo.language} · ${repo.branch} (${repo.commitSha}) · Score ${repo.qualityScore}`,
      icon: 'deployed_code',
      onSelect: () => {
        setActiveRepo(repo);
        navigate('/repositories/explorer');
      },
    }));

    const agentItems: PaletteItem[] = [
      { id: 'agt-001', group: 'Agents', title: 'AGT-001 Code Analyzer Agent', subtitle: '/multi-agent-center/AGT-001 · Dependency Topology & AST', icon: 'hub', onSelect: () => navigate('/multi-agent-center/AGT-001') },
      { id: 'agt-006', group: 'Agents', title: 'AGT-006 Security Audit Agent', subtitle: '/multi-agent-center/AGT-006 · CWE Taint & Injection Audit', icon: 'shield_with_heart', onSelect: () => navigate('/multi-agent-center/AGT-006') },
      { id: 'agt-008', group: 'Agents', title: 'AGT-008 Refactoring Agent', subtitle: '/multi-agent-center/AGT-008 · Structural Simplification', icon: 'auto_fix_high', onSelect: () => navigate('/multi-agent-center/AGT-008') },
      { id: 'agt-011', group: 'Agents', title: 'AGT-011 Code Review Agent', subtitle: '/multi-agent-center/AGT-011 · Post-Patch AST Gatekeeper', icon: 'verified', onSelect: () => navigate('/multi-agent-center/AGT-011') },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: 'act-theme',
        group: 'Actions',
        title: `Switch to ${theme === 'dark' ? 'Light Studio' : 'Dark Precision'} Theme`,
        subtitle: 'Toggle global workspace color mode',
        icon: theme === 'dark' ? 'light_mode' : 'dark_mode',
        shortcut: 'Theme',
        onSelect: () => toggleTheme(),
      },
      {
        id: 'act-landing',
        group: 'Actions',
        title: 'View Public Landing Page',
        subtitle: '/ · Product Overview & Architecture',
        icon: 'home',
        onSelect: () => navigate('/landing'),
      },
    ];

    return [...navItems, ...actionItems, ...repoItems, ...agentItems];
  }, [navigate, theme, toggleTheme, repos, setActiveRepo]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((idx) => (filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[12vh] px-4 bg-black/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant/40">
          <Icon name="search" className="text-[20px] text-primary" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to routes, repositories, AST symbols, CVEs, or actions..."
            className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
          <kbd className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono-code text-[11px]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 codepilot-scrollbar">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-on-surface-variant">
              No matching workspaces, symbols, or commands found for "{query}".
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      active
                        ? 'bg-primary/15 text-on-surface border border-primary/30'
                        : 'text-on-surface-variant hover:bg-surface-container border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        <Icon name={item.icon} className="text-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-on-surface truncate">{item.title}</div>
                        <div className="text-xs text-on-surface-variant truncate">{item.subtitle}</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-[10px] font-mono-code text-on-surface-variant shrink-0">
                      {item.shortcut ?? item.group}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-outline-variant/40 bg-surface-container-low/60 flex items-center justify-between text-[11px] font-mono-code text-on-surface-variant">
          <span>↑↓ Navigate · ↵ Execute · ESC Close</span>
          <span>CodePilot Command Index</span>
        </div>
      </div>
    </div>
  );
}
