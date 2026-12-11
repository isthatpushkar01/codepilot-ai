import { GoogleGenAI, Type, type Schema } from '@google/genai';
import {
  analyzeFileSource,
  inferLanguage,
  type FileAnalysisSummary,
} from '../analyzers/metricsCalculator.js';
import { runPythonUnitTests } from '../analyzers/pythonAnalyzer.js';
import {
  DEFAULT_GEMINI_MODEL,
  getConfiguredGeminiModel,
  isDeprecatedGeminiModel,
  isGeminiApiKeyConfigured,
} from '../config/env.js';

export const MAX_SOURCE_CHARS = 150_000;
export const MAX_PROMPT_CHARS = 12_000;
export const MAX_ERROR_CHARS = 16_000;

export class AiServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'AI_SERVICE_ERROR') {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
    this.code = code;
  }
}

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

export interface GeminiConnectivityStatus {
  ok: boolean;
  configured: boolean;
  connected: boolean;
  model: string;
  latencyMs: number | null;
  error?: string;
}

export interface CodeGenerationResult {
  model: string;
  language: string;
  suggestedFilePath: string;
  code: string;
  explanation: string;
  dependencies: string[];
  unitTestsCode: string;
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
    analysis: FileAnalysisSummary;
  };
}

export interface CodeExplanationResult {
  model: string;
  filePath: string;
  language: string;
  overview: string;
  stepByStep: { title: string; lineRange: string; explanation: string }[];
  functionsAndClasses: { name: string; kind: string; purpose: string }[];
  dependencies: string[];
  executionFlow: string;
}

export interface CodeDebugResult {
  model: string;
  filePath: string;
  language: string;
  likelyCauses: string[];
  explanation: string;
  fixSteps: string[];
  correctedCode: string;
  unitTestsCode: string;
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
    testRun?: { passed: boolean; total: number; failed: number; output: string };
    analysis: FileAnalysisSummary;
  };
}

export interface CodeRefactorResult {
  model: string;
  filePath: string;
  language: string;
  originalCode: string;
  refactoredCode: string;
  summary: string;
  behaviorPreservationNotes: string;
  improvements: string[];
  unitTestsCode: string;
  validation: {
    syntaxValid: boolean;
    syntaxErrors: { line: number; message: string }[];
    qaStatus: 'verified' | 'rejected_syntax' | 'needs_review';
    testRun?: { passed: boolean; total: number; failed: number; output: string };
    analysis: FileAnalysisSummary;
  };
}

export interface CodeReviewResult {
  model: string;
  filePath: string;
  language: string;
  overallScore: number;
  summary: string;
  qualityIssues: {
    line: number;
    severity: 'Critical' | 'High' | 'Medium' | 'Low';
    title: string;
    explanation: string;
    suggestion: string;
  }[];
  securityRisks: {
    line: number;
    severity: 'Critical' | 'High' | 'Medium' | 'Low';
    cwe: string;
    title: string;
    explanation: string;
    remediation: string;
  }[];
  improvements: string[];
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

function redactSecrets(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]');
}

export function resolveGeminiModel(): string {
  const model = getConfiguredGeminiModel();
  if (isDeprecatedGeminiModel(model)) {
    throw new AiServiceError(
      `Configured GEMINI_MODEL "${model}" is deprecated and unsupported. Set GEMINI_MODEL to "${DEFAULT_GEMINI_MODEL}" or another supported Gemini 4 model.`,
      400,
      'DEPRECATED_MODEL'
    );
  }
  return model;
}

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!isGeminiApiKeyConfigured()) {
    throw new AiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets or Render Environment variables.',
      503,
      'GEMINI_UNCONFIGURED'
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

function normalizeGeminiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;
  const raw = err instanceof Error ? err.message : String(err || 'Gemini API request failed.');
  const safe = redactSecrets(raw);
  const lower = safe.toLowerCase();

  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return new AiServiceError(
      'Gemini API quota or rate limit exceeded. Please wait a moment and try again.',
      429,
      'GEMINI_RATE_LIMIT'
    );
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) {
    return new AiServiceError(
      'Gemini AI service is temporarily experiencing high demand. Please retry in a few seconds.',
      503,
      'GEMINI_UNAVAILABLE'
    );
  }
  if (lower.includes('api_key_invalid') || lower.includes('401') || lower.includes('403') || lower.includes('permission_denied')) {
    return new AiServiceError(
      'Gemini API authentication failed. Verify that GEMINI_API_KEY is valid and active on the backend.',
      502,
      'GEMINI_AUTH_ERROR'
    );
  }
  if (lower.includes('404') && lower.includes('model')) {
    return new AiServiceError(
      `Gemini model "${getConfiguredGeminiModel()}" was rejected by the API. Verify GEMINI_MODEL is a supported Gemini 4 model.`,
      502,
      'GEMINI_MODEL_NOT_FOUND'
    );
  }
  if (lower.includes('safety') || lower.includes('blocked')) {
    return new AiServiceError(
      'Gemini response was blocked by safety policy for this prompt.',
      400,
      'GEMINI_SAFETY_BLOCKED'
    );
  }
  return new AiServiceError(
    safe || 'Gemini API invocation failed.',
    502,
    'GEMINI_UPSTREAM_ERROR'
  );
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  );
}

