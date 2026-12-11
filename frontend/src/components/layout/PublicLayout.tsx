import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-xl border-b border-outline-variant/40">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <Icon name="terminal" className="text-[18px]" />
            </div>
            <span className="font-geist text-base font-bold tracking-tight text-on-surface">
              CodePilot AI
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-on-surface-variant">
            <NavLink
              to="/features"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-on-surface transition-colors ${
                  isActive ? 'text-primary font-semibold' : ''
                }`
              }
            >
              Features
            </NavLink>
            <NavLink
              to="/documentation"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-on-surface transition-colors ${
                  isActive ? 'text-primary font-semibold' : ''
                }`
              }
            >
              Architecture
            </NavLink>
            <NavLink
              to="/help"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-on-surface transition-colors ${
                  isActive ? 'text-primary font-semibold' : ''
                }`
              }
            >
              Help Center
            </NavLink>
            <Link
              to={user ? '/overview' : '/auth/login'}
              className="whitespace-nowrap shrink-0 hover:text-on-surface transition-colors"
            >
              {user ? 'Workspace' : 'Sign In'}
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-primary transition-colors"
              aria-label="Toggle color theme"
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
            >
              <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} className="text-[18px]" />
            </button>

            <Link
              to={user ? '/overview' : '/auth/signup'}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 shadow-sm"
            >
              {user ? 'Open Dashboard' : 'Get Started'}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-on-surface-variant"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              <Icon name={mobileMenuOpen ? 'close' : 'menu'} className="text-[20px]" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-outline-variant/35 bg-surface px-4 py-3 flex flex-col gap-2 text-sm font-medium text-on-surface-variant">
            <NavLink
              to="/features"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `px-3 py-2 rounded-lg hover:bg-surface-container ${
                  isActive ? 'text-primary font-semibold bg-primary/10' : ''
                }`
              }
            >
              Features
            </NavLink>
            <NavLink
              to="/documentation"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `px-3 py-2 rounded-lg hover:bg-surface-container ${
                  isActive ? 'text-primary font-semibold bg-primary/10' : ''
                }`
              }
            >
              Architecture
            </NavLink>
            <NavLink
              to="/help"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `px-3 py-2 rounded-lg hover:bg-surface-container ${
                  isActive ? 'text-primary font-semibold bg-primary/10' : ''
                }`
              }
            >
              Help Center
            </NavLink>
            <Link
              to={user ? '/overview' : '/auth/login'}
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-surface-container"
            >
              {user ? 'Workspace' : 'Sign In'}
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-outline-variant/40 bg-surface-container-low/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 font-geist font-bold text-on-surface">
              <Icon name="terminal" className="text-[18px] text-primary" />
              <span>CodePilot AI</span>
            </div>
            <p className="text-xs text-on-surface-variant mt-1.5 max-w-md">
              Multi-Agent Codebase Refactoring &amp; AST Analysis Pipeline for engineering teams.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-on-surface-variant">
            <Link to="/features" className="hover:text-primary transition-colors">
              Capabilities
            </Link>
            <Link to="/documentation" className="hover:text-primary transition-colors">
              Documentation
            </Link>
            <Link to="/help" className="hover:text-primary transition-colors">
              Help Center
            </Link>
            <Link to="/auth/login" className="hover:text-primary transition-colors">
              Sign In
            </Link>
            <Link to="/auth/signup" className="hover:text-primary transition-colors">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
