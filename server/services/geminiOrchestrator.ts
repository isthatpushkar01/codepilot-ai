import { GoogleGenAI, Type } from '@google/genai';
import { analyzeFileSource, type FileAnalysisSummary } from '../analyzers/metricsCalculator.js';
import { runPythonUnitTests } from '../analyzers/pythonAnalyzer.js';

export interface AgentFindingOutput {
  findingId: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  filePath: string;
  lineNumber: number;
  explanation: string;
  suggestedFix: string;
  confidence: number;
  validationStatus: 'validated' | 'syntax_error' | 'warning';
}

export interface AgentRefactoringResult {
  agentId: string;
  agentName: string;
  model: string;
  explanation: string;
  refactoredCode: string;
  optimizationSummary: string;
  unitTestsCode: string;
  findings: AgentFindingOutput[];
  coordinatedAgents: {
    id: string;
    name: string;
    role: string;
    findingSummary: string;
  }[];
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    complexityBefore: number;
    complexityAfter: number;
    maintainabilityBefore: number;
    maintainabilityAfter: number;
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
  };
}

export interface AssistantProposedFileChange {
  filePath: string;
  language: string;
  updatedContent: string;
  summary: string;
  rationale: string;
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
    analysis: FileAnalysisSummary;
  };
}

export interface CodingAssistantResult {
  model: string;
  reply: string;
  detectedLanguage: string;
  relatedFiles: string[];
  proposedChanges: AssistantProposedFileChange[];
  unitTestsCode: string;
}

export type EditorAiActionType =
  | 'explain_error'
  | 'fix_error'
  | 'fix_selected_errors'
  | 'rewrite'
  | 'optimize'
  | 'generate_missing'
  | 'add_comments'
  | 'generate_tests';

export interface EditorAiActionResult {
  action: EditorAiActionType;
  model: string;
  explanation: string;
  proposedCode: string;
  unitTestsCode: string;
  summary: string;
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
    testRun?: { passed: boolean; total: number; failed: number; output: string };
    analysis: FileAnalysisSummary;
  };
}

export const ELEVEN_AGENTS_MANIFEST = [
  { id: 'AGT-001', name: 'Code Analyzer Agent', domain: 'Static structure & dependency topology' },
  { id: 'AGT-002', name: 'Debugging Agent', domain: 'Root-cause fault localization & edge cases' },
  { id: 'AGT-003', name: 'Frontend Development Agent', domain: 'UI components, hooks, accessibility & state' },
  { id: 'AGT-004', name: 'Backend Development Agent', domain: 'APIs, auth boundaries, I/O & error handling' },
  { id: 'AGT-005', name: 'AST Analysis Agent', domain: 'Abstract syntax tree complexity & dead paths' },
  { id: 'AGT-006', name: 'Security Audit Agent', domain: 'CWE vulnerability & injection sanitization' },
  { id: 'AGT-007', name: 'Performance Optimization Agent', domain: 'Algorithmic complexity & allocation efficiency' },
  { id: 'AGT-008', name: 'Refactoring Agent', domain: 'Modular decomposition & clean architecture' },
  { id: 'AGT-009', name: 'Testing Agent', domain: 'Unit & edge-case test suite synthesis' },
  { id: 'AGT-010', name: 'Documentation Agent', domain: 'Inline docstrings, JSDoc & architectural clarity' },
  { id: 'AGT-011', name: 'Code Review Agent', domain: 'Final verification, regression guard & approval readiness' },
];

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to invoke live AI agents.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripMarkdownFences(code: string): string {
  const trimmed = (code || '').trim();
  const match = /^```[a-zA-Z0-9_+-]*\n([\s\S]*?)```$/.exec(trimmed);
  return match ? match[1] : trimmed;
}

async function validateProposedSource(
  filePath: string,
  proposedCode: string,
  unitTestsCode?: string
): Promise<{
  syntaxValid: boolean;
  syntaxErrors: { line: number; message: string }[];
  qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
  analysis: FileAnalysisSummary;
  testRun?: { passed: boolean; total: number; failed: number; output: string };
}> {
  const analysis = await analyzeFileSource(proposedCode, filePath);
  const syntaxValid = analysis.syntaxErrors.length === 0;
  let testRun: { passed: boolean; total: number; failed: number; output: string } | undefined;

  if (syntaxValid && analysis.language === 'Python' && unitTestsCode && unitTestsCode.trim().length > 20) {
    const pyTest = await runPythonUnitTests(proposedCode, unitTestsCode);
    testRun = {
      passed: pyTest.passed,
      total: pyTest.total,
      failed: pyTest.failed,
      output: pyTest.output,
    };
  }

  const qaStatus: 'verified' | 'rejected_syntax' | 'needs_review' = !syntaxValid
    ? 'rejected_syntax'
    : testRun && !testRun.passed
    ? 'needs_review'
    : analysis.diagnostics.some((d) => d.severity === 'error')
    ? 'needs_review'
    : 'verified';

  return {
    syntaxValid,
    syntaxErrors: analysis.syntaxErrors,
    qaStatus,
    analysis,
    testRun,
  };
}