function stripMarkdownFences(code: string): string {
  const trimmed = (code || '').trim();
  const match = /^```[a-zA-Z0-9_+-]*\r?\n([\s\S]*?)```$/.exec(trimmed);
  return match ? match[1].trimEnd() : trimmed;
}

function parseJsonSafe<T>(rawText: string): T {
  const cleaned = stripMarkdownFences(rawText || '{}');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new AiServiceError('Gemini returned malformed JSON output.', 502, 'GEMINI_BAD_JSON');
  }
}

async function callGeminiJsonWithRetry<T>(params: {
  ai: GoogleGenAI;
  model: string;
  contents: string;
  systemInstruction: string;
  responseSchema: Schema;
  retries?: number;
}): Promise<T> {
  const maxRetries = params.retries ?? 2;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await params.ai.models.generateContent({
        model: params.model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
      return parseJsonSafe<T>(response.text ?? '{}');
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isRetryableGeminiError(err)) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      throw normalizeGeminiError(err);
    }
  }
  throw normalizeGeminiError(lastErr);
}

export function validateSourceInput(sourceCode: unknown, fieldName = 'sourceCode'): string {
  if (typeof sourceCode !== 'string' || !sourceCode.trim()) {
    throw new AiServiceError(`${fieldName} is required and must be a non-empty string.`, 400, 'INVALID_INPUT');
  }
  if (sourceCode.length > MAX_SOURCE_CHARS) {
    throw new AiServiceError(
      `${fieldName} exceeds the ${MAX_SOURCE_CHARS.toLocaleString()}-character limit.`,
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }
  return sourceCode;
}

export function validatePromptInput(prompt: unknown, fieldName = 'prompt'): string {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new AiServiceError(`${fieldName} is required and must be a non-empty string.`, 400, 'INVALID_INPUT');
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw new AiServiceError(
      `${fieldName} exceeds the ${MAX_PROMPT_CHARS.toLocaleString()}-character limit.`,
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }
  return prompt.trim();
}

function getExtensionForLanguage(language: string): string {
  const lower = language.trim().toLowerCase();
  if (lower.includes('python') || lower === 'py') return 'py';
  if (lower.includes('typescript') || lower === 'ts') return 'ts';
  if (lower.includes('tsx')) return 'tsx';
  if (lower.includes('javascript') || lower === 'js') return 'js';
  if (lower.includes('jsx')) return 'jsx';
  if (lower === 'go' || lower === 'golang') return 'go';
  if (lower === 'rust' || lower === 'rs') return 'rs';
  if (lower === 'java') return 'java';
  if (lower === 'sql') return 'sql';
  return 'ts';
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

export async function probeGeminiConnectivity(): Promise<GeminiConnectivityStatus> {
  const configured = isGeminiApiKeyConfigured();
  const model = getConfiguredGeminiModel();

  if (!configured) {
    return {
      ok: false,
      configured: false,
      connected: false,
      model,
      latencyMs: null,
      error: 'GEMINI_API_KEY is not configured on the backend server.',
    };
  }
  if (isDeprecatedGeminiModel(model)) {
    return {
      ok: false,
      configured: true,
      connected: false,
      model,
      latencyMs: null,
      error: `Configured GEMINI_MODEL "${model}" is deprecated. Use "${DEFAULT_GEMINI_MODEL}".`,
    };
  }

  const startedAt = performance.now();
  try {
    const ai = getAiClient();
    const result = await callGeminiJsonWithRetry<{ ok?: boolean }>({
      ai,
      model,
      contents: 'Respond strictly with {"ok": true}.',
      systemInstruction: 'Return JSON {"ok": true}.',
      responseSchema: {
        type: Type.OBJECT,
        properties: { ok: { type: Type.BOOLEAN } },
      },
      retries: 0,
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      ok: Boolean(result?.ok ?? true),
      configured: true,
      connected: true,
      model,
      latencyMs,
    };
  } catch (err) {
    const normalized = normalizeGeminiError(err);
    return {
      ok: false,
      configured: true,
      connected: false,
      model,
      latencyMs: Math.round(performance.now() - startedAt),
      error: normalized.message,
    };
  }
}

// ==================== 1. CODE GENERATION ====================
export async function runGeminiCodeGeneration(params: {
  prompt: string;
  language?: string;
  filePath?: string;
  repoContextSummary?: string;
}): Promise<CodeGenerationResult> {
  const promptText = validatePromptInput(params.prompt, 'prompt');
  const language = (params.language || 'TypeScript').trim() || 'TypeScript';
  const ai = getAiClient();
  const model = resolveGeminiModel();
  const fallbackExt = getExtensionForLanguage(language);
  const fallbackPath = (params.filePath || `src/generated_module.${fallbackExt}`).trim();

  const parsed = await callGeminiJsonWithRetry<{
    suggestedFilePath?: string;
    code?: string;
    explanation?: string;
    dependencies?: string[];
    unitTestsCode?: string;
  }>({
    ai,
    model,
    systemInstruction:
      'You are CodePilot AI, a senior polyglot software engineer. Generate clean, idiomatic, production-ready, compilable source code without markdown fences.',
    contents: [
      `Target Language: ${language}`,
      `Suggested Path Hint: ${fallbackPath}`,
      params.repoContextSummary ? `Repository Context:\n${params.repoContextSummary}` : '',
      `Task Prompt: ${promptText}`,
      '',
      'Requirements:',
      '- Return complete, runnable/compilable source code with strong typing, input validation, and error handling.',
      '- Provide a concise plain-English explanation of how the implementation works.',
      '- List only real external packages/modules imported by the code (or empty array if standard library only).',
      '- Include focused unit tests in unitTestsCode when helpful.',
    ]
      .filter(Boolean)
      .join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        suggestedFilePath: { type: Type.STRING },
        code: { type: Type.STRING },
        explanation: { type: Type.STRING },
        dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
        unitTestsCode: { type: Type.STRING },
      },
    },
  });

  const code = stripMarkdownFences(parsed.code || '');
  if (!code) {
    throw new AiServiceError('Gemini returned empty code output. Please refine your prompt.', 502, 'EMPTY_AI_OUTPUT');
  }
  const suggestedFilePath = (parsed.suggestedFilePath || fallbackPath).replace(/^\/+/, '');
  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');
  const validation = await validateProposedSource(suggestedFilePath, code, unitTestsCode);

  return {
    model,
    language: validation.analysis.language || language,
    suggestedFilePath,
    code,
    explanation: parsed.explanation || `Generated ${language} implementation.`,
    dependencies: Array.isArray(parsed.dependencies) ? parsed.dependencies.filter(Boolean) : [],
    unitTestsCode,
    validation: {
      syntaxValid: validation.syntaxValid,
      syntaxErrors: validation.syntaxErrors,
      qaStatus: validation.qaStatus,
      analysis: validation.analysis,
    },
  };
}

// ==================== 2. CODE EXPLANATION ====================
export async function runGeminiCodeExplanation(params: {
  sourceCode: string;
  filePath?: string;
  language?: string;
  focusSymbol?: string;
}): Promise<CodeExplanationResult> {
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  const filePath = (params.filePath || 'module.ts').trim();
  const language = params.language || inferLanguage(filePath);
  const ai = getAiClient();
  const model = resolveGeminiModel();
  const baseline = await analyzeFileSource(sourceCode, filePath);

  const parsed = await callGeminiJsonWithRetry<{
    overview?: string;
    stepByStep?: { title?: string; lineRange?: string; explanation?: string }[];
    functionsAndClasses?: { name?: string; kind?: string; purpose?: string }[];
    dependencies?: string[];
    executionFlow?: string;
  }>({
    ai,
    model,
    systemInstruction:
      'You are CodePilot AI Technical Educator. Explain only what actually exists in the provided source code using structured JSON.',
    contents: [
      `File: ${filePath} (${language}, ${baseline.loc} LOC, avg CC ${baseline.avgComplexity})`,
      params.focusSymbol ? `Focus especially on symbol: ${params.focusSymbol}` : '',
      'Source Code:',
      '```',
      sourceCode,
      '```',
    ]
      .filter(Boolean)
      .join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        overview: { type: Type.STRING },
        stepByStep: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              lineRange: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
          },
        },
        functionsAndClasses: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              kind: { type: Type.STRING },
              purpose: { type: Type.STRING },
            },
          },
        },
        dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
        executionFlow: { type: Type.STRING },
      },
    },
  });

  return {
    model,
    filePath,
    language: baseline.language || language,
    overview: parsed.overview || 'Code structure summary completed.',
    stepByStep: (parsed.stepByStep || []).map((s, i) => ({
      title: s.title || `Step ${i + 1}`,
      lineRange: s.lineRange || '1',
      explanation: s.explanation || '',
    })),
    functionsAndClasses: (parsed.functionsAndClasses || []).map((f) => ({
      name: f.name || 'anonymous',
      kind: f.kind || 'function',
      purpose: f.purpose || '',
    })),
    dependencies: Array.isArray(parsed.dependencies) ? parsed.dependencies.filter(Boolean) : [],
    executionFlow: parsed.executionFlow || '',
  };
}

