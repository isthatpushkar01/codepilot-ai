import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { ParsedAstNode, AstGraphNode, AstGraphEdge } from './tsAnalyzer.js';

const execFileAsync = promisify(execFile);

export interface PythonIssue {
  line: number;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  category: 'security' | 'bug' | 'smell' | 'unused-import';
  cwe?: string;
  title: string;
  description: string;
}

export interface PythonParseResult {
  language: 'Python';
  nodesCount: number;
  maxDepth: number;
  parseLatencyMs: number;
  syntaxErrors: { line: number; message: string }[];
  nodes: ParsedAstNode[];
  graphNodes: AstGraphNode[];
  graphEdges: AstGraphEdge[];
  functionsCount: number;
  issues: PythonIssue[];
  imports: { name: string; line: number; used: boolean }[];
}

const PY_AST_SCRIPT = `
import ast, json, sys, time

t0 = time.perf_counter()
code = sys.stdin.read()
lines = code.splitlines()

try:
    tree = ast.parse(code)
except SyntaxError as e:
    print(json.dumps({
        "syntaxErrors": [{"line": e.lineno or 1, "message": e.msg}],
        "nodesCount": 0,
        "maxDepth": 0,
        "nodes": [],
        "graphNodes": [],
        "graphEdges": [],
        "functionsCount": 0,
        "issues": [],
        "imports": []
    }))
    sys.exit(0)

total_nodes = 0
max_depth = 0
functions_count = 0
parsed_nodes = []
graph_nodes = []
graph_edges = []
issues = []
imported = []
used_names = set()

for n in ast.walk(tree):
    if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load):
        used_names.add(n.id)
    elif isinstance(n, ast.Attribute):
        # mark base name used
        cur = n
        while isinstance(cur, ast.Attribute):
            cur = cur.value
        if isinstance(cur, ast.Name):
            used_names.add(cur.id)

def complexity(fn_node):
    cc = 1
    for ch in ast.walk(fn_node):
        if isinstance(ch, (ast.If, ast.While, ast.For, ast.AsyncFor, ast.ExceptHandler, ast.With, ast.AsyncWith, ast.IfExp)):
            cc += 1
        elif isinstance(ch, ast.BoolOp):
            cc += max(1, len(ch.values) - 1)
    return cc

seq = 0
def walk(node, depth, parent_id, parent_name):
    global total_nodes, max_depth, functions_count, seq
    total_nodes += 1
    if depth > max_depth:
        max_depth = depth

    interesting = isinstance(node, (ast.Module, ast.Import, ast.ImportFrom, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef, ast.If, ast.For, ast.While, ast.Try, ast.Return, ast.Raise))
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        functions_count += 1
        # Check mutable default args
        for d in node.args.defaults:
            if isinstance(d, (ast.List, ast.Dict, ast.Set)):
                issues.append({
                    "line": getattr(node, "lineno", 1),
                    "severity": "High",
                    "category": "bug",
                    "cwe": "CWE-665",
                    "title": f"Mutable default argument in {node.name}()",
                    "description": "Mutable default list/dict/set persists across calls and causes state leakage."
                })

    if isinstance(node, ast.Import):
        for alias in node.names:
            nm = alias.asname or alias.name.split(".")[0]
            used = nm in used_names
            imported.append({"name": nm, "line": node.lineno, "used": used})
            if not used:
                issues.append({
                    "line": node.lineno,
                    "severity": "Low",
                    "category": "unused-import",
                    "title": f"Unused import '{nm}'",
                    "description": "Import is not referenced anywhere in the module scope."
                })
    elif isinstance(node, ast.ImportFrom):
        for alias in node.names:
            if alias.name == "*":
                continue
            nm = alias.asname or alias.name
            used = nm in used_names
            imported.append({"name": nm, "line": node.lineno, "used": used})
            if not used:
                issues.append({
                    "line": node.lineno,
                    "severity": "Low",
                    "category": "unused-import",
                    "title": f"Unused from-import '{nm}'",
                    "description": "Imported symbol is never used."
                })

    # Security checks on AST calls & handlers
    if isinstance(node, ast.Call):
        fn_name = ""
        if isinstance(node.func, ast.Name):
            fn_name = node.func.id
        elif isinstance(node.func, ast.Attribute):
            base = node.func.value.id if isinstance(node.func.value, ast.Name) else ""
            fn_name = f"{base}.{node.func.attr}" if base else node.func.attr
        if fn_name in ("eval", "exec"):
            issues.append({
                "line": node.lineno,
                "severity": "Critical",
                "category": "security",
                "cwe": "CWE-94",
                "title": f"Dangerous dynamic code execution via {fn_name}()",
                "description": f"Calling {fn_name}() allows arbitrary Python code execution on untrusted input."
            })
        elif fn_name in ("pickle.loads", "pickle.load", "marshal.loads"):
            issues.append({
                "line": node.lineno,
                "severity": "Critical",
                "category": "security",
                "cwe": "CWE-502",
                "title": f"Unsafe deserialization via {fn_name}()",
                "description": "Deserializing untrusted payloads via pickle can lead to remote code execution."
            })
        elif "subprocess" in fn_name or fn_name == "os.system":
            has_shell = any(kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True for kw in node.keywords)
            if has_shell or fn_name == "os.system":
                issues.append({
                    "line": node.lineno,
                    "severity": "High",
                    "category": "security",
                    "cwe": "CWE-78",
                    "title": f"Command injection risk in {fn_name}()",
                    "description": "Invoking shell commands with shell=True or os.system risks OS command injection."
                })
    if isinstance(node, ast.ExceptHandler) and node.type is None:
        issues.append({
            "line": node.lineno,
            "severity": "Medium",
            "category": "bug",
            "cwe": "CWE-396",
            "title": "Bare 'except:' clause catches system exceptions",
            "description": "Use explicit exception classes such as 'except ValueError:' instead of catching KeyboardInterrupt/SystemExit."
        })

    cur_parent = parent_id
    next_parent_name = parent_name
    if interesting and len(parsed_nodes) < 48:
        seq += 1
        nid = f"py-ast-{seq}"
        kind = type(node).__name__
        start_line = getattr(node, "lineno", 1)
        end_line = getattr(node, "end_lineno", start_line)
        name = getattr(node, "name", kind)
        if kind == "Module":
            name = "Module Root"
            cat = "Program"
        elif kind in ("Import", "ImportFrom"):
            name = lines[start_line - 1].strip()[:36] if start_line <= len(lines) else kind
            cat = "Import"
        elif kind == "ClassDef":
            cat = "Class"
        elif kind in ("FunctionDef", "AsyncFunctionDef"):
            cat = "Method"
        elif kind in ("If", "For", "While", "Try", "Return", "Raise"):
            name = lines[start_line - 1].strip()[:36] if start_line <= len(lines) else kind
            cat = "Condition"
        else:
            cat = "Variable"

        cc = complexity(node) if cat in ("Method", "Class", "Program") else 1
        slice_text = "\\n".join(lines[start_line - 1:min(len(lines), start_line + 11)])
        badges = []
        if kind == "AsyncFunctionDef":
            badges.append("Async")
        if cc > 6:
            badges.append(f"High CC ({cc})")

        parsed_nodes.append({
            "id": nid,
            "kind": kind,
            "category": cat,
            "name": name,
            "range": f"L{start_line}:C{getattr(node, 'col_offset', 0)+1} → L{end_line}",
            "startLine": start_line,
            "endLine": end_line,
            "depth": depth,
            "maxDepth": 0,
            "parentNode": parent_name,
            "complexity": cc,
            "sourceSlice": slice_text,
            "badges": badges
        })
        if len(graph_nodes) < 32:
            graph_nodes.append({
                "id": nid,
                "label": name,
                "kind": kind,
                "category": cat,
                "line": start_line,
                "complexity": cc,
                "parentId": parent_id
            })
            if parent_id:
                graph_edges.append({
                    "id": f"edge-{parent_id}-{nid}",
                    "source": parent_id,
                    "target": nid
                })
            cur_parent = nid
        next_parent_name = name

    for child in ast.iter_child_nodes(node):
        walk(child, depth + 1, cur_parent, next_parent_name)

walk(tree, 0, None, "Root")
for p in parsed_nodes:
    p["maxDepth"] = max_depth

elapsed = max(0.5, round((time.perf_counter() - t0) * 1000, 2))
print(json.dumps({
    "syntaxErrors": [],
    "nodesCount": total_nodes,
    "maxDepth": max_depth,
    "parseLatencyMs": elapsed,
    "nodes": parsed_nodes,
    "graphNodes": graph_nodes,
    "graphEdges": graph_edges,
    "functionsCount": functions_count,
    "issues": issues,
    "imports": imported
}))
`;

