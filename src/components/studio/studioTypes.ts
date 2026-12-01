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
  source: 'original' | 'manual_save' | 'ai_patch' | 'restore' | 'github_sync';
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
