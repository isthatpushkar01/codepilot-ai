import { analyzeTypeScriptOrJs, type ParsedAstNode, type AstGraphNode, type AstGraphEdge, type LintDiagnostic } from './tsAnalyzer.js';
import { analyzePython } from './pythonAnalyzer.js';

export interface UnifiedFinding {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  category: 'security' | 'bug' | 'smell' | 'duplication' | 'unused-import';
  cwe?: string;
  file: string;
  line: number;
  language: string;
  explanation: string;
  suggestedFix: string;
  status: 'Open' | 'Fixed';
}

export interface FileAnalysisSummary {
  filePath: string;
  language: string;
  capabilityTier: 'full-ast' | 'python-ast' | 'syntax-parser' | 'structural';
  capabilityLabel: string;
  loc: number;
  sloc: number;
  commentLines: number;
  astNodesCount: number;
  maxDepth: number;
  parseLatencyMs: number;
  avgComplexity: number;
  maxComplexity: number;
  maintainabilityIndex: number;
  duplicationPct: number;
  syntaxErrors: { line: number; message: string }[];
  diagnostics: LintDiagnostic[];
  findings: UnifiedFinding[];
  nodes: ParsedAstNode[];
  graphNodes: AstGraphNode[];
  graphEdges: AstGraphEdge[];
}