export async function analyzePython(code: string): Promise<PythonParseResult> {
  return new Promise((resolve) => {
    const child = execFile(
      'python3',
      ['-I', '-c', PY_AST_SCRIPT],
      { timeout: 5000, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error || !stdout) {
          resolve({
            language: 'Python',
            nodesCount: 0,
            maxDepth: 0,
            parseLatencyMs: 0,
            syntaxErrors: [{ line: 1, message: stderr || error?.message || 'Python parser execution failed' }],
            nodes: [],
            graphNodes: [],
            graphEdges: [],
            functionsCount: 0,
            issues: [],
            imports: [],
          });
          return;
        }
        try {
          const parsed = JSON.parse(stdout);
          resolve({ language: 'Python', ...parsed });
        } catch {
          resolve({
            language: 'Python',
            nodesCount: 0,
            maxDepth: 0,
            parseLatencyMs: 0,
            syntaxErrors: [{ line: 1, message: 'Malformed AST output from Python parser' }],
            nodes: [],
            graphNodes: [],
            graphEdges: [],
            functionsCount: 0,
            issues: [],
            imports: [],
          });
        }
      }
    );
    child.stdin?.write(code);
    child.stdin?.end();
  });
}

export interface PythonTestResult {
  passed: boolean;
  total: number;
  failed: number;
  durationMs: number;
  output: string;
}