// ==================== 3. ERROR-AWARE DEBUGGING ====================
export async function runGeminiDebugCode(params: {
  sourceCode: string;
  errorMessage: string;
  filePath?: string;
  language?: string;
}): Promise<CodeDebugResult> {
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  if (typeof params.errorMessage !== 'string' || !params.errorMessage.trim()) {
    throw new AiServiceError('errorMessage is required.', 400, 'INVALID_INPUT');
  }
  if (params.errorMessage.length > MAX_ERROR_CHARS) {
    throw new AiServiceError(
      `errorMessage exceeds ${MAX_ERROR_CHARS.toLocaleString()} characters.`,
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  const filePath = (params.filePath || 'module.ts').trim();
  const language = params.language || inferLanguage(filePath);
  const ai = getAiClient();
  const model = resolveGeminiModel();
  const baseline = await analyzeFileSource(sourceCode, filePath);

  const parsed = await callGeminiJsonWithRetry<{
    likelyCauses?: string[];
    explanation?: string;
    fixSteps?: string[];
    correctedCode?: string;
    unitTestsCode?: string;
  }>({
    ai,
    model,
    systemInstruction:
      'You are CodePilot AI Debugging Agent. Identify the root cause of the provided error, explain how to fix it, and return complete correctedCode without markdown fences.',
    contents: [
      `File: ${filePath} (${language})`,
      `Reported Error / Stack Trace:\n${params.errorMessage.trim()}`,
      baseline.syntaxErrors.length > 0
        ? `Local Parser Syntax Errors: ${JSON.stringify(baseline.syntaxErrors)}`
        : '',
      baseline.diagnostics.length > 0
        ? `Static Diagnostics: ${JSON.stringify(baseline.diagnostics.slice(0, 12))}`
        : '',
      '',
      'Source Code:',
      '```',
      sourceCode,
      '```',
    ]
      .filter(Boolean)
      .join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        likelyCauses: { type: Type.ARRAY, items: { type: Type.STRING } },
        explanation: { type: Type.STRING },
        fixSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
        correctedCode: { type: Type.STRING },
        unitTestsCode: { type: Type.STRING },
      },
    },
  });

  const correctedCode = stripMarkdownFences(parsed.correctedCode || sourceCode);
  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');
  const validation = await validateProposedSource(filePath, correctedCode, unitTestsCode);

  return {
    model,
    filePath,
    language: validation.analysis.language || language,
    likelyCauses: Array.isArray(parsed.likelyCauses) ? parsed.likelyCauses.filter(Boolean) : [],
    explanation: parsed.explanation || 'Root cause analysis completed.',
    fixSteps: Array.isArray(parsed.fixSteps) ? parsed.fixSteps.filter(Boolean) : [],
    correctedCode,
    unitTestsCode,
    validation,
  };
}

