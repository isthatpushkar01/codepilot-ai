import React, { useMemo, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';

const MODULES = [
  { id: 'ast', title: 'AST Engine & Tree-Sitter', desc: 'Incremental concrete syntax tree lowering and typed semantic binding.' },
  { id: 'swarm', title: 'Multi-Agent Swarm DAG', desc: '7-node orchestrator pipeline with live telemetry and consensus verification.' },
  { id: 'z3', title: 'Post-Patch Validation', desc: 'Automatic TS Compiler, ESLint, and Python AST re-parsing of generated code.' },
  { id: 'security', title: 'CWE Taint Sentinel', desc: 'Static security pattern analysis for injection, secrets, eval, and unsafe deserialization.' },
  { id: 'sarif', title: 'SARIF & Merkle Ledger', desc: 'Cryptographic SHA-256 audit attestation compliant with ISO/IEC 5055.' },
  { id: 'auth', title: 'Neon PostgreSQL & Better Auth', desc: 'Prisma schema, transaction-local PostgreSQL RLS, email verification, and 5-role RBAC.' },
  { id: 'upload', title: 'Repository Upload Studio', desc: 'Path-safe ZIP, multi-file, and folder uploads stored in Object Storage.' },
  { id: 'api', title: 'Server-Side Gemini Swarm', desc: '@google/genai structured multi-agent refactoring and node explanation.' },
];

const LANG_SNIPPETS: Record<string, { badge: string; code: string; astNodes: { label: string; span: string }[] }> = {
  TypeScript: {
    badge: 'TS 5.4',
    code: `async authenticateSession(req: Request): Promise<SessionToken> {
  const payload = verifySignature(req.header);
  if (!payload.isValid) throw new SecurityException('ERR_SIG');
  return this.issueSession(payload.id);
}`,
    astNodes: [
      { label: 'MethodDefinition: authenticateSession', span: 'L1:C0 → L5:C1' },
      { label: 'VariableDeclaration: payload', span: 'L2:C2 → L2:C46' },
      { label: 'IfStatement: !payload.isValid', span: 'L3:C2 → L3:C59' },
    ],
  },
  Rust: {
    badge: 'Rust 2021',
    code: `pub async fn evict_expired(&self) -> usize {
  let mut removed = 0usize;
  self.shards.retain(|_, s| !s.is_expired());
  removed
}`,
    astNodes: [
      { label: 'FunctionItem: evict_expired', span: 'L1:C0 → L5:C1' },
      { label: 'MethodCallExpr: shards.retain', span: 'L3:C2 → L3:C45' },
    ],
  },
  Python: {
    badge: 'Python 3.12',
    code: `async def validate_jwt_claims(token: str, jwks: KeySet) -> ClaimsPayload:
  header = jwt.get_unverified_header(token)
  if header.get("alg") != "EdDSA":
    raise InvalidAlgorithmError("EdDSA required")`,
    astNodes: [
      { label: 'AsyncFunctionDef: validate_jwt_claims', span: 'L1:C0 → L4:C48' },
      { label: 'RaiseStmt: InvalidAlgorithmError', span: 'L4:C4 → L4:C48' },
    ],
  },
  Go: {
    badge: 'Go 1.22',
    code: `func DecodeFrame(r io.Reader, size uint32) ([]byte, error) {
  if size > MaxFrameBytes { return nil, ErrFrameExceedsLimit }
  buf := make([]byte, size)
  return buf, nil
}`,
    astNodes: [
      { label: 'FunctionDeclaration: DecodeFrame', span: 'L1:C0 → L5:C1' },
      { label: 'IfStatement: size > MaxFrameBytes', span: 'L2:C2 → L2:C60' },
    ],
  },
};

const FAQS = [
  {
    q: 'How does CodePilot guarantee zero semantic regressions during refactoring?',
    a: 'Every synthesized patch is parsed by the TypeScript Compiler API, ESLint, or Python AST (-I sandbox) immediately after generation, and Python unittest suites can run inside an isolated sandbox.',
  },
  {
    q: 'Does source code get executed automatically when running ZIP Archive inspection?',
    a: 'No. Uploaded ZIP archives undergo static text extraction with Zip-Slip path guards and read-only AST/regex inspection.',
  },
  {
    q: 'How are compliance reports cryptographically attested?',
    a: 'Each generated audit report computes a deterministic SHA-256 hash over the repository scope and metrics snapshot.',
  },
  {
    q: 'Where do Gemini AI refactoring calls execute?',
    a: 'All Gemini API calls execute exclusively server-side via @google/genai inside Express routes, keeping credentials isolated in server environment secrets.',
  },
];

export function DocumentationPage() {
  const { addToast } = useToast();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [activeLang, setActiveLang] = useState<string>('TypeScript');
  const [selectedAstIdx, setSelectedAstIdx] = useState<number>(0);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [feedback, setFeedback] = useState<'yes' | 'no' | null>(null);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return MODULES;
    return MODULES.filter(
      (m) => m.title.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)
    );
  }, [search]);

  const snippet = LANG_SNIPPETS[activeLang];

  return (
    <div className={user ? 'grid grid-cols-1 xl:grid-cols-12 gap-6 items-start' : 'max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start'}>
      {/* Main Documentation Content */}
      <div className="xl:col-span-9 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono-code text-primary font-semibold mb-1">
              Knowledge Base · Engine v4.2 Specification
            </div>
            <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
              Documentation &amp; Developer Guides
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Architectural deep dives into Tree-Sitter AST lowering, multi-agent consensus, and Z3 verification.
            </p>
          </div>

          <div className="w-full md:w-72">
            <AnimatedInput
              compact
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter documentation modules..."
              leftIcon={<Icon name="search" className="text-[16px]" />}
            />
          </div>
        </div>

        {/* 8 Core Knowledge Module Cards */}
        <section id="modules" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {filteredModules.map((mod) => (
            <div
              key={mod.id}
              className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 hover:border-primary/50 transition-colors"
            >
              <h3 className="font-geist text-sm font-semibold text-on-surface">{mod.title}</h3>
              <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">{mod.desc}</p>
            </div>
          ))}
        </section>

        {/* Interactive AST Language Deep-Dive */}
        <section
          id="ast-deep-dive"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-geist text-lg font-semibold text-on-surface">
                Understanding AST Lowering &amp; Span Binding
              </h2>
              <p className="text-xs text-on-surface-variant">
                Switch language grammars and click synthesized AST nodes to inspect lexical span mapping.
              </p>
            </div>
            <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant/40">
              {Object.keys(LANG_SNIPPETS).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setActiveLang(lang);
                    setSelectedAstIdx(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-code ${
                    activeLang === lang
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <pre className="lg:col-span-7 p-4 rounded-xl bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-xs leading-relaxed overflow-x-auto border border-outline-variant/40">
              <code>{snippet.code}</code>
            </pre>
            <div className="lg:col-span-5 space-y-2">
              {snippet.astNodes.map((node, i) => (
                <button
                  key={node.label}
                  type="button"
                  onClick={() => setSelectedAstIdx(i)}
                  className={`w-full p-3 rounded-xl border text-left transition-colors ${
                    selectedAstIdx === i
                      ? 'border-primary bg-primary/10'
                      : 'border-outline-variant/40 bg-surface-container-low'
                  }`}
                >
                  <div className="font-mono-code text-xs font-semibold text-on-surface">
                    {node.label}
                  </div>
                  <div className="font-mono-code text-[11px] text-secondary mt-1">
                    Span: {node.span}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-primary/10 border border-primary/30 text-xs text-on-surface">
            <strong className="font-mono-code text-primary">Z3 SMT Callout:</strong> Formal equivalence solver checks precondition and postcondition invariants across every AST branch prior to PR synthesis.
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
          <div className="px-5 py-4 border-b border-outline-variant/35">
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Frequently Asked Architecture Questions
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
                  <Icon
                    name={openFaq === idx ? 'expand_less' : 'expand_more'}
                    className="text-[18px] text-on-surface-variant shrink-0"
                  />
                </button>
                {openFaq === idx && (
                  <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed">{item.a}</p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Feedback */}
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-on-surface">Was this documentation guide helpful?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFeedback('yes');
                addToast({ title: 'Thanks for your feedback!', variant: 'success' });
              }}
              className={`px-3 py-1.5 rounded-lg border font-mono-code ${
                feedback === 'yes'
                  ? 'bg-tertiary/15 border-tertiary text-tertiary font-semibold'
                  : 'border-outline-variant/50 text-on-surface-variant'
              }`}
            >
              Yes, clear
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback('no');
                addToast({ title: 'Feedback logged for docs team', variant: 'info' });
              }}
              className={`px-3 py-1.5 rounded-lg border font-mono-code ${
                feedback === 'no'
                  ? 'bg-warning/15 border-warning text-warning font-semibold'
                  : 'border-outline-variant/50 text-on-surface-variant'
              }`}
            >
              Needs more examples
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Right TOC */}
      <aside className="xl:col-span-3 hidden xl:block sticky top-20 p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-3">
        <div className="font-mono-code text-[11px] font-bold uppercase text-on-surface-variant">
          On This Page
        </div>
        <nav className="space-y-1.5 text-xs">
          <a href="#modules" className="block py-1 text-on-surface-variant hover:text-primary">
            01. Core Knowledge Modules
          </a>
          <a href="#ast-deep-dive" className="block py-1 text-on-surface-variant hover:text-primary">
            02. AST Lowering &amp; Span Binding
          </a>
          <a href="#faq" className="block py-1 text-on-surface-variant hover:text-primary">
            03. Architecture FAQ
          </a>
        </nav>
      </aside>
    </div>
  );
}
