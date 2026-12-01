import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { Icon } from '../components/ui/Icon';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const HERO_SNIPPETS = {
  typescript: {
    label: 'TypeScript AST',
    code: `export async function validateSession(tokenId: string) {
  if (!tokenId || tokenId.length < 8) {
    throw new Error('Invalid token identifier');
  }
  return await verifyHmacDigest(tokenId);
}`,
    metrics: '38 AST Nodes · CC 2 · Maintainability 96.4',
  },
  python: {
    label: 'Python AST',
    code: `def normalize_scores(values: list[int]) -> tuple[int, list[int]]:
    clamped = [min(max(v, 0), 100) for v in values]
    return sum(clamped), clamped`,
    metrics: '24 AST Nodes · CC 2 · Zero Mutable Defaults',
  },
};

export function LandingPage() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeLang, setActiveLang] = useState<'typescript' | 'python'>('typescript');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId = 0;
    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const nodes = Array.from({ length: 28 }, (_, idx) => ({
      x: ((idx * 137) % 100) / 100,
      y: ((idx * 251) % 100) / 100,
      vx: ((idx % 5) - 2) * 0.00025,
      vy: (((idx + 2) % 5) - 2) * 0.00025,
    }));

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const dotColor = theme === 'dark' ? 'rgba(152, 87, 255, 0.45)' : 'rgba(101, 56, 215, 0.28)';
      const lineColor = theme === 'dark' ? 'rgba(53, 198, 232, 0.14)' : 'rgba(8, 145, 178, 0.10)';

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (!prefersReduced) {
          a.x = (a.x + a.vx + 1) % 1;
          a.y = (a.y + a.vy + 1) % 1;
        }
        const ax = a.x * w;
        const ay = a.y * h;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const bx = b.x * w;
          const by = b.y * h;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < 150) {
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }

        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(ax, ay, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        animId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [theme]);

  const snippet = HERO_SNIPPETS[activeLang];

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-outline-variant/35">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
        />
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="text-xs font-mono-code text-secondary font-semibold tracking-wide">
              Multi-Agent Codebase Refactoring &amp; AST Analysis Pipeline
            </div>
            <h1 className="font-geist text-4xl sm:text-5xl font-bold tracking-tight text-on-surface leading-[1.1] text-balance">
              Parse syntax trees, verify bugs, and refactor code safely with AI agents.
            </h1>
            <p className="text-base text-on-surface-variant leading-relaxed max-w-xl">
              CodePilot AI combines real TypeScript and Python AST inspection, static security and quality analyzers, Monaco side-by-side diffs, and a coordinated 7-agent Gemini pipeline with automated post-patch syntax verification.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate(user ? '/overview' : '/auth/signup')}
                className="px-5 py-3 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-lg hover:opacity-95 transition-opacity"
              >
                {user ? 'Open Workspace Dashboard' : 'Create Free Workspace'}
              </button>
              <Link
                to="/features"
                className="px-5 py-3 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/60 text-sm font-semibold text-on-surface hover:border-primary/60 transition-colors"
              >
                Explore Pipeline Features
              </Link>
              {!user && (
                <Link
                  to="/auth/login"
                  className="px-4 py-3 text-sm font-semibold text-primary hover:underline"
                >
                  Sign In →
                </Link>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-outline-variant/35">
              <div>
                <div className="font-geist text-2xl font-bold text-on-surface tabular-nums">7 Agents</div>
                <div className="text-xs text-on-surface-variant">Orchestrator + QA loop</div>
              </div>
              <div>
                <div className="font-geist text-2xl font-bold text-secondary tabular-nums">Real AST</div>
                <div className="text-xs text-on-surface-variant">TS Compiler &amp; Python ast</div>
              </div>
              <div>
                <div className="font-geist text-2xl font-bold text-tertiary tabular-nums">Monaco Diff</div>
                <div className="text-xs text-on-surface-variant">Split inspection &amp; export</div>
              </div>
            </div>
          </motion.div>

          {/* Interactive Live Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-6 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-outline-variant/40 flex items-center justify-between gap-2 bg-surface-container-low/70">
              <div className="flex items-center gap-2 text-xs font-mono-code font-semibold text-on-surface">
                <Icon name="account_tree" className="text-[17px] text-primary" />
                <span>AST &amp; Complexity Inspector</span>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container border border-outline-variant/40 text-[11px] font-mono-code">
                {(['typescript', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setActiveLang(lang)}
                    className={`px-2.5 py-1 rounded-md capitalize transition-colors ${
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

            <div className="p-5 bg-[#0B0D14] text-white font-mono-code text-xs leading-relaxed overflow-x-auto">
              <pre>{snippet.code}</pre>
            </div>

            <div className="p-4 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono-code text-tertiary font-semibold">{snippet.metrics}</span>
              <span className="font-mono-code text-on-surface-variant">{snippet.label}</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 7-Agent Architecture Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="max-w-2xl">
          <h2 className="font-geist text-2xl sm:text-3xl font-bold text-on-surface">
            End-to-end engineering pipeline from repository ingestion to validated diff.
          </h2>
          <p className="text-sm text-on-surface-variant mt-2">
            Every uploaded ZIP archive, multi-file bundle, or project folder passes through deterministic parsing before AI agents propose and validate patches.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: 'folder_code',
              title: '01. Direct Repository Upload',
              desc: 'Upload local .zip archives, multi-file selections, or full directory trees with Zip-Slip & executable safety checks.',
              tone: 'text-primary',
            },
            {
              icon: 'account_tree',
              title: '02. AST Tree & Call Graph',
              desc: 'Inspect parsed TypeScript/JS and Python syntax trees interactively as hierarchy trees or React Flow DAGs.',
              tone: 'text-secondary',
            },
            {
              icon: 'smart_toy',
              title: '03. 7-Agent Swarm Pipeline',
              desc: 'Central Orchestrator coordinates Explanation, Bug Detection, Refactoring, Optimization, Testing, and QA.',
              tone: 'text-primary',
            },
            {
              icon: 'difference',
              title: '04. Monaco Diff & Sandbox Tests',
              desc: 'Review side-by-side diffs in Monaco Editor, run real unittest/compiler checks, and export clean patches.',
              tone: 'text-tertiary',
            },
          ].map((card, i) => (
            <motion.div
              key={card.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.25, delay: i * 0.05 }}
              className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-3"
            >
              <Icon name={card.icon} className={`text-[24px] ${card.tone}`} />
              <h3 className="font-geist text-base font-semibold text-on-surface">{card.title}</h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">{card.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