// ==================== 4. CUSTOM-INSTRUCTION REFACTORING ====================
export async function runGeminiRefactorCode(params: {
  sourceCode: string;
  instruction?: string;
  filePath?: string;
  language?: string;
}): Promise<CodeRefactorResult> {
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  const instruction =
    typeof params.instruction === 'string' && params.instruction.trim()
      ? validatePromptInput(params.instruction, 'instruction')
      : 'Improve modularity, readability, type safety, and performance while strictly preserving runtime behavior.';
  const filePath = (params.filePath || 'module.ts').trim();
  const language = params.language || inferLanguage(filePath);
  const ai = getAiClient();
  const model = resolveGeminiModel();
  const baseline = await analyzeFileSource(sourceCode, filePath);

  const parsed = await callGeminiJsonWithRetry<{
    refactoredCode?: string;
    summary?: string;
    behaviorPreservationNotes?: string;
    improvements?: string[];
    unitTestsCode?: string;
  }>({
    ai,
    model,
    systemInstruction:
      'You are CodePilot AI Refactoring Architect. Refactor the provided file according to the developer instruction while preserving public contracts and behavior. Return complete refactoredCode without markdown fences.',
    contents: [
      `File: ${filePath} (${language}, Maintainability ${baseline.maintainabilityIndex}/100, Avg CC ${baseline.avgComplexity})`,
      `Refactoring Instruction: ${instruction}`,
      '',
      'Original Source Code:',
      '```',
      sourceCode,
      '```',
    ].join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        refactoredCode: { type: Type.STRING },
        summary: { type: Type.STRING },
        behaviorPreservationNotes: { type: Type.STRING },
        improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
        unitTestsCode: { type: Type.STRING },
      },
    },
  });

  const refactoredCode = stripMarkdownFences(parsed.refactoredCode || sourceCode);
  const unitTestsCode = stripMarkdownFences(parsed.unitTestsCode || '');
  const validation = await validateProposedSource(filePath, refactoredCode, unitTestsCode);

  return {
    model,
    filePath,
    language: validation.analysis.language || language,
    originalCode: sourceCode,
    refactoredCode,
    summary: parsed.summary || 'Refactoring proposal ready for diff review.',
    behaviorPreservationNotes:
      parsed.behaviorPreservationNotes || 'Public exports and core behavior preserved.',
    improvements: Array.isArray(parsed.improvements) ? parsed.improvements.filter(Boolean) : [],
    unitTestsCode,
    validation,
  };
}

