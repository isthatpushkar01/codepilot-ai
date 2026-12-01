import { transformSync } from 'esbuild';
import { Linter, type Rule } from 'eslint';
import { createScanner, SyntaxKind, LanguageVariant } from 'typescript/unstable/ast';

export interface ParsedAstNode {
  id: string;
  kind: string;
  category: 'Program' | 'Method' | 'Class' | 'Variable' | 'Condition' | 'Import';
  name: string;
  range: string;
  startLine: number;
  endLine: number;
  depth: number;
  maxDepth: number;
  parentNode: string;
  complexity: number;
  sourceSlice: string;
  badges: string[];
}

export interface AstGraphNode {
  id: string;
  label: string;
  kind: string;
  category: ParsedAstNode['category'];
  line: number;
  complexity: number;
  parentId: string | null;
}

export interface AstGraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface LintDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  ruleId: string;
  message: string;
}

export interface TsParseResult {
  language: 'TypeScript' | 'JavaScript';
  nodesCount: number;
  maxDepth: number;
  parseLatencyMs: number;
  syntaxErrors: { line: number; message: string }[];
  diagnostics: LintDiagnostic[];
  nodes: ParsedAstNode[];
  graphNodes: AstGraphNode[];
  graphEdges: AstGraphEdge[];
  functionsCount: number;
  imports: { name: string; line: number; used: boolean }[];
}

interface EstreeNode {
  type: string;
  loc?: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
  id?: { name?: string } | null;
  key?: { name?: string; value?: string | number } | null;
  source?: { value?: string };
  async?: boolean;
  declarations?: { id?: { name?: string } }[];
  argument?: EstreeNode | null;
  test?: EstreeNode | null;
  operator?: string;
  [key: string]: unknown;
}

const linter = new Linter();

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeVlqMappingsLineMap(mappings: string): Map<number, number> {
  const lineMap = new Map<number, number>();
  const genLines = mappings.split(';');
  let origLine = 0;

  for (let genLineIdx = 0; genLineIdx < genLines.length; genLineIdx++) {
    const segs = genLines[genLineIdx].split(',').filter(Boolean);
    let mapped = false;
    for (const seg of segs) {
      let i = 0;
      const values: number[] = [];
      while (i < seg.length) {
        let result = 0;
        let shift = 0;
        let continuation = true;
        while (continuation && i < seg.length) {
          const digit = BASE64_CHARS.indexOf(seg[i++]);
          if (digit === -1) break;
          continuation = (digit & 32) !== 0;
          result += (digit & 31) << shift;
          shift += 5;
        }
        const neg = (result & 1) === 1;
        const val = result >> 1;
        values.push(neg ? -val : val);
      }
      if (values.length >= 4) {
        // values[0]: genCol, values[1]: srcIdx, values[2]: origLine delta, values[3]: origCol delta
        origLine += values[2];
        if (!mapped) {
          lineMap.set(genLineIdx + 1, origLine + 1);
          mapped = true;
        }
      }
    }
    if (!mapped) {
      lineMap.set(genLineIdx + 1, Math.max(1, origLine + 1));
    }
  }
  return lineMap;
}

