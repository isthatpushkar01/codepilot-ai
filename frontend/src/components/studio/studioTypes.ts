export interface StudioDiagnostic {
  line: number;
  column?: number;
  severity: 'error' | 'warning' | 'info' | string;
  ruleId: string;
  message: string;
}

export interface StudioFinding {
  id: string;
  title: string;
  severity: string;
  category: string;
  cwe?: string;
  line: number;
  explanation: string;
  suggestedFix?: string;
}

export interface StudioFile {
  path: string;
  language: string;
  content: string;
  analysis?: {
    capabilityTier?: string;
    capabilityLabel?: string;
    loc: number;
    astNodesCount: number;
    avgComplexity: number;
    maintainabilityIndex: number;
    syntaxErrors: { line: number; message: string }[];
    diagnostics: StudioDiagnostic[];
    findings: StudioFinding[];
  };
}

export interface VersionSnapshot {
  id: string;
  repoId: string;
  filePath: string;
  content: string;
  previousContent?: string;
  source: 'original' | 'manual_save' | 'ai_patch' | 'restore';
  authorName: string;
  summary: string;
  agentName?: string;
  patchId?: string;
  createdAt: string;
}

export interface StagedPatchFile {
  filePath: string;
  language: string;
  originalContent: string;
  proposedContent: string;
  summary: string;
  rationale: string;
  qaStatus: 'verified' | 'needs_review' | 'rejected_syntax';
  syntaxValid: boolean;
  errorsCount: number;
}

export interface StagedPatchProposal {
  id: string;
  repoId: string;
  title: string;
  source: 'assistant' | 'agent_swarm' | 'editor_action';
  agentName: string;
  prompt?: string;
  explanation: string;
  unitTestsCode?: string;
  status: 'pending' | 'accepted' | 'partially_accepted' | 'rejected';
  files: StagedPatchFile[];
  acceptedFiles?: string[];
  createdAt: string;
}

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  languageHint?: string;
  relatedFiles?: string[];
  patchId?: string;
  createdAt: string;
}

export interface AiCodeGenerationResult {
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
  };
}

export interface AiCodeExplanationResult {
  model: string;
  filePath: string;
  language: string;
  overview: string;
  stepByStep: { title: string; lineRange: string; explanation: string }[];
  functionsAndClasses: { name: string; kind: string; purpose: string }[];
  dependencies: string[];
  executionFlow: string;
}

export interface AiCodeDebugResult {
  model: string;
  filePath: string;
  language: string;
  likelyCauses: string[];
  explanation: string;
  fixSteps: string[];
  correctedCode: string;
  unitTestsCode: string;
}

export interface AiCodeReviewResult {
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
