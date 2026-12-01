import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useAuth } from '../context/AuthContext';

const HELP_GUIDES = [
  {
    id: 'upload',
    category: 'Ingestion',
    icon: 'upload_file',
    title: 'Uploading ZIP Archives, Files & Project Folders',
    summary:
      'Upload local .zip archives, multiple source files, or an entire project directory up to 25 MB. CodePilot blocks Zip-Slip traversal and executables, skips node_modules/.git, stores objects safely, and computes real AST metrics.',
    route: '/repositories/upload',
  },
  {
    id: 'explorer',
    category: 'Ingestion',
    icon: 'folder_open',
    title: 'Browsing Uploaded Directory Trees & Downloading Files',
    summary:
      'Inspect nested folder structures inside Repository Explorer, preview files in read-only Monaco Editor, review static findings, or download individual source files.',
    route: '/repositories/explorer',
  },
  {
    id: 'ast',
    category: 'Analysis',
    icon: 'account_tree',
    title: 'Navigating AST Explorer & Graph View',
    summary:
      'Inspect lexical spans, cyclomatic complexity per function, and call-graph nodes rendered with React Flow. Highlight any node to ask Gemini to explain its invariants.',
    route: '/ast-explorer/graph',
  },
  {
    id: 'gemini',
    category: 'AI Agents',
    icon: 'smart_toy',
    title: 'Configuring GEMINI_API_KEY in AI Studio',
    summary:
      'Multi-Agent Refactoring, Optimization, and Node Explanations run server-side via @google/genai. Set GEMINI_API_KEY in AI Studio Secrets if you see an unconfigured-key error.',
    route: '/multi-agent-center',
  },
  {
    id: 'neon-auth',
    category: 'Authentication',
    icon: 'security',
    title: 'Neon PostgreSQL, Better Auth & RBAC Status',
    summary:
      'CodePilot isolates workspaces inside Neon PostgreSQL using Prisma ORM, transaction-local PostgreSQL Row-Level Security (RLS), verified Better Auth sessions, and 5-tier Role-Based Access Control.',
    route: '/settings',
  },
  {
    id: 'testing',
    category: 'Verification',
    icon: 'science',
    title: 'Running Real Unit Tests & Post-Patch QA',
    summary:
      'Every AI-synthesized patch is automatically re-parsed through TypeScript Compiler API, ESLint, or Python AST (-I sandbox) and can execute python3 unittest assertions before applying.',
    route: '/testing-center',
  },
];

const FAQS = [
  {
    q: 'Why does Refactoring Studio require GEMINI_API_KEY?',
    a: 'All AI refactoring, optimization, and AST explanation agents execute strictly on the server via @google/genai so API secrets are never exposed in client bundles.',
  },
  {
    q: 'Does CodePilot execute arbitrary ZIP code automatically?',
    a: 'No. ZIP inspection only reads static text contents into memory, skips oversized binaries/directories, and runs read-only AST & regex parsers. Python tests only run inside an isolated -I temp directory when you click Execute.',
  },
  {
    q: 'How do I compare original and AI-refactored code side-by-side?',
    a: 'Use Refactoring Studio or Code Diff Viewer (/refactoring-studio/diff), both powered by Monaco DiffEditor with synchronized Dark and Light themes.',
  },
  {
    q: 'Can I switch between Midnight Navy Dark Mode and White Studio Light Mode?',
    a: 'Yes. Use the sun/moon icon in the top navigation bar or select Dark, Light, or System Auto under Settings → Appearance.',
  },
];

export function HelpCenterPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [openFaq, setOpenFaq] = useState(0);

  const filteredGuides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HELP_GUIDES.filter((g) => {
      if (category !== 'All' && g.category !== category) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.summary.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, category]);

  return (
    <div className={user ? 'space-y-6' : 'max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8'}>
      {/* Hero Search */}
      <section className="p-6 sm:p-8 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono-code text-primary font-semibold">
            <Icon name="help" className="text-[16px]" />
            <span>CodePilot AI Support &amp; Operations Guide</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Help Center &amp; Troubleshooting
          </h1>
          <p className="text-sm text-on-surface-variant">
            Guides for repository ingestion, AST inspection, server-side Gemini setup, and diff verification workflows.
          </p>
        </div>

        <div className="w-full md:w-80">
          <AnimatedInput
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guides, errors, secrets..."
            leftIcon={<Icon name="search" className="text-[18px]" />}
          />
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {['All', 'Ingestion', 'Analysis', 'AI Agents', 'Verification', 'Authentication'].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono-code transition-colors ${
              category === cat
                ? 'bg-primary text-on-primary font-semibold'
                : 'bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Topic Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredGuides.map((guide) => (
          <div
            key={guide.id}
            className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between gap-4 hover:border-primary/45 transition-colors"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                  <Icon name={guide.icon} className="text-[20px]" />
                </div>
                <span className="font-mono-code text-[10px] uppercase text-secondary font-semibold">
                  {guide.category}
                </span>
              </div>
              <h2 className="font-geist text-base font-semibold text-on-surface">{guide.title}</h2>
              <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">{guide.summary}</p>
            </div>

            <Link
              to={user ? guide.route : '/auth/login'}
              className="text-xs font-mono-code font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              <span>{user ? 'Open Feature →' : 'Sign in to access →'}</span>
            </Link>
          </div>
        ))}
      </div>

      {/* FAQ Accordion */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant/35">
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Frequently Asked Questions
          </h2>
        </div>
        <div className="divide-y divide-outline-variant/30">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="p-4">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                className="w-full flex items-center justify-between gap-3 text-left text-sm font-semibold text-on-surface"
              >
                <span>{item.q}</span>
                <Icon name={openFaq === idx ? 'expand_less' : 'expand_more'} className="text-[18px] shrink-0" />
              </button>
              {openFaq === idx && (
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
