import React, { useEffect, useState } from 'react';
import { Editor } from '@monaco-editor/react';
import '../lib/monacoSetup';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { apiUrl } from '../lib/apiClient';

interface TestRunResponse {
  engine: string;
  passed: boolean;
  total: number;
  failed: number;
  durationMs: number;
  output: string;
}

const DEFAULT_PY_SOURCE = `def sanitize_token(raw: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError("Token must be a non-empty string")
    return raw.strip()
`;

export function TestingCenterPage() {
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const [language, setLanguage] = useState<'Python' | 'TypeScript'>('Python');
  const [sourceCode, setSourceCode] = useState(DEFAULT_PY_SOURCE);
  const [testCode, setTestCode] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TestRunResponse | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/testing/sample-suite'))
      .then((r) => (r.ok ? r.json() : { testCode: '' }))
      .then((d) => {
        if (d.testCode) setTestCode(d.testCode);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeRepo || !user) return;
    fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const files: { path: string; language: string; content: string }[] = d?.repo?.files || [];
        const pyFile = files.find((f) => f.language === 'Python');
        if (pyFile) {
          setSourceCode(pyFile.content);
        }
      })
      .catch(() => {});
  }, [activeRepo, user, token]);

  const handleRunTests = async () => {
    if (!user) return;
    setRunning(true);
    try {
      const res = await fetch(apiUrl('/api/testing/run'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          language,
          sourceCode,
          testCode,
          filePath: language === 'Python' ? 'module.py' : 'module.ts',
        }),
      });
      const data: TestRunResponse = await res.json();
      setResult(data);
      addToast({
        title: data.passed ? 'Sandbox Test Suite Passed' : 'Test Suite Reported Failures',
        description: `${data.total - data.failed}/${data.total} checks passed in ${data.durationMs}ms.`,
        variant: data.passed ? 'success' : 'error',
      });
    } catch (err) {
      addToast({
        title: 'Test Execution Error',
        description: err instanceof Error ? err.message : 'Unable to execute test runner.',
        variant: 'error',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-code text-on-surface-variant mb-1">
            Isolated Sandboxed Test Execution · python3 -I unittest &amp; TS Compiler
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Autonomous Testing Center
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Execute real Python unittest assertions inside an isolated subprocess sandbox or validate TypeScript modules cleanly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant/45 text-xs font-mono-code">
            {(['Python', 'TypeScript'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-3 py-1.5 rounded-lg ${
                  language === lang
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRunTests}
            disabled={running}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-2 shadow-sm disabled:opacity-60"
          >
            {running ? (
              <GlobalLoader variant="inline" message="Running Sandbox..." />
            ) : (
              <>
                <Icon name="play_arrow" className="text-[17px]" />
                <span>Execute Test Suite</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Execution Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'EXECUTION ENGINE',
            value: language === 'Python' ? 'python3 unittest' : 'tsc + eslint',
            sub: 'Isolated sandbox (-I)',
            tone: 'text-primary',
          },
          {
            label: 'LAST RUN STATUS',
            value: result ? (result.passed ? 'PASSED' : 'FAILED') : 'READY',
            sub: result ? `${result.total - result.failed}/${result.total} passed` : 'Awaiting run',
            tone: result ? (result.passed ? 'text-tertiary' : 'text-error') : 'text-on-surface',
          },
          {
            label: 'TOTAL CASES',
            value: result ? String(result.total) : '-',
            sub: `${result?.failed ?? 0} failures`,
            tone: 'text-secondary',
          },
          {
            label: 'DURATION',
            value: result ? `${result.durationMs}ms` : '-',
            sub: 'Wall-clock execution',
            tone: 'text-on-surface',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45"
          >
            <div className="text-[11px] font-mono-code text-on-surface-variant">{kpi.label}</div>
            <div className={`font-geist text-2xl font-semibold mt-2 tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="text-xs text-on-surface-variant mt-1">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Dual Monaco Editors: Target Code + Unit Test Suite */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-outline-variant/35 flex items-center justify-between text-xs font-mono-code">
            <span className="font-semibold text-on-surface">
              Target Source ({language === 'Python' ? 'module_under_test.py' : 'module.ts'})
            </span>
            <span className="text-on-surface-variant">{activeRepo?.name || 'Snippet'}</span>
          </div>
          <Editor
            height="320px"
            language={language.toLowerCase()}
            value={sourceCode}
            onChange={(v) => setSourceCode(v ?? '')}
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            loading={<GlobalLoader variant="section" contained={false} minHeight="320px" message="Loading Monaco Editor..." />}
            options={{ minimap: { enabled: false }, fontSize: 12, automaticLayout: true }}
          />
        </section>

        <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-outline-variant/35 flex items-center justify-between text-xs font-mono-code">
            <span className="font-semibold text-on-surface">
              Test Harness ({language === 'Python' ? 'test_suite.py' : 'suite.spec.ts'})
            </span>
            <span className="text-secondary">Editable</span>
          </div>
          <Editor
            height="320px"
            language={language.toLowerCase()}
            value={testCode}
            onChange={(v) => setTestCode(v ?? '')}
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            loading={<GlobalLoader variant="section" contained={false} minHeight="320px" message="Loading Monaco Editor..." />}
            options={{ minimap: { enabled: false }, fontSize: 12, automaticLayout: true }}
          />
        </section>
      </div>

      {/* Raw Sandbox Output Console */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/35 flex items-center justify-between text-xs font-mono-code">
          <span className="font-semibold text-on-surface">Sandbox Runner Stdout / Stderr</span>
          {result && <span className="text-on-surface-variant">{result.engine}</span>}
        </div>
        <pre className="p-4 bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-xs min-h-[140px] max-h-64 overflow-auto whitespace-pre-wrap">
          {result ? result.output : 'Click "Execute Test Suite" above to run real unit tests and inspect live output.'}
        </pre>
      </section>
    </div>
  );
}