export async function runPythonUnitTests(sourceCode: string, testCode: string): Promise<PythonTestResult> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cp-pytest-'));
  const t0 = performance.now();
  try {
    await fs.promises.writeFile(path.join(tmpDir, 'target_module.py'), sourceCode, 'utf8');
    await fs.promises.writeFile(path.join(tmpDir, 'test_target.py'), testCode, 'utf8');

    try {
      const { stdout, stderr } = await execFileAsync(
        'python3',
        ['-I', '-m', 'unittest', 'discover', '-s', tmpDir, '-v'],
        {
          cwd: tmpDir,
          timeout: 5000,
          env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'C.UTF-8' },
        }
      );
      const combined = `${stdout}\n${stderr}`.trim();
      const ranMatch = combined.match(/Ran (\d+) test/);
      const total = ranMatch ? Number(ranMatch[1]) : 1;
      return {
        passed: true,
        total,
        failed: 0,
        durationMs: Math.round(performance.now() - t0),
        output: combined,
      };
    } catch (err: unknown) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      const combined = `${execErr.stdout || ''}\n${execErr.stderr || ''}\n${execErr.message || ''}`.trim();
      const ranMatch = combined.match(/Ran (\d+) test/);
      const failMatch = combined.match(/(?:failures|errors)=(\d+)/);
      const total = ranMatch ? Number(ranMatch[1]) : 1;
      const failed = failMatch ? Number(failMatch[1]) : 1;
      return {
        passed: false,
        total,
        failed,
        durationMs: Math.round(performance.now() - t0),
        output: combined,
      };
    }
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
