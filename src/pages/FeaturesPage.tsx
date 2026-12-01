import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';

const CAPABILITIES = [
  {
    id: '01',
    icon: 'account_tree',
    title: 'Real Multi-Language AST Parsing & Graph Explorer',
    detail:
      'Parses TypeScript and JavaScript via the TypeScript Compiler API and Python modules via Python stdlib ast. Inspect line ranges, tree depth, cyclomatic complexity, and interactive React Flow dependency graphs.',
    points: ['Function & class symbol indexing', 'Interactive React Flow node-link canvas', 'JSON AST node export'],
  },
  {
    id: '02',
    icon: 'smart_toy',
    title: 'Coordinated 7-Agent Refactoring Swarm',
    detail:
      'A Central Orchestrator routes source files across specialized Explanation, Bug Detection, Refactoring, Optimization, Testing, and QA Validation agents with real-time Server-Sent Events log streaming.',
    points: ['Live SSE execution telemetry', 'Strict JSON output schemas', 'Automated post-patch parser check'],
  },
  {
    id: '03',
    icon: 'difference',
    title: 'Monaco Code Editor & Split Diff Studio',
    detail:
      'Edit source files and review AI-suggested patches inside full Monaco Editor & DiffEditor views with line-level additions, complexity deltas, and one-click download or workspace commit.',
    points: ['Split and unified diff modes', 'Download modified source files', 'Zero auto-overwrite of external repos'],
  },
  {
    id: '04',
    icon: 'shield_with_heart',
    title: 'Dedicated Bug Detection & Security Engine',
    detail:
      'Separates logic/bug smells (mutable defaults, empty catch blocks, high complexity, unused imports, duplication) from security vulnerabilities (CWE-94 eval, CWE-89 SQL stringing, hardcoded secrets, shell risks).',
    points: ['Maintainability Index calculation', 'Duplication & dead import scanning', 'Exportable SARIF & JSON audit dossiers'],
  },
];

export function FeaturesPage() {
  const { user } = useAuth();

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-12">
        <div className="max-w-3xl space-y-4">
          <div className="text-xs font-mono-code text-primary font-semibold uppercase tracking-wider">
            Platform Capabilities
          </div>
          <h1 className="font-geist text-3xl sm:text-4xl font-bold text-on-surface tracking-tight text-balance">
            Built for verifiable codebase analysis and multi-agent refactoring.
          </h1>
          <p className="text-base text-on-surface-variant leading-relaxed">
            Every subsystem in CodePilot AI pairs deterministic static parsing with AI-assisted explanation, patch synthesis, and isolated test execution.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {CAPABILITIES.map((cap, idx) => (
            <motion.section
              key={cap.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.05 }}
              className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                  <Icon name={cap.icon} className="text-[22px]" />
                </div>
                <span className="font-mono-code text-xs font-semibold text-on-surface-variant">
                  Module {cap.id}
                </span>
              </div>
              <h2 className="font-geist text-xl font-semibold text-on-surface">{cap.title}</h2>
              <p className="text-sm text-on-surface-variant leading-relaxed">{cap.detail}</p>
              <ul className="space-y-1.5 pt-2 border-t border-outline-variant/30 text-xs font-mono-code text-on-surface">
                {cap.points.map((pt) => (
                  <li key={pt} className="flex items-center gap-2">
                    <Icon name="check_circle" className="text-[15px] text-tertiary shrink-0" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </motion.section>
          ))}
        </div>

        <div className="p-8 rounded-2xl bg-surface-container-low dark:bg-surface-container border border-outline-variant/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h3 className="font-geist text-xl font-semibold text-on-surface">
              Ready to inspect your first repository?
            </h3>
            <p className="text-sm text-on-surface-variant mt-1">
              Upload a ZIP archive, multi-file bundle, or local project folder inside your authenticated workspace.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={user ? '/repositories/upload' : '/auth/signup'}
              className="px-5 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-sm"
            >
              {user ? 'Upload Repository' : 'Create Account'}
            </Link>
            <Link
              to="/documentation"
              className="px-5 py-2.5 rounded-xl bg-surface-container-lowest dark:bg-surface-container-high border border-outline-variant/50 text-sm font-semibold text-on-surface"
            >
              Read Documentation
            </Link>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