function scanTsTokensForSymbols(code: string, isJsx: boolean) {
  const scanner = createScanner(
    true,
    isJsx ? LanguageVariant.JSX : LanguageVariant.Standard,
    code
  );
  const lines = code.split('\n');
  const lineOffsets: number[] = [0];
  for (let i = 0; i < lines.length; i++) {
    lineOffsets.push(lineOffsets[i] + lines[i].length + 1);
  }
  const getLineOfPos = (pos: number): number => {
    let lo = 0;
    let hi = lines.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineOffsets[mid] <= pos && pos < lineOffsets[mid + 1]) return mid + 1;
      if (lineOffsets[mid] > pos) hi = mid - 1;
      else lo = mid + 1;
    }
    return 1;
  };

  const idFreq = new Map<string, number>();
  const imports: { name: string; line: number; used: boolean }[] = [];
  const typeNodes: { name: string; kind: 'InterfaceDeclaration' | 'TypeAliasDeclaration'; line: number }[] = [];

  let token = scanner.scan();
  let inImport = false;
  let importClauseDone = false;
  let expectDeclName: 'InterfaceDeclaration' | 'TypeAliasDeclaration' | null = null;
  let skipNextTypeKeyword = false;

  while (token !== SyntaxKind.EndOfFile) {
    const val = scanner.getTokenText();
    const pos = scanner.getTokenStart();
    const line = getLineOfPos(pos);

    if (token === SyntaxKind.Identifier) {
      idFreq.set(val, (idFreq.get(val) || 0) + 1);
    }

    if (token === SyntaxKind.ImportKeyword) {
      inImport = true;
      importClauseDone = false;
      skipNextTypeKeyword = false;
    } else if (inImport) {
      if (token === SyntaxKind.SemicolonToken || token === SyntaxKind.FromKeyword) {
        if (token === SyntaxKind.FromKeyword) importClauseDone = true;
        if (token === SyntaxKind.SemicolonToken) inImport = false;
      } else if (!importClauseDone) {
        if (token === SyntaxKind.TypeKeyword) {
          skipNextTypeKeyword = true;
        } else if (token === SyntaxKind.AsKeyword) {
          // alias replaces previous specifier name
          skipNextTypeKeyword = false;
        } else if (token === SyntaxKind.Identifier) {
          if (!skipNextTypeKeyword || val !== 'type') {
            imports.push({ name: val, line, used: false });
          }
          skipNextTypeKeyword = false;
        }
      } else if (token === SyntaxKind.StringLiteral || token === SyntaxKind.NewLineTrivia) {
        if (token === SyntaxKind.StringLiteral) inImport = false;
      }
    }

    if (expectDeclName && token === SyntaxKind.Identifier) {
      typeNodes.push({ name: val, kind: expectDeclName, line });
      expectDeclName = null;
    } else if (token === SyntaxKind.InterfaceKeyword) {
      expectDeclName = 'InterfaceDeclaration';
    } else if (token === SyntaxKind.TypeKeyword && !inImport) {
      expectDeclName = 'TypeAliasDeclaration';
    } else if (expectDeclName && token !== SyntaxKind.WhitespaceTrivia) {
      expectDeclName = null;
    }

    token = scanner.scan();
  }

  for (const imp of imports) {
    imp.used = (idFreq.get(imp.name) || 0) > 1;
  }

  return { imports, typeNodes };
}

function classifyEstreeCategory(type: string): ParsedAstNode['category'] {
  if (type === 'Program') return 'Program';
  if (type === 'ImportDeclaration') return 'Import';
  if (type === 'ClassDeclaration') return 'Class';
  if (
    type === 'FunctionDeclaration' ||
    type === 'FunctionExpression' ||
    type === 'ArrowFunctionExpression' ||
    type === 'MethodDefinition'
  ) {
    return 'Method';
  }
  if (
    type === 'IfStatement' ||
    type === 'SwitchStatement' ||
    type === 'ForStatement' ||
    type === 'ForOfStatement' ||
    type === 'ForInStatement' ||
    type === 'WhileStatement' ||
    type === 'CatchClause' ||
    type === 'ThrowStatement' ||
    type === 'ReturnStatement'
  ) {
    return 'Condition';
  }
  return 'Variable';
}

function getEstreeNodeName(node: EstreeNode, fileName: string): string {
  if (node.type === 'Program') return fileName;
  if (node.type === 'ImportDeclaration') return String(node.source?.value || 'module');
  if (node.type === 'ClassDeclaration' || node.type === 'FunctionDeclaration') {
    return node.id?.name || 'anonymous';
  }
  if (node.type === 'MethodDefinition') {
    return String(node.key?.name || node.key?.value || 'method');
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations?.[0]?.id?.name || 'variable';
  }
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    return node.id?.name || 'arrowFn';
  }
  if (node.type === 'IfStatement') return 'if (condition)';
  if (node.type === 'ReturnStatement') return node.argument ? 'return <expr>' : 'return';
  if (node.type === 'ThrowStatement') return 'throw <error>';
  return node.type;
}

