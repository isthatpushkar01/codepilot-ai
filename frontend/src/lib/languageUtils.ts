export interface LanguageSpec {
  id: string;
  label: string;
  monacoId: string;
  extensions: string[];
  badge: string;
  capabilityTier: 'full-ast' | 'python-ast' | 'syntax-parser' | 'structural';
  capabilityLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageSpec[] = [
  {
    id: 'TypeScript',
    label: 'TypeScript',
    monacoId: 'typescript',
    extensions: ['.ts', '.tsx', '.mts', '.cts'],
    badge: 'TS',
    capabilityTier: 'full-ast',
    capabilityLabel: 'TS Compiler + ESLint AST',
  },
  {
    id: 'JavaScript',
    label: 'JavaScript',
    monacoId: 'javascript',
    extensions: ['.js', '.jsx', '.mjs', '.cjs'],
    badge: 'JS',
    capabilityTier: 'full-ast',
    capabilityLabel: 'ESLint + ESTree AST',
  },
  {
    id: 'Python',
    label: 'Python',
    monacoId: 'python',
    extensions: ['.py'],
    badge: 'PY',
    capabilityTier: 'python-ast',
    capabilityLabel: 'Python stdlib AST + unittest',
  },
  {
    id: 'Java',
    label: 'Java',
    monacoId: 'java',
    extensions: ['.java'],
    badge: 'JAVA',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Security Rules',
  },
  {
    id: 'C',
    label: 'C',
    monacoId: 'c',
    extensions: ['.c', '.h'],
    badge: 'C',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Safety Rules',
  },
  {
    id: 'C++',
    label: 'C++',
    monacoId: 'cpp',
    extensions: ['.cpp', '.cc', '.cxx', '.hpp', '.hh'],
    badge: 'CPP',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Safety Rules',
  },
  {
    id: 'Go',
    label: 'Go',
    monacoId: 'go',
    extensions: ['.go'],
    badge: 'GO',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Security Rules',
  },
  {
    id: 'Rust',
    label: 'Rust',
    monacoId: 'rust',
    extensions: ['.rs'],
    badge: 'RS',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Safety Rules',
  },
  {
    id: 'PHP',
    label: 'PHP',
    monacoId: 'php',
    extensions: ['.php'],
    badge: 'PHP',
    capabilityTier: 'structural',
    capabilityLabel: 'Structural + Security Rules',
  },
  {
    id: 'HTML',
    label: 'HTML',
    monacoId: 'html',
    extensions: ['.html', '.htm'],
    badge: 'HTML',
    capabilityTier: 'syntax-parser',
    capabilityLabel: 'Tag & XSS Sink Validator',
  },
  {
    id: 'CSS',
    label: 'CSS',
    monacoId: 'css',
    extensions: ['.css', '.scss', '.less'],
    badge: 'CSS',
    capabilityTier: 'syntax-parser',
    capabilityLabel: 'Brace & Rule Validator',
  },
  {
    id: 'SQL',
    label: 'SQL',
    monacoId: 'sql',
    extensions: ['.sql'],
    badge: 'SQL',
    capabilityTier: 'structural',
    capabilityLabel: 'SQL Syntax & Injection Check',
  },
  {
    id: 'JSON',
    label: 'JSON',
    monacoId: 'json',
    extensions: ['.json'],
    badge: 'JSON',
    capabilityTier: 'syntax-parser',
    capabilityLabel: 'Strict JSON Parser',
  },
  {
    id: 'YAML',
    label: 'YAML',
    monacoId: 'yaml',
    extensions: ['.yml', '.yaml'],
    badge: 'YAML',
    capabilityTier: 'syntax-parser',
    capabilityLabel: 'Indentation & Key Validator',
  },
  {
    id: 'Markdown',
    label: 'Markdown',
    monacoId: 'markdown',
    extensions: ['.md', '.mdx'],
    badge: 'MD',
    capabilityTier: 'structural',
    capabilityLabel: 'Markdown Structure Check',
  },
];

export function detectLanguageFromPath(filePath: string): LanguageSpec {
  const lower = (filePath || '').toLowerCase();
  for (const spec of SUPPORTED_LANGUAGES) {
    if (spec.extensions.some((ext) => lower.endsWith(ext))) {
      return spec;
    }
  }
  return SUPPORTED_LANGUAGES[0];
}

export function getMonacoLanguageId(languageOrPath: string): string {
  const byId = SUPPORTED_LANGUAGES.find(
    (s) => s.id.toLowerCase() === (languageOrPath || '').toLowerCase()
  );
  if (byId) return byId.monacoId;
  return detectLanguageFromPath(languageOrPath).monacoId;
}