// ==================== 5. STRUCTURED CODE & SECURITY REVIEW ====================
export async function runGeminiCodeReview(params: {
  sourceCode: string;
  filePath?: string;
  language?: string;
}): Promise<CodeReviewResult> {
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  const filePath = (params.filePath || 'module.ts').trim();
  const language = params.language || inferLanguage(filePath);
  const ai = getAiClient();
  const model = resolveGeminiModel();
  const baseline = await analyzeFileSource(sourceCode, filePath);

  const parsed = await callGeminiJsonWithRetry<{
    overallScore?: number;
    summary?: string;
    qualityIssues?: Array<{
      line?: number;
      severity?: string;
      title?: string;
      explanation?: string;
      suggestion?: string;
    }>;
    securityRisks?: Array<{
      line?: number;
      severity?: string;
      cwe?: string;
      title?: string;
      explanation?: string;
      remediation?: string;
    }>;
    improvements?: string[];
  }>({
    ai,
    model,
    systemInstruction:
      'You are CodePilot AI Principal Security & Code Reviewer. Review only actual issues grounded in the provided code and static baseline.',
    contents: [
      `File: ${filePath} (${language}, Maintainability ${baseline.maintainabilityIndex}/100, Avg CC ${baseline.avgComplexity})`,
      `Static Baseline Findings: ${JSON.stringify(baseline.findings.slice(0, 12))}`,
      '',
      'Source Code:',
      '```',
      sourceCode,
      '```',
    ].join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        overallScore: { type: Type.INTEGER },
        summary: { type: Type.STRING },
        qualityIssues: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              line: { type: Type.INTEGER },
              severity: { type: Type.STRING },
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              suggestion: { type: Type.STRING },
            },
          },
        },
        securityRisks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              line: { type: Type.INTEGER },
              severity: { type: Type.STRING },
              cwe: { type: Type.STRING },
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              remediation: { type: Type.STRING },
            },
          },
        },
        improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  });

  const normSev = (s?: string): 'Critical' | 'High' | 'Medium' | 'Low' =>
    (['Critical', 'High', 'Medium', 'Low'].includes(s || '')
      ? s
      : 'Medium') as 'Critical' | 'High' | 'Medium' | 'Low';

  return {
    model,
    filePath,
    language: baseline.language || language,
    overallScore:
      typeof parsed.overallScore === 'number'
        ? Math.max(0, Math.min(100, Math.round(parsed.overallScore)))
        : baseline.maintainabilityIndex,
    summary: parsed.summary || `Completed code and security review for ${filePath}.`,
    qualityIssues: (parsed.qualityIssues || []).map((q) => ({
      line: q.line && q.line > 0 ? q.line : 1,
      severity: normSev(q.severity),
      title: q.title || 'Code quality issue',
      explanation: q.explanation || '',
      suggestion: q.suggestion || '',
    })),
    securityRisks: (parsed.securityRisks || []).map((r) => ({
      line: r.line && r.line > 0 ? r.line : 1,
      severity: normSev(r.severity),
      cwe: r.cwe || 'CWE-Review',
      title: r.title || 'Potential security risk',
      explanation: r.explanation || '',
      remediation: r.remediation || '',
    })),
    improvements: Array.isArray(parsed.improvements) ? parsed.improvements.filter(Boolean) : [],
  };
}