const AST_CHILD_KEYS = [
  'body',
  'declarations',
  'init',
  'expression',
  'consequent',
  'alternate',
  'block',
  'handler',
  'finalizer',
  'cases',
  'argument',
  'arguments',
  'callee',
  'left',
  'right',
  'test',
  'update',
  'declaration',
  'value',
  'elements',
  'properties',
  'children',
  'openingElement',
];

function computeEstreeComplexity(root: EstreeNode): number {
  let cc = 1;
  const visited = new Set<object>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);
    const n = node as EstreeNode;
    if (
      n.type === 'IfStatement' ||
      n.type === 'ConditionalExpression' ||
      n.type === 'ForStatement' ||
      n.type === 'ForInStatement' ||
      n.type === 'ForOfStatement' ||
      n.type === 'WhileStatement' ||
      n.type === 'DoWhileStatement' ||
      n.type === 'CatchClause' ||
      n.type === 'SwitchCase'
    ) {
      cc += 1;
    } else if (
      n.type === 'LogicalExpression' &&
      (n.operator === '&&' || n.operator === '||' || n.operator === '??')
    ) {
      cc += 1;
    }
    for (const k of AST_CHILD_KEYS) {
      if (k in n && n[k]) walk(n[k]);
    }
  }

  for (const k of AST_CHILD_KEYS) {
    if (k in root && root[k]) walk(root[k]);
  }
  return cc;
}

const INTERESTING_ESTREE_TYPES = new Set([
  'Program',
  'ImportDeclaration',
  'ClassDeclaration',
  'FunctionDeclaration',
  'MethodDefinition',
  'VariableDeclaration',
  'IfStatement',
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'ThrowStatement',
  'ReturnStatement',
]);

