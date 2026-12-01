import React from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../context/ThemeContext';

interface AuthLayoutProps {
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function AuthLayout({ children, maxWidthClass = 'max-w-md' }: AuthLayoutProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-surface text-on-surface relative flex flex-col justify-between overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 ast-canvas-grid opacity-70"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 w-96 h-96 rounded-full bg-primary/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-32 w-96 h-96 rounded-full bg-secondary/15 blur-3xl"
      />

      <header className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <Icon name="terminal" className="text-[18px]" />
          </div>
          <span className="font-geist text-base font-bold tracking-tight text-on-surface">
            CodePilot AI
          </span>
        </Link>

        <div className="flex items-center gap-4">
          <Link
            to="/features"
            className="hidden sm:inline-flex items-center text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors whitespace-nowrap"
          >
            Features
          </Link>
          <Link
            to="/documentation"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors whitespace-nowrap"
          >
            <Icon name="menu_book" className="text-[16px]" />
            <span>Documentation</span>
          </Link>
          <Link
            to="/help"
            className="hidden sm:inline-flex items-center text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors whitespace-nowrap"
          >
            Help
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/50 text-xs font-mono-code text-on-surface-variant hover:text-on-surface transition-colors whitespace-nowrap shrink-0"
            aria-label="Toggle theme"
          >
            <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} className="text-[16px] text-primary" />
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        <div className={`w-full ${maxWidthClass}`}>{children}</div>
      </main>

      <footer className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-on-surface-variant border-t border-outline-variant/30">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <Icon name="verified_user" className="text-[14px] text-tertiary" />
            CodePilot AI Auth Enclave
          </span>
          <span aria-hidden="true">·</span>
          <span>AST &amp; Multi-Agent Workspace</span>
        </div>
        <div className="flex items-center gap-4">
          <Link to="/" className="hover:text-primary transition-colors">
            Home
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/help" className="hover:text-primary transition-colors">
            Help Center
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/documentation" className="hover:text-primary transition-colors">
            Security Docs
          </Link>
        </div>
      </footer>
    </div>
  );
}