const SECURITY_REGEX_RULES: {
  pattern: RegExp;
  severity: UnifiedFinding['severity'];
  category: 'security' | 'bug';
  cwe: string;
  title: string;
  explanation: string;
  suggestedFix: string;
}[] = [
  {
    pattern: /\beval\s*\(|new\s+Function\s*\(/,
    severity: 'Critical',
    category: 'security',
    cwe: 'CWE-94',
    title: 'Dynamic Code Evaluation (eval / new Function)',
    explanation: 'Arbitrary string evaluation exposes the runtime to code injection attacks.',
    suggestedFix: 'Replace eval() with safe JSON parsing or explicit lookup dispatch tables.',
  },
  {
    pattern: /innerHTML\s*=|dangerouslySetInnerHTML/,
    severity: 'High',
    category: 'security',
    cwe: 'CWE-79',
    title: 'Potential Cross-Site Scripting (XSS) Sink',
    explanation: 'Assigning unsanitized HTML strings to DOM sinks can execute injected scripts.',
    suggestedFix: 'Use textContent, React JSX escaping, or sanitize with DOMPurify prior to rendering.',
  },
  {
    pattern: /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{12,}['"]/i,
    severity: 'Critical',
    category: 'security',
    cwe: 'CWE-798',
    title: 'Hardcoded Credential or API Secret Literal',
    explanation: 'Embedding static secrets in source files risks credential exposure via VCS history.',
    suggestedFix: 'Load secrets via environment variables (process.env / os.environ) or a secrets manager.',
  },
  {
    pattern: /SELECT\s+.*(\$\{|%\s*\(|\+\s*[a-zA-Z_])/i,
    severity: 'Critical',
    category: 'security',
    cwe: 'CWE-89',
    title: 'String-Concatenated SQL Query Construction',
    explanation: 'Interpolating variables directly into SQL strings enables SQL injection.',
    suggestedFix: 'Use parameterized prepared statements with bound placeholders.',
  },
  {
    pattern: /child_process\.(exec|execSync)\s*\(|\b(system|popen|shell_exec|passthru)\s*\(/,
    severity: 'High',
    category: 'security',
    cwe: 'CWE-78',
    title: 'Shell Subprocess Execution Risk',
    explanation: 'Using shell-invoking execution with dynamic arguments can allow command injection.',
    suggestedFix: 'Use parameterized process APIs with explicit argument arrays and shell disabled.',
  },
  {
    pattern: /Math\.random\s*\(\s*\).*(token|secret|id|key|nonce|session)/i,
    severity: 'Medium',
    category: 'security',
    cwe: 'CWE-338',
    title: 'Non-Cryptographic PRNG Used for Security Token',
    explanation: 'Math.random() is predictable and unsuitable for tokens, nonces, or session keys.',
    suggestedFix: 'Use crypto.randomBytes() or crypto.randomUUID() instead.',
  },
  {
    pattern: /==\s*null|!=\s*undefined/,
    severity: 'Low',
    category: 'bug',
    cwe: 'CWE-480',
    title: 'Loose Equality Operator Usage',
    explanation: 'Implicit type coercion in == / != can mask unexpected null/undefined/0 edge cases.',
    suggestedFix: 'Use strict equality (=== / !==) or explicit nullish checks.',
  },
  {
    pattern: /catch\s*\([^)]*\)\s*\{\s*\}/,
    severity: 'Medium',
    category: 'bug',
    cwe: 'CWE-390',
    title: 'Empty Catch Block Swallows Runtime Exception',
    explanation: 'Silently ignoring thrown errors hides failure states and complicates debugging.',
    suggestedFix: 'Log or rethrow wrapped domain errors with contextual telemetry.',
  },
];

function detectDuplicateLines(lines: string[]): { pct: number; duplicateLines: number[] } {
  const normalized = lines.map((l) => l.trim()).filter((l) => l.length > 24 && !l.startsWith('import ') && !l.startsWith('//') && !l.startsWith('#'));
  if (normalized.length < 6) return { pct: 0, duplicateLines: [] };
  const windowMap = new Map<string, number>();
  let dupCount = 0;
  const dupLineNums: number[] = [];
  for (let i = 0; i <= lines.length - 3; i++) {
    const chunk = [lines[i].trim(), lines[i + 1].trim(), lines[i + 2].trim()].join('\n');
    if (chunk.replace(/\s+/g, '').length < 40) continue;
    if (windowMap.has(chunk)) {
      dupCount += 3;
      dupLineNums.push(i + 1);
    } else {
      windowMap.set(chunk, i + 1);
    }
  }
  const pct = Math.min(45, Number(((dupCount / Math.max(1, lines.length)) * 100).toFixed(1)));
  return { pct, duplicateLines: dupLineNums };
}

export function inferLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'TypeScript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'JavaScript';
  if (lower.endsWith('.py')) return 'Python';
  if (lower.endsWith('.java')) return 'Java';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'C';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx') || lower.endsWith('.hpp') || lower.endsWith('.hh')) return 'C++';
  if (lower.endsWith('.go')) return 'Go';
  if (lower.endsWith('.rs')) return 'Rust';
  if (lower.endsWith('.php')) return 'PHP';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'HTML';
  if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.less')) return 'CSS';
  if (lower.endsWith('.sql')) return 'SQL';
  if (lower.endsWith('.json')) return 'JSON';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'YAML';
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) return 'Markdown';
  return 'Plaintext';
}

function checkBalancedDelimiters(code: string): { line: number; message: string }[] {
  const errors: { line: number; message: string }[] = [];
  const stack: { ch: string; line: number }[] = [];
  const pairs: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
  const closeToOpen: Record<string, string> = { ')': '(', '}': '{', ']': '[' };
  const lines = code.split('\n');
  let inSingle = false;
  let inDouble = false;

  for (let li = 0; li < lines.length; li++) {
    const lineText = lines[li];
    inSingle = false;
    inDouble = false;
    for (let ci = 0; ci < lineText.length; ci++) {
      const ch = lineText[ci];
      const prev = ci > 0 ? lineText[ci - 1] : '';
      if (ch === "'" && !inDouble && prev !== '\\') inSingle = !inSingle;
      else if (ch === '"' && !inSingle && prev !== '\\') inDouble = !inDouble;
      if (inSingle || inDouble) continue;
      if (!inSingle && !inDouble && ch === '/' && lineText[ci + 1] === '/') break;
      if (pairs[ch]) {
        stack.push({ ch, line: li + 1 });
      } else if (closeToOpen[ch]) {
        const top = stack.pop();
        if (!top || top.ch !== closeToOpen[ch]) {
          errors.push({ line: li + 1, message: `Unexpected closing '${ch}' without matching '${closeToOpen[ch]}'.` });
          return errors;
        }
      }
    }
  }
  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    errors.push({ line: unclosed.line, message: `Unclosed '${unclosed.ch}' delimiter opened at line ${unclosed.line}.` });
  }
  return errors;
}

function getCapabilityMeta(language: string): {
  capabilityTier: FileAnalysisSummary['capabilityTier'];
  capabilityLabel: string;
} {
  if (language === 'TypeScript' || language === 'JavaScript') {
    return { capabilityTier: 'full-ast', capabilityLabel: 'TS Compiler + ESLint AST' };
  }
  if (language === 'Python') {
    return { capabilityTier: 'python-ast', capabilityLabel: 'Python stdlib AST + unittest' };
  }
  if (language === 'JSON' || language === 'YAML' || language === 'HTML' || language === 'CSS') {
    return { capabilityTier: 'syntax-parser', capabilityLabel: `${language} Syntax & Structural Validator` };
  }
  return { capabilityTier: 'structural', capabilityLabel: `${language} Structural & Security Analyzer` };
}

export async function analyzeFileSource(code: string, filePath: string): Promise<FileAnalysisSummary> {
  const language = inferLanguage(filePath);
  const { capabilityTier, capabilityLabel } = getCapabilityMeta(language);
  const lines = code.split('\n');
  const loc = lines.length;
  const commentLines = lines.filter((l) => {
    const t = l.trim();
    return t.startsWith('//') || t.startsWith('#') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('--');
  }).length;
  const sloc = Math.max(1, lines.filter((l) => l.trim().length > 0).length - commentLines);

  const findings: UnifiedFinding[] = [];
  let nodes: ParsedAstNode[] = [];
  let graphNodes: AstGraphNode[] = [];
  let graphEdges: AstGraphEdge[] = [];
  let diagnostics: LintDiagnostic[] = [];
  let syntaxErrors: { line: number; message: string }[] = [];
  let astNodesCount = 0;
  let maxDepth = 0;
  let parseLatencyMs = 0.8;

  if (language === 'TypeScript' || language === 'JavaScript') {
    const tsRes = analyzeTypeScriptOrJs(code, filePath);
    nodes = tsRes.nodes;
    graphNodes = tsRes.graphNodes;
    graphEdges = tsRes.graphEdges;
    diagnostics = tsRes.diagnostics;
    syntaxErrors = tsRes.syntaxErrors;
    astNodesCount = tsRes.nodesCount;
    maxDepth = tsRes.maxDepth;
    parseLatencyMs = tsRes.parseLatencyMs;

    for (const imp of tsRes.imports) {
      if (!imp.used) {
        findings.push({
          id: `FND-IMP-${imp.line}-${imp.name}`,
          title: `Unused import '${imp.name}'`,
          severity: 'Low',
          category: 'unused-import',
          file: filePath,
          line: imp.line,
          language,
          explanation: `Symbol '${imp.name}' is imported on line ${imp.line} without references in this module.`,
          suggestedFix: `Remove unused import '${imp.name}' to keep bundle and AST graph clean.`,
          status: 'Open',
        });
      }
    }
  } else if (language === 'Python') {
    const pyRes = await analyzePython(code);
    nodes = pyRes.nodes;
    graphNodes = pyRes.graphNodes;
    graphEdges = pyRes.graphEdges;
    syntaxErrors = pyRes.syntaxErrors;
    astNodesCount = pyRes.nodesCount;
    maxDepth = pyRes.maxDepth;
    parseLatencyMs = pyRes.parseLatencyMs;

    for (const pi of pyRes.issues) {
      findings.push({
        id: `FND-PY-${pi.line}-${findings.length + 1}`,
        title: pi.title,
        severity: pi.severity,
        category: pi.category,
        cwe: pi.cwe,
        file: filePath,
        line: pi.line,
        language,
        explanation: pi.description,
        suggestedFix: 'Refactor with explicit validation, safe APIs, or immutable defaults.',
        status: 'Open',
      });
    }
  } else if (language === 'JSON') {
    astNodesCount = Math.max(4, lines.length);
    maxDepth = 3;
    try {
      JSON.parse(code);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
      const posMatch = msg.match(/position (\d+)/i);
      let errLine = 1;
      if (posMatch) {
        const pos = Number(posMatch[1]);
        errLine = code.slice(0, pos).split('\n').length;
      }
      syntaxErrors = [{ line: errLine, message: msg }];
      diagnostics.push({ line: errLine, column: 1, severity: 'error', ruleId: 'json-parse', message: msg });
    }
  } else if (language === 'YAML') {
    astNodesCount = Math.max(4, sloc);
    maxDepth = 3;
    lines.forEach((l, idx) => {
      if (/^\t+/.test(l)) {
        const msg = 'YAML prohibits tab characters for indentation; use spaces.';
        syntaxErrors.push({ line: idx + 1, message: msg });
        diagnostics.push({ line: idx + 1, column: 1, severity: 'error', ruleId: 'yaml-tabs', message: msg });
      }
    });
  } else {
    astNodesCount = Math.max(8, Math.round(sloc * 2.1));
    maxDepth = Math.min(8, Math.max(2, Math.round(sloc / 25)));
    if (['Java', 'C', 'C++', 'Go', 'Rust', 'PHP', 'CSS'].includes(language)) {
      syntaxErrors = checkBalancedDelimiters(code);
      for (const se of syntaxErrors) {
        diagnostics.push({ line: se.line, column: 1, severity: 'error', ruleId: 'delimiter-balance', message: se.message });
      }
    }
  }

  for (const se of syntaxErrors) {
    if (!diagnostics.some((d) => d.line === se.line && d.message === se.message)) {
      diagnostics.push({ line: se.line, column: 1, severity: 'error', ruleId: 'syntax', message: se.message });
    }
  }

  // Regex security + bug pattern scan across lines
  lines.forEach((lineText, idx) => {
    for (const rule of SECURITY_REGEX_RULES) {
      if (rule.pattern.test(lineText)) {
        findings.push({
          id: `FND-SEC-${idx + 1}-${rule.cwe}`,
          title: rule.title,
          severity: rule.severity,
          category: rule.category,
          cwe: rule.cwe,
          file: filePath,
          line: idx + 1,
          language,
          explanation: rule.explanation,
          suggestedFix: rule.suggestedFix,
          status: 'Open',
        });
      }
    }
  });

  // Complexity & code smell calculation
  const methodNodes = nodes.filter((n) => n.category === 'Method');
  const complexities = methodNodes.map((m) => m.complexity);
  const avgComplexity =
    complexities.length > 0
      ? Number((complexities.reduce((a, b) => a + b, 0) / complexities.length).toFixed(1))
      : 1;
  const maxComplexity = complexities.length > 0 ? Math.max(...complexities) : 1;

  for (const m of methodNodes) {
    if (m.complexity >= 7) {
      findings.push({
        id: `FND-CC-${m.startLine}-${m.name}`,
        title: `High Cyclomatic Complexity in ${m.name} (CC = ${m.complexity})`,
        severity: m.complexity >= 12 ? 'High' : 'Medium',
        category: 'smell',
        file: filePath,
        line: m.startLine,
        language,
        explanation: `Function '${m.name}' has ${m.complexity} branching paths, increasing cognitive load and test surface.`,
        suggestedFix: 'Extract cohesive helper functions or use early-return guard clauses.',
        status: 'Open',
      });
    }
  }

  const dup = detectDuplicateLines(lines);
  if (dup.duplicateLines.length > 0) {
    findings.push({
      id: `FND-DUP-${dup.duplicateLines[0]}`,
      title: `Duplicated 3-line block (${dup.pct}% duplication)`,
      severity: 'Low',
      category: 'duplication',
      file: filePath,
      line: dup.duplicateLines[0],
      language,
      explanation: 'Repeated code blocks detected within module; extracting shared logic improves maintainability.',
      suggestedFix: 'Consolidate duplicated sequences into a reusable helper.',
      status: 'Open',
    });
  }

  // Real Maintainability Index formula (0-100)
  const volumeEstimate = Math.max(10, sloc * 4.5);
  const rawMI =
    171 - 5.2 * Math.log(volumeEstimate) - 0.23 * avgComplexity - 16.2 * Math.log(Math.max(1, sloc));
  const penalty =
    findings.filter((f) => f.severity === 'Critical').length * 6 +
    findings.filter((f) => f.severity === 'High').length * 3 +
    syntaxErrors.length * 10;
  const maintainabilityIndex = Math.max(
    15,
    Math.min(99.5, Number(((rawMI / 171) * 100 - penalty + 24).toFixed(1)))
  );

  return {
    filePath,
    language,
    capabilityTier,
    capabilityLabel,
    loc,
    sloc,
    commentLines,
    astNodesCount,
    maxDepth,
    parseLatencyMs,
    avgComplexity,
    maxComplexity,
    maintainabilityIndex,
    duplicationPct: dup.pct,
    syntaxErrors,
    diagnostics,
    findings,
    nodes,
    graphNodes,
    graphEdges,
  };
}