export function analyzeTypeScriptOrJs(code: string, filePath = 'module.ts'): TsParseResult {
  const start = performance.now();
  const isJs = /\.(jsx?|mjs|cjs)$/i.test(filePath);
  const isTsx = /\.tsx$/i.test(filePath);
  const isJsx = /\.(tsx|jsx)$/i.test(filePath);
  const loader = isTsx ? 'tsx' : filePath.endsWith('.jsx') ? 'jsx' : isJs ? 'js' : 'ts';

  const syntaxErrors: { line: number; message: string }[] = [];
  let transformedCode = code;
  let lineMap = new Map<number, number>();

  // Step 1: Validate syntax & strip TypeScript annotations using esbuild
  try {
    const out = transformSync(code, {
      loader,
      jsx: 'preserve',
      sourcemap: 'external',
      sourcefile: filePath,
      tsconfigRaw: {
        compilerOptions: {
          verbatimModuleSyntax: true,
        },
      },
    });
    transformedCode = out.code;
    if (out.map) {
      const parsedMap = JSON.parse(out.map) as { mappings?: string };
      if (parsedMap.mappings) {
        lineMap = decodeVlqMappingsLineMap(parsedMap.mappings);
      }
    }
  } catch (err: unknown) {
    const esErr = err as { errors?: { location?: { line?: number }; text?: string }[]; message?: string };
    if (Array.isArray(esErr.errors) && esErr.errors.length > 0) {
      for (const e of esErr.errors) {
        syntaxErrors.push({
          line: e.location?.line || 1,
          message: e.text || 'Syntax error',
        });
      }
    } else {
      syntaxErrors.push({
        line: 1,
        message: esErr.message || 'Syntax validation failed',
      });
    }
  }

  // Fallback without verbatimModuleSyntax if inline type imports confused esbuild preservation
  if (syntaxErrors.length === 0 && !isJs) {
    try {
      const stripped = transformSync(code, {
        loader,
        jsx: 'preserve',
        sourcemap: 'external',
        sourcefile: filePath,
      });
      transformedCode = stripped.code;
      if (stripped.map) {
        const parsedMap = JSON.parse(stripped.map) as { mappings?: string };
        if (parsedMap.mappings) {
          lineMap = decodeVlqMappingsLineMap(parsedMap.mappings);
        }
      }
    } catch {
      // keep earlier result
    }
  }

  const mapLine = (genLine: number): number => {
    return lineMap.get(genLine) || Math.min(code.split('\n').length, Math.max(1, genLine));
  };

  // Step 2: Scan original TS/JS tokens for accurate unused-import & interface metadata
  const tokenScan = scanTsTokensForSymbols(code, isJsx);

  // Step 3: Run ESLint + custom AST extraction rule over parsed ESTree AST
  let totalNodes = 0;
  let maxDepth = 0;
  let functionsCount = 0;
  const parsedNodes: ParsedAstNode[] = [];
  const graphNodes: AstGraphNode[] = [];
  const graphEdges: AstGraphEdge[] = [];
  const origLines = code.split('\n');
  const shortFileName = filePath.split('/').pop() || 'Program';

  const astCollectorRule: Rule.RuleModule = {
    meta: { type: 'problem', schema: [] },
    create(context) {
      return {
        Program(programNode) {
          let seq = 0;
          const visited = new Set<object>();

          function walk(
            node: unknown,
            depth: number,
            parentId: string | null,
            parentLabel: string
          ) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
              for (const item of node) walk(item, depth, parentId, parentLabel);
              return;
            }
            if (visited.has(node)) return;
            visited.add(node);

            const est = node as EstreeNode;
            if (!est.type) return;

            totalNodes += 1;
            if (depth > maxDepth) maxDepth = depth;

            if (
              est.type === 'FunctionDeclaration' ||
              est.type === 'MethodDefinition' ||
              est.type === 'ArrowFunctionExpression'
            ) {
              functionsCount += 1;
            }

            let nextParentId = parentId;
            let nextParentLabel = parentLabel;

            if (INTERESTING_ESTREE_TYPES.has(est.type) && parsedNodes.length < 48) {
              seq += 1;
              const id = `ast-${seq}`;
              const startLine = mapLine(est.loc?.start.line || 1);
              const endLine = Math.max(startLine, mapLine(est.loc?.end.line || startLine));
              const startCol = (est.loc?.start.column || 0) + 1;
              const endCol = (est.loc?.end.column || 0) + 1;
              const category = classifyEstreeCategory(est.type);
              const name = getEstreeNodeName(est, shortFileName);
              const complexity =
                category === 'Method' || category === 'Program' || category === 'Class'
                  ? computeEstreeComplexity(est)
                  : 1;
              const sliceEnd = Math.min(origLines.length, startLine + 12);
              const sourceSlice = origLines.slice(startLine - 1, sliceEnd).join('\n');

              const badges: string[] = [];
              if (est.async) badges.push('Async');
              if (origLines[startLine - 1]?.trim().startsWith('export ')) badges.push('Exported');
              if (complexity > 6) badges.push(`High CC (${complexity})`);

              parsedNodes.push({
                id,
                kind: est.type,
                category,
                name,
                range: `L${startLine}:C${startCol} → L${endLine}:C${endCol}`,
                startLine,
                endLine,
                depth,
                maxDepth: 0,
                parentNode: parentLabel,
                complexity,
                sourceSlice,
                badges,
              });

              if (graphNodes.length < 32) {
                graphNodes.push({
                  id,
                  label: name,
                  kind: est.type,
                  category,
                  line: startLine,
                  complexity,
                  parentId,
                });
                if (parentId) {
                  graphEdges.push({
                    id: `edge-${parentId}-${id}`,
                    source: parentId,
                    target: id,
                    label:
                      category === 'Method'
                        ? 'defines'
                        : category === 'Condition'
                        ? 'branches'
                        : undefined,
                  });
                }
                nextParentId = id;
              }
              nextParentLabel = name;
            }

            for (const key of AST_CHILD_KEYS) {
              if (key in est && est[key]) {
                walk(est[key], depth + 1, nextParentId, nextParentLabel);
              }
            }
          }

          walk(programNode, 0, null, 'Root');

          // Append TypeScript interface / type alias nodes scanned from original source
          for (const tNode of tokenScan.typeNodes.slice(0, 8)) {
            if (parsedNodes.length >= 48) break;
            seq += 1;
            const id = `ast-${seq}`;
            const sliceEnd = Math.min(origLines.length, tNode.line + 6);
            parsedNodes.push({
              id,
              kind: tNode.kind,
              category: 'Class',
              name: tNode.name,
              range: `L${tNode.line}:C1 → L${tNode.line}:C40`,
              startLine: tNode.line,
              endLine: tNode.line,
              depth: 1,
              maxDepth: 0,
              parentNode: shortFileName,
              complexity: 1,
              sourceSlice: origLines.slice(tNode.line - 1, sliceEnd).join('\n'),
              badges: ['TypeScript'],
            });
          }

          for (const n of parsedNodes) {
            n.maxDepth = maxDepth;
          }
        },
      };
    },
  };

  let diagnostics: LintDiagnostic[] = [];
  if (syntaxErrors.length === 0) {
    try {
      const messages = linter.verify(transformedCode, [
        {
          plugins: {
            codepilot: {
              rules: {
                'ast-collect': astCollectorRule,
              },
            },
          },
          languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parserOptions: {
              ecmaFeatures: { jsx: isJsx },
            },
          },
          rules: {
            'codepilot/ast-collect': 'warn',
            'no-eval': 'error',
            'no-implied-eval': 'error',
            'no-debugger': 'error',
            'no-var': 'warn',
            'prefer-const': 'warn',
            eqeqeq: 'warn',
            'no-unused-vars': 'warn',
          },
        },
      ]);

      diagnostics = messages
        .filter((m) => m.ruleId !== 'codepilot/ast-collect')
        .map((m) => ({
          line: mapLine(m.line || 1),
          column: m.column || 1,
          severity: m.severity === 2 ? 'error' : 'warning',
          ruleId: m.ruleId || 'syntax',
          message: m.message,
        }));
    } catch {
      // Fallback node summary when ESLint encounters exotic syntax
    }
  }

  // Ensure Program node exists even on partial parse errors
  if (parsedNodes.length === 0) {
    parsedNodes.push({
      id: 'ast-1',
      kind: 'SourceFile',
      category: 'Program',
      name: shortFileName,
      range: `L1:C1 → L${origLines.length}:C1`,
      startLine: 1,
      endLine: origLines.length,
      depth: 0,
      maxDepth: Math.max(1, maxDepth),
      parentNode: 'Root',
      complexity: 1,
      sourceSlice: origLines.slice(0, Math.min(12, origLines.length)).join('\n'),
      badges: syntaxErrors.length > 0 ? ['SyntaxError'] : [],
    });
    graphNodes.push({
      id: 'ast-1',
      label: shortFileName,
      kind: 'SourceFile',
      category: 'Program',
      line: 1,
      complexity: 1,
      parentId: null,
    });
    totalNodes = Math.max(1, totalNodes);
    maxDepth = Math.max(1, maxDepth);
  }

  const parseLatencyMs = Math.max(0.4, Number((performance.now() - start).toFixed(2)));

  return {
    language: isJs ? 'JavaScript' : 'TypeScript',
    nodesCount: totalNodes,
    maxDepth,
    parseLatencyMs,
    syntaxErrors,
    diagnostics,
    nodes: parsedNodes,
    graphNodes,
    graphEdges,
    functionsCount,
    imports: tokenScan.imports,
  };
}