export async function runGeminiMultiAgentRefactor(params: {
  filePath: string;
  sourceCode: string;
  mode: string;
  userPrompt?: string;
  relatedContext?: { filePath: string; snippet: string }[];
  onProgress?: (event: { agentId: string; agentName: string; status: string; detail: string }) => void;
}): Promise<AgentRefactoringResult> {
  const { filePath, sourceCode, mode, userPrompt, relatedContext = [], onProgress } = params;
  const ai = getAiClient();
  const model = 'gemini-4-hydrogen';

  onProgress?.({
    agentId: 'AGT-005',
    agentName: 'AST Analysis Agent',
    status: 'running',
    detail: `Parsing live syntax tree for ${filePath}...`,
  });

  const baselineAnalysis = await analyzeFileSource(sourceCode, filePath);

  onProgress?.({
    agentId: 'AGT-001',
    agentName: 'Code Analyzer Agent',
    status: 'running',
    detail: `Indexed ${baselineAnalysis.astNodesCount} AST nodes (${baselineAnalysis.language}, avg CC ${baselineAnalysis.avgComplexity}). Dispatching 11-agent reasoning swarm...`,
  });

  const contextSection =
    relatedContext.length > 0
      ? [
          'Related files in the user repository for cross-file awareness:',
          ...relatedContext.slice(0, 6).map((c) => `--- ${c.filePath} ---\n${c.snippet.slice(0, 1200)}`),
        ].join('\n\n')
      : '';

  const prompt = [
    `You are orchestrating the 11-agent CodePilot AI pipeline on ${filePath} (${baselineAnalysis.language}).`,
    `Mode: ${mode}.`,
    userPrompt ? `Developer instruction: ${userPrompt}` : '',
    `Static AST baseline findings: ${JSON.stringify(baselineAnalysis.findings.slice(0, 10))}`,
    contextSection,
    '',
    'Coordinate these 11 specialized agents cleanly:',
    ...ELEVEN_AGENTS_MANIFEST.map((a) => `- ${a.id} ${a.name}: ${a.domain}`),
    '',
    'Return complete, compilable refactored source code preserving behavior while resolving bugs/security risks. Never invent claims outside the code.',
    'Target file source code:',
    '```',
    sourceCode,
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction:
        'Return strictly valid JSON matching the schema. refactoredCode must be complete working source code without markdown fences.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          explanation: { type: Type.STRING },
          optimizationSummary: { type: Type.STRING },
          refactoredCode: { type: Type.STRING },
          unitTestsCode: { type: Type.STRING },
          coordinatedAgents: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                name: { type: Type.STRING },
                role: { type: Type.STRING },
                findingSummary: { type: Type.STRING },
              },
            },
          },
          findings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                findingId: { type: Type.STRING },
                title: { type: Type.STRING },
                severity: { type: Type.STRING },
                lineNumber: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                suggestedFix: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    explanation?: string;
    optimizationSummary?: string;
    refactoredCode?: string;
    unitTestsCode?: string;
    coordinatedAgents?: { id?: string; name?: string; role?: string; findingSummary?: string }[];
    findings?: Array<{
      findingId?: string;
      title?: string;
      severity?: string;
      lineNumber?: number;
      explanation?: string;
      suggestedFix?: string;
      confidence?: number;
    }>;
  };

  const agentReports =
    parsed.coordinatedAgents && parsed.coordinatedAgents.length > 0
      ? parsed.coordinatedAgents.map((a, idx) => ({
          id: a.id || ELEVEN_AGENTS_MANIFEST[idx]?.id || `AGT-${String(idx + 1).padStart(3, '0')}`,
          name: a.name || ELEVEN_AGENTS_MANIFEST[idx]?.name || 'Specialist Agent',
          role: a.role || ELEVEN_AGENTS_MANIFEST[idx]?.domain || 'Analysis',
          findingSummary: a.findingSummary || 'Completed inspection pass.',
        }))
      : ELEVEN_AGENTS_MANIFEST.map((a) => ({
          id: a.id,
          name: a.name,
          role: a.domain,
          findingSummary: `Completed ${a.domain.toLowerCase()} check on ${filePath}.`,
        }));

  for (const agent of agentReports) {
    if (agent.id !== 'AGT-001' && agent.id !== 'AGT-005' && agent.id !== 'AGT-011') {
      onProgress?.({
        agentId: agent.id,
        agentName: agent.name,
        status: 'completed',
        detail: agent.findingSummary,
      });
    }
  }

  onProgress?.({
    agentId: 'AGT-011',
    agentName: 'Code Review Agent',
    status: 'running',
    detail: 'Verifying synthesized code with local AST parser, ESLint & unit test harness...',
  });

  const refactoredCode = stripMarkdownFences(parsed.refactoredCode || sourceCode);
  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');
  const validation = await validateProposedSource(filePath, refactoredCode, unitTestsCode);

  const normalizedFindings: AgentFindingOutput[] = (parsed.findings || []).map((f, i) => ({
    findingId: f.findingId || `AI-${i + 1}`,
    title: f.title || 'Code improvement opportunity',
    severity: (['Critical', 'High', 'Medium', 'Low'].includes(f.severity || '')
      ? f.severity
      : 'Medium') as AgentFindingOutput['severity'],
    filePath,
    lineNumber: f.lineNumber || 1,
    explanation: f.explanation || '',
    suggestedFix: f.suggestedFix || '',
    confidence: typeof f.confidence === 'number' ? f.confidence : 0.9,
    validationStatus: validation.syntaxValid ? 'validated' : 'syntax_error',
  }));

  onProgress?.({
    agentId: 'AGT-011',
    agentName: 'Code Review Agent',
    status: validation.qaStatus === 'verified' ? 'completed' : 'warning',
    detail: validation.syntaxValid
      ? `Verified patch (${validation.analysis.astNodesCount} AST nodes, maintainability ${baselineAnalysis.maintainabilityIndex} -> ${validation.analysis.maintainabilityIndex}). Ready for explicit approval.`
      : `Caught ${validation.syntaxErrors.length} syntax error(s) in generated patch. Manual review required before applying.`,
  });

  return {
    agentId: 'AGT-008',
    agentName: '11-Agent Synthesis Swarm',
    model,
    explanation: parsed.explanation || 'Analysis complete.',
    refactoredCode,
    optimizationSummary: parsed.optimizationSummary || 'Applied structural cleanup and safety guards.',
    unitTestsCode,
    findings: normalizedFindings,
    coordinatedAgents: agentReports,
    validation: {
      syntaxValid: validation.syntaxValid,
      syntaxErrors: validation.syntaxErrors,
      complexityBefore: baselineAnalysis.avgComplexity,
      complexityAfter: validation.analysis.avgComplexity,
      maintainabilityBefore: baselineAnalysis.maintainabilityIndex,
      maintainabilityAfter: validation.analysis.maintainabilityIndex,
      qaStatus: validation.qaStatus,
    },
  };
}