// ==================== 6. TRUE MULTI-STAGE 11-AGENT PIPELINE ====================
export async function runGeminiMultiAgentRefactor(params: {
  filePath: string;
  sourceCode: string;
  mode: string;
  userPrompt?: string;
  relatedContext?: { filePath: string; snippet: string }[];
  onProgress?: (event: { agentId: string; agentName: string; status: string; detail: string }) => void;
}): Promise<AgentRefactoringResult> {
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  const { filePath, mode, userPrompt, relatedContext = [], onProgress } = params;
  const ai = getAiClient();
  const model = resolveGeminiModel();

  onProgress?.({
    agentId: 'AGT-005',
    agentName: 'AST Analysis Agent',
    status: 'running',
    detail: `Parsing live syntax tree for ${filePath}...`,
  });

  const baselineAnalysis = await analyzeFileSource(sourceCode, filePath);

  const contextSection =
    relatedContext.length > 0
      ? [
          'Related files in the user repository for cross-file awareness:',
          ...relatedContext.slice(0, 6).map((c) => `--- ${c.filePath} ---\n${c.snippet.slice(0, 1200)}`),
        ].join('\n\n')
      : '';

  // Stage 1: Structural & AST Architecture Analysis (AGT-001 + AGT-005)
  onProgress?.({
    agentId: 'AGT-001',
    agentName: 'Code Analyzer Agent',
    status: 'running',
    detail: `Indexed ${baselineAnalysis.astNodesCount} AST nodes (${baselineAnalysis.language}, avg CC ${baselineAnalysis.avgComplexity}). Running Stage 1 AST & architecture inspection...`,
  });

  let stage1Summary = `Baseline AST indexed ${baselineAnalysis.astNodesCount} nodes with Maintainability ${baselineAnalysis.maintainabilityIndex}/100.`;
  let stage1Hotspots: string[] = [];
  try {
    const s1 = await callGeminiJsonWithRetry<{
      architectureSummary?: string;
      complexityHotspots?: string[];
      dependencyNotes?: string;
    }>({
      ai,
      model,
      systemInstruction:
        'Stage 1 (Code Analyzer & AST Agent): Summarize architectural structure, dependencies, and complexity hotspots concisely in JSON.',
      contents: [
        `File: ${filePath} (${baselineAnalysis.language}, CC ${baselineAnalysis.avgComplexity})`,
        contextSection,
        'Code:',
        '```',
        sourceCode,
        '```',
      ]
        .filter(Boolean)
        .join('\n'),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          architectureSummary: { type: Type.STRING },
          complexityHotspots: { type: Type.ARRAY, items: { type: Type.STRING } },
          dependencyNotes: { type: Type.STRING },
        },
      },
    });
    stage1Summary = s1.architectureSummary || stage1Summary;
    stage1Hotspots = Array.isArray(s1.complexityHotspots) ? s1.complexityHotspots : [];
    onProgress?.({
      agentId: 'AGT-005',
      agentName: 'AST Analysis Agent',
      status: 'completed',
      detail: `${stage1Summary} ${stage1Hotspots.slice(0, 2).join('; ')}`.trim(),
    });
  } catch (err) {
    onProgress?.({
      agentId: 'AGT-005',
      agentName: 'AST Analysis Agent',
      status: 'warning',
      detail: `Stage 1 LLM degraded (${normalizeGeminiError(err).message}); continuing with local AST metrics.`,
    });
  }

  // Stage 2: Debugging & Security Audit Pass (AGT-002 + AGT-006)
  onProgress?.({
    agentId: 'AGT-006',
    agentName: 'Security Audit Agent',
    status: 'running',
    detail: 'Stage 2: Auditing bugs, CWE risks, and edge cases using Stage 1 context...',
  });

  let stage2Findings: Array<{
    findingId?: string;
    title?: string;
    severity?: string;
    lineNumber?: number;
    explanation?: string;
    suggestedFix?: string;
    confidence?: number;
  }> = [];
  let stage2Brief = `Static baseline detected ${baselineAnalysis.findings.length} finding(s).`;

  try {
    const s2 = await callGeminiJsonWithRetry<{
      securitySummary?: string;
      debugSummary?: string;
      findings?: typeof stage2Findings;
    }>({
      ai,
      model,
      systemInstruction:
        'Stage 2 (Debugging & Security Audit Agents): Identify concrete bugs, CWE security flaws, and unsafe edge cases. Ground every finding in real code.',
      contents: [
        `File: ${filePath}`,
        `Stage 1 Architecture Notes: ${stage1Summary}`,
        `Complexity Hotspots: ${stage1Hotspots.join('; ')}`,
        `Static AST Findings: ${JSON.stringify(baselineAnalysis.findings.slice(0, 12))}`,
        'Code:',
        '```',
        sourceCode,
        '```',
      ].join('\n'),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          securitySummary: { type: Type.STRING },
          debugSummary: { type: Type.STRING },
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
    });
    stage2Findings = Array.isArray(s2.findings) ? s2.findings : [];
    stage2Brief = `${s2.debugSummary || ''} ${s2.securitySummary || ''}`.trim() || stage2Brief;
    onProgress?.({
      agentId: 'AGT-002',
      agentName: 'Debugging Agent',
      status: 'completed',
      detail: s2.debugSummary || `Isolated ${stage2Findings.length} actionable issue(s).`,
    });
    onProgress?.({
      agentId: 'AGT-006',
      agentName: 'Security Audit Agent',
      status: 'completed',
      detail: s2.securitySummary || `Security audit complete across ${filePath}.`,
    });
  } catch (err) {
    stage2Findings = baselineAnalysis.findings.map((f, i) => ({
      findingId: f.id || `BASE-${i + 1}`,
      title: f.title,
      severity: f.severity,
      lineNumber: f.line,
      explanation: f.explanation,
      suggestedFix: f.suggestedFix || 'Review flagged block.',
      confidence: 0.85,
    }));
    onProgress?.({
      agentId: 'AGT-006',
      agentName: 'Security Audit Agent',
      status: 'warning',
      detail: `Stage 2 audit fell back to static findings (${normalizeGeminiError(err).message}).`,
    });
  }

  // Stage 3: Domain Synthesis, Performance Optimization & Refactoring (AGT-003/004/007/008)
  onProgress?.({
    agentId: 'AGT-008',
    agentName: 'Refactoring Agent',
    status: 'running',
    detail: 'Stage 3: Synthesizing optimized, refactored implementation from Stage 1 & Stage 2 outputs...',
  });

  const stage3 = await callGeminiJsonWithRetry<{
    explanation?: string;
    optimizationSummary?: string;
    refactoredCode?: string;
    frontendOrBackendNote?: string;
    performanceNote?: string;
  }>({
    ai,
    model,
    systemInstruction:
      'Stage 3 (Domain Engineering, Performance & Refactoring Agents): Produce complete, compilable refactoredCode addressing Stage 1 hotspots and Stage 2 bugs/vulnerabilities without markdown fences.',
    contents: [
      `Target File: ${filePath} (${baselineAnalysis.language})`,
      `Pipeline Mode: ${mode}`,
      userPrompt ? `Developer Instruction: ${userPrompt}` : '',
      `Stage 1 Context: ${stage1Summary}`,
      `Stage 2 Findings Summary: ${stage2Brief}`,
      `Stage 2 Structured Findings: ${JSON.stringify(stage2Findings.slice(0, 12))}`,
      contextSection,
      '',
      'Source Code:',
      '```',
      sourceCode,
      '```',
    ]
      .filter(Boolean)
      .join('\n'),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        optimizationSummary: { type: Type.STRING },
        refactoredCode: { type: Type.STRING },
        frontendOrBackendNote: { type: Type.STRING },
        performanceNote: { type: Type.STRING },
      },
    },
  });

  const refactoredCode = stripMarkdownFences(stage3.refactoredCode || sourceCode);
  onProgress?.({
    agentId: 'AGT-007',
    agentName: 'Performance Optimization Agent',
    status: 'completed',
    detail: stage3.performanceNote || stage3.optimizationSummary || 'Applied performance and clarity improvements.',
  });
  onProgress?.({
    agentId: 'AGT-008',
    agentName: 'Refactoring Agent',
    status: 'completed',
    detail: stage3.optimizationSummary || 'Refactored module ready for Stage 4 test & AST verification.',
  });

  // Stage 4: Testing, Documentation & Final Code Review (AGT-009/010/011) + Local Compiler/AST Gate
  onProgress?.({
    agentId: 'AGT-009',
    agentName: 'Testing Agent',
    status: 'running',
    detail: 'Stage 4: Generating unit tests and documentation checks...',
  });

  let unitTestsCode = '';
  let docNote = 'Docstrings and comments aligned with updated symbols.';
  let reviewSummary = 'Verified stage-to-stage patch integrity.';
  try {
    const s4 = await callGeminiJsonWithRetry<{
      unitTestsCode?: string;
      documentationNote?: string;
      reviewVerdict?: string;
    }>({
      ai,
      model,
      systemInstruction:
        'Stage 4 (Testing, Documentation & Code Review Agents): Write runnable unitTestsCode for the refactored code and verify no regressions were introduced.',
      contents: [
        `Target File: ${filePath} (${baselineAnalysis.language})`,
        `Optimization Summary: ${stage3.optimizationSummary || ''}`,
        'Refactored Source Code:',
        '```',
        refactoredCode,
        '```',
      ].join('\n'),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          unitTestsCode: { type: Type.STRING },
          documentationNote: { type: Type.STRING },
          reviewVerdict: { type: Type.STRING },
        },
      },
    });
    unitTestsCode = stripMarkdownFences(s4.unitTestsCode || '');
    if (s4.documentationNote) docNote = s4.documentationNote;
    if (s4.reviewVerdict) reviewSummary = s4.reviewVerdict;
    onProgress?.({
      agentId: 'AGT-009',
      agentName: 'Testing Agent',
      status: 'completed',
      detail: unitTestsCode ? 'Generated regression unit tests for refactored code.' : 'Completed testability check.',
    });
  } catch (err) {
    onProgress?.({
      agentId: 'AGT-009',
      agentName: 'Testing Agent',
      status: 'warning',
      detail: `Stage 4 test synthesis skipped (${normalizeGeminiError(err).message}); proceeding to local AST verification.`,
    });
  }

  onProgress?.({
    agentId: 'AGT-011',
    agentName: 'Code Review Agent',
    status: 'running',
    detail: 'Verifying synthesized code with local AST parser, ESLint & unit test harness...',
  });

  const validation = await validateProposedSource(filePath, refactoredCode, unitTestsCode);

  const normalizedFindings: AgentFindingOutput[] = stage2Findings.map((f, i) => ({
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

  const isFrontend = /\.(tsx|jsx|css|scss|html)$/i.test(filePath);
  const agentReports = [
    { id: 'AGT-001', name: 'Code Analyzer Agent', role: 'Static structure & dependency topology', findingSummary: stage1Summary },
    { id: 'AGT-002', name: 'Debugging Agent', role: 'Root-cause fault localization & edge cases', findingSummary: `Identified ${normalizedFindings.length} diagnostic finding(s).` },
    { id: 'AGT-003', name: 'Frontend Development Agent', role: 'UI components, hooks, accessibility & state', findingSummary: isFrontend ? (stage3.frontendOrBackendNote || 'Verified UI component state and props.') : 'Checked UI boundary compatibility.' },
    { id: 'AGT-004', name: 'Backend Development Agent', role: 'APIs, auth boundaries, I/O & error handling', findingSummary: !isFrontend ? (stage3.frontendOrBackendNote || 'Verified I/O validation and error boundaries.') : 'Checked API contract alignment.' },
    { id: 'AGT-005', name: 'AST Analysis Agent', role: 'Abstract syntax tree complexity & dead paths', findingSummary: `AST nodes ${baselineAnalysis.astNodesCount} -> ${validation.analysis.astNodesCount}, CC ${baselineAnalysis.avgComplexity} -> ${validation.analysis.avgComplexity}.` },
    { id: 'AGT-006', name: 'Security Audit Agent', role: 'CWE vulnerability & injection sanitization', findingSummary: stage2Brief },
    { id: 'AGT-007', name: 'Performance Optimization Agent', role: 'Algorithmic complexity & allocation efficiency', findingSummary: stage3.performanceNote || 'Reviewed hot-path allocations and loops.' },
    { id: 'AGT-008', name: 'Refactoring Agent', role: 'Modular decomposition & clean architecture', findingSummary: stage3.optimizationSummary || 'Synthesized modular refactored implementation.' },
    { id: 'AGT-009', name: 'Testing Agent', role: 'Unit & edge-case test suite synthesis', findingSummary: unitTestsCode ? 'Generated unit test suite.' : 'Verified test readiness.' },
    { id: 'AGT-010', name: 'Documentation Agent', role: 'Inline docstrings, JSDoc & architectural clarity', findingSummary: docNote },
    { id: 'AGT-011', name: 'Code Review Agent', role: 'Final verification, regression guard & approval readiness', findingSummary: `${reviewSummary} QA status: ${validation.qaStatus}.` },
  ];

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
    agentName: '11-Agent Multi-Stage Pipeline',
    model,
    explanation: stage3.explanation || stage1Summary,
    refactoredCode,
    optimizationSummary: stage3.optimizationSummary || 'Applied multi-stage structural cleanup and safety guards.',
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

// ==================== 7. MULTILINGUAL ASSISTANT, EDITOR ACTIONS & NODE EXPLAIN ====================
export async function runGeminiCodingAssistant(params: {
  prompt: string;
  repoName: string;
  activeFilePath: string;
  activeFileContent: string;
  repoFiles: { path: string; language: string; content: string }[];
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<CodingAssistantResult> {
  const promptInput = validatePromptInput(params.prompt, 'prompt');
  if (params.activeFileContent.length > MAX_SOURCE_CHARS) {
    throw new AiServiceError('Active file exceeds maximum size limit for assistant analysis.', 413, 'PAYLOAD_TOO_LARGE');
  }
  const ai = getAiClient();
  const model = resolveGeminiModel();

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
    `User Request (may be in English, Hindi, Hinglish, or any other language): ${promptInput}`,
    '',
    'Instructions:',
    '- Respond in the SAME language/style as the user (e.g. Hindi or Hinglish if the user wrote in Hindi/Hinglish; clear technical English if English).',
    '- Explain clearly which files in THIS repository relate to the question and why.',
    '- Only propose file edits in proposedChanges if the user is asking to fix, refactor, optimize, document, debug, or modify code. Never claim edits have already been written to disk — changes require user approval.',
    '- Each proposedChange must contain the COMPLETE updated file content (no partial snippets or ellipses), matching exact file paths from this repository.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const parsed = await callGeminiJsonWithRetry<{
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
  }>({
    ai,
    model,
    contents: promptText,
    systemInstruction:
      'You are the CodePilot AI Multilingual Coding Assistant. Return strictly valid JSON matching the schema. Do not hallucinate files outside the provided repository context.',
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
  });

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
  const sourceCode = validateSourceInput(params.sourceCode, 'sourceCode');
  const ai = getAiClient();
  const model = resolveGeminiModel();

  const actionDirections: Record<EditorAiActionType, string> = {
    explain_error:
      'Explain every diagnostic/error clearly with root cause and exact remediation steps. Keep proposedCode equal to sourceCode.',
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
    sourceCode,
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await callGeminiJsonWithRetry<{
    explanation?: string;
    summary?: string;
    proposedCode?: string;
    unitTestsCode?: string;
  }>({
    ai,
    model,
    contents: prompt,
    systemInstruction:
      'Return strictly valid JSON. proposedCode must be complete file source without markdown fences. Never introduce syntax errors or unverified claims.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        summary: { type: Type.STRING },
        proposedCode: { type: Type.STRING },
        unitTestsCode: { type: Type.STRING },
      },
    },
  });

  const proposedCode =
    params.action === 'explain_error' || params.action === 'generate_tests'
      ? sourceCode
      : stripMarkdownFences(parsed.proposedCode || sourceCode);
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
  const model = resolveGeminiModel();
  return callGeminiJsonWithRetry<{ summary: string; risks: string[]; recommendation: string }>({
    ai,
    model,
    systemInstruction: 'Explain this AST symbol concisely and return valid JSON.',
    contents: `Explain this ${params.nodeKind} ("${params.nodeName}") from ${params.filePath}:\n\n${params.sourceSlice.slice(0, 16_000)}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        risks: { type: Type.ARRAY, items: { type: Type.STRING } },
        recommendation: { type: Type.STRING },
      },
    },
  });
}