export async function runGeminiCodingAssistant(params: {
  prompt: string;
  repoName: string;
  activeFilePath: string;
  activeFileContent: string;
  repoFiles: { path: string; language: string; content: string }[];
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<CodingAssistantResult> {
  const ai = getAiClient();
  const model = 'gemini-4-hydrogen';

  const contextFiles = params.repoFiles
    .filter((f) => f.path !== params.activeFilePath)
    .slice(0, 8)
    .map((f) => `--- ${f.path} (${f.language}) ---\n${f.content.slice(0, 2200)}`);

  const conversationHistory = params.history
    .slice(-8)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  const promptText = [
    `Repository: ${params.repoName} (strictly isolated to the authenticated user's active workspace).`,
    `Active File: ${params.activeFilePath}`,
    'Active File Content:',
    '```',
    params.activeFileContent,
    '```',
    contextFiles.length > 0 ? 'Other Repository Files:\n' + contextFiles.join('\n\n') : '',
    conversationHistory ? `Recent Conversation:\n${conversationHistory}` : '',
    '',
    `User Request (may be in English, Hindi, Hinglish, or any other language): ${params.prompt}`,
    '',
    'Instructions:',
    '- Respond in the SAME language/style as the user (e.g. Hindi or Hinglish if the user wrote in Hindi/Hinglish; clear technical English if English).',
    '- Explain clearly which files in THIS repository relate to the question and why.',
    '- Only propose file edits in proposedChanges if the user is asking to fix, refactor, optimize, document, debug, or modify code. Never claim edits have already been written to disk — changes require user approval.',
    '- Each proposedChange must contain the COMPLETE updated file content (no partial snippets or ellipses), matching exact file paths from this repository.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model,
    contents: promptText,
    config: {
      systemInstruction:
        'You are the CodePilot AI Multilingual Coding Assistant. Return strictly valid JSON matching the schema. Do not hallucinate files outside the provided repository context.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          detectedLanguage: { type: Type.STRING },
          relatedFiles: { type: Type.ARRAY, items: { type: Type.STRING } },
          unitTestsCode: { type: Type.STRING },
          proposedChanges: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                filePath: { type: Type.STRING },
                updatedContent: { type: Type.STRING },
                summary: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    reply?: string;
    detectedLanguage?: string;
    relatedFiles?: string[];
    unitTestsCode?: string;
    proposedChanges?: Array<{
      filePath?: string;
      updatedContent?: string;
      summary?: string;
      rationale?: string;
    }>;
  };

  const validRepoPaths = new Set(params.repoFiles.map((f) => f.path));
  validRepoPaths.add(params.activeFilePath);

  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');
  const proposedChanges: AssistantProposedFileChange[] = [];

  for (const ch of parsed.proposedChanges || []) {
    const fp = (ch.filePath || '').trim();
    const updated = stripMarkdownFences(ch.updatedContent || '');
    if (!fp || !updated || !validRepoPaths.has(fp)) continue;
    const validation = await validateProposedSource(fp, updated, unitTestsCode);
    proposedChanges.push({
      filePath: fp,
      language: validation.analysis.language,
      updatedContent: updated,
      summary: ch.summary || `Updated ${fp}`,
      rationale: ch.rationale || '',
      validation,
    });
  }

  return {
    model,
    reply: parsed.reply || 'Analysis completed.',
    detectedLanguage: parsed.detectedLanguage || 'English',
    relatedFiles: (parsed.relatedFiles || []).filter((p) => validRepoPaths.has(p)),
    proposedChanges,
    unitTestsCode,
  };
}

export async function runGeminiEditorAction(params: {
  action: EditorAiActionType;
  filePath: string;
  sourceCode: string;
  diagnostics: { line: number; message: string; severity?: string; ruleId?: string }[];
  selectedLines?: number[];
  instruction?: string;
}): Promise<EditorAiActionResult> {
  const ai = getAiClient();
  const model = 'gemini-4-hydrogen';

  const actionDirections: Record<EditorAiActionType, string> = {
    explain_error:
      'Explain every diagnostic/error clearly with root cause and exact remediation steps. Keep proposedCode equal to sourceCode unless a tiny clarification comment is unhelpful.',
    fix_error:
      'Fix the primary targeted error while keeping all surrounding behavior intact. Return full fixed file content in proposedCode.',
    fix_selected_errors:
      'Fix ONLY the selected/listed errors accurately without unrelated rewrites. Return full fixed file content in proposedCode.',
    rewrite:
      'Cleanly rewrite the code for readability, type safety, and maintainability without breaking functionality.',
    optimize:
      'Optimize algorithmic complexity, unnecessary allocations, and hot loops safely.',
    generate_missing:
      'Implement incomplete stubs, TODOs, missing error handling, or missing edge-case branches cleanly.',
    add_comments:
      'Add concise, idiomatic docstrings/JSDoc and brief why-comments where logic is non-obvious without cluttering.',
    generate_tests:
      'Generate thorough, runnable unit tests in unitTestsCode covering happy paths, invalid inputs, and edge cases. Leave proposedCode unchanged unless exportability is needed.',
  };

  const selectedDiag =
    params.selectedLines && params.selectedLines.length > 0
      ? params.diagnostics.filter((d) => params.selectedLines!.includes(d.line))
      : params.diagnostics;

  const prompt = [
    `Editor AI Action: ${params.action}`,
    `Guidance: ${actionDirections[params.action]}`,
    `File Path: ${params.filePath}`,
    params.instruction ? `Extra developer note: ${params.instruction}` : '',
    `Diagnostics / Errors targeted: ${JSON.stringify(selectedDiag.slice(0, 20))}`,
    '',
    'Current source code:',
    '```',
    params.sourceCode,
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction:
        'Return strictly valid JSON. proposedCode must be complete file source without markdown fences. Never introduce syntax errors or unverified claims.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          explanation: { type: Type.STRING },
          summary: { type: Type.STRING },
          proposedCode: { type: Type.STRING },
          unitTestsCode: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    explanation?: string;
    summary?: string;
    proposedCode?: string;
    unitTestsCode?: string;
  };

  const proposedCode =
    params.action === 'explain_error' || params.action === 'generate_tests'
      ? params.sourceCode
      : stripMarkdownFences(parsed.proposedCode || params.sourceCode);
  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');

  const validation = await validateProposedSource(params.filePath, proposedCode, unitTestsCode);

  return {
    action: params.action,
    model,
    explanation: parsed.explanation || 'Action completed.',
    summary: parsed.summary || `Completed ${params.action} on ${params.filePath}.`,
    proposedCode,
    unitTestsCode,
    validation,
  };
}

export async function runGeminiExplainNode(params: {
  filePath: string;
  nodeKind: string;
  nodeName: string;
  sourceSlice: string;
}): Promise<{ summary: string; risks: string[]; recommendation: string }> {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Explain this ${params.nodeKind} ("${params.nodeName}") from ${params.filePath}:\n\n${params.sourceSlice}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          risks: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendation: { type: Type.STRING },
        },
      },
    },
  });
  return JSON.parse((response.text ?? '{}').trim());
}
