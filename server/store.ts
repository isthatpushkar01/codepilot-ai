import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { analyzeFileSource, type FileAnalysisSummary } from './analyzers/metricsCalculator.js';

export const ADMIN_EMAIL = 'is.that.pushkar01@gmail.com';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: string;
  backendRole: 'developer' | 'admin';
  emailVerified: boolean;
  organization: string;
  plan: 'Pro' | 'Enterprise' | 'Starter';
  stackTags: string[];
  passwordHash: string;
  passwordSalt: string;
  authProvider?: 'session' | 'firebase';
  firebaseUid?: string;
  createdAt: string;
}

export interface StoredPreferences {
  keymap: 'vscode' | 'vim' | 'emacs';
  diffMode: 'split' | 'unified';
  consensusPct: number;
  z3Timeout: number;
  notifications: {
    cveAlerts: boolean;
    prSynthesized: boolean;
    weeklyDigest: boolean;
    swarmFailure: boolean;
  };
}

export interface StoredFile {
  path: string;
  language: string;
  content: string;
  sha?: string;
  analysis?: FileAnalysisSummary;
}

export interface StoredRepo {
  id: string;
  ownerId: string;
  name: string;
  owner: string;
  fullName: string;
  language: string;
  langBadge: string;
  branch: string;
  commitSha: string;
  filesCount: number;
  astNodes: number;
  qualityScore: number;
  qualityDelta: string;
  issuesCount: number;
  status: 'Active' | 'Indexed' | 'Synced' | 'Attention';
  lastAnalyzed: string;
  description: string;
  sourceType: 'github' | 'zip' | 'sample';
  githubMeta?: {
    defaultBranch: string;
    private: boolean;
    htmlUrl: string;
    installationId?: number;
    updatedAt?: string;
  };
  files: StoredFile[];
}

export interface StoredGitHubConnection {
  userId: string;
  connected: boolean;
  githubLogin: string;
  githubAvatarUrl?: string;
  installationId?: number;
  encryptedToken: string;
  tokenType: 'oauth' | 'installation' | 'pat';
  scopes: string[];
  connectedAt: string;
  updatedAt: string;
  revokedReason?: string;
}

export interface StoredVersionSnapshot {
  id: string;
  ownerId: string;
  repoId: string;
  filePath: string;
  content: string;
  previousContent?: string;
  source: 'original' | 'manual_save' | 'ai_patch' | 'restore' | 'github_sync';
  authorName: string;
  authorId: string;
  summary: string;
  agentName?: string;
  patchId?: string;
  createdAt: string;
}

export interface StoredPatchFile {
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

export interface StoredPatchProposal {
  id: string;
  ownerId: string;
  repoId: string;
  title: string;
  source: 'assistant' | 'agent_swarm' | 'editor_action';
  agentName: string;
  prompt?: string;
  explanation: string;
  unitTestsCode?: string;
  status: 'pending' | 'accepted' | 'partially_accepted' | 'rejected';
  files: StoredPatchFile[];
  acceptedFiles?: string[];
  createdAt: string;
  decidedAt?: string;
}

export interface StoredAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  languageHint?: string;
  relatedFiles?: string[];
  patchId?: string;
  createdAt: string;
}

export interface StoredAssistantThread {
  repoId: string;
  ownerId: string;
  messages: StoredAssistantMessage[];
  updatedAt: string;
}

export interface StoredAuditEvent {
  id: string;
  ownerId: string;
  repoId?: string;
  action:
    | 'email_verification_pending'
    | 'email_verified'
    | 'github_connected'
    | 'github_disconnected'
    | 'github_branch_created'
    | 'github_commit_pushed'
    | 'github_pr_created'
    | 'file_saved'
    | 'patch_proposed'
    | 'patch_accepted'
    | 'patch_rejected'
    | 'version_restored'
    | 'assistant_query'
    | 'agent_swarm_run';
  actorName: string;
  detail: string;
  metadata?: Record<string, string | number | boolean>;
  timestamp: string;
}

export interface StoredWebhookEvent {
  id: string;
  event: string;
  deliveryId: string;
  repositoryFullName?: string;
  senderLogin?: string;
  summary: string;
  receivedAt: string;
}

export interface StoredRun {
  id: string;
  ownerId: string;
  repoId: string;
  repoName: string;
  commitSha: string;
  branch: string;
  trigger: string;
  status: 'Passed' | 'Issues Flagged' | 'Completed';
  qualityBefore: number;
  qualityAfter: number;
  issuesFound: number;
  astNodes: number;
  durationSec: number;
  timestamp: string;
  summary: string;
}

export interface StoredNotification {
  id: string;
  ownerId: string;
  title: string;
  detail: string;
  category: 'security' | 'refactor' | 'pipeline' | 'system';
  read: boolean;
  time: string;
  route: string;
}

export interface StoredReport {
  id: string;
  ownerId: string;
  title: string;
  repoName: string;
  scope: string;
  format: string;
  generatedAt: string;
  score: string;
  merkleHash: string;
  status: 'Certified' | 'Draft';
  summary: string;
  findingsCount: number;
  metrics: {
    maintainability: number;
    avgComplexity: number;
    duplicationPct: number;
    securityCritical: number;
  };
}

export interface PersistedDb {
  users: StoredUser[];
  sessions: Record<string, { userId: string; createdAt: string }>;
  repos: StoredRepo[];
  runs: StoredRun[];
  notifications: StoredNotification[];
  reports: StoredReport[];
  preferences: Record<string, StoredPreferences>;
  triagedFindings: Record<string, string[]>;
  passwordResetTokens: Record<string, { email: string; expiresAt: number }>;
  githubConnections: Record<string, StoredGitHubConnection>;
  versionSnapshots: StoredVersionSnapshot[];
  patchProposals: StoredPatchProposal[];
  assistantThreads: Record<string, StoredAssistantThread>;
  auditEvents: StoredAuditEvent[];
  githubWebhookEvents: StoredWebhookEvent[];
  verificationResendLog: Record<string, { lastSentAt: number; timestamps: number[] }>;
}

const DATA_DIR = path.resolve(process.cwd(), '.codepilot-data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

export const DEFAULT_PREFERENCES: StoredPreferences = {
  keymap: 'vscode',
  diffMode: 'split',
  consensusPct: 92,
  z3Timeout: 4500,
  notifications: {
    cveAlerts: true,
    prSynthesized: true,
    weeklyDigest: true,
    swarmFailure: true,
  },
};

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash, salt: actualSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!hash || !salt) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(hash, 'hex'));
}

export function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function resolveBackendRole(email: string, emailVerified: boolean): 'developer' | 'admin' {
  if (emailVerified && email.trim().toLowerCase() === ADMIN_EMAIL) {
    return 'admin';
  }
  return 'developer';
}

export function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    backendRole: u.backendRole || 'developer',
    emailVerified: Boolean(u.emailVerified),
    organization: u.organization,
    plan: u.plan,
    stackTags: u.stackTags,
    avatarInitials: computeInitials(u.name),
    authProvider: (u.authProvider || 'session') as 'session' | 'firebase',
  };
}

export function recordAuditEvent(
  db: PersistedDb,
  evt: Omit<StoredAuditEvent, 'id' | 'timestamp'>
) {
  db.auditEvents.unshift({
    id: `aud-${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...evt,
  });
  if (db.auditEvents.length > 500) {
    db.auditEvents = db.auditEvents.slice(0, 500);
  }
}

export function createVersionSnapshot(
  db: PersistedDb,
  params: Omit<StoredVersionSnapshot, 'id' | 'createdAt'>
): StoredVersionSnapshot {
  const snap: StoredVersionSnapshot = {
    id: `ver-${crypto.randomBytes(5).toString('hex')}`,
    createdAt: new Date().toISOString(),
    ...params,
  };
  db.versionSnapshots.unshift(snap);
  if (db.versionSnapshots.length > 800) {
    db.versionSnapshots = db.versionSnapshots.slice(0, 800);
  }
  return snap;
}

const SAMPLE_TS_AUTH = `import crypto from 'crypto';

export interface SessionToken {
  userId: string;
  issuedAt: number;
  signature: string;
}

export class AuthOrchestrator {
  private readonly cache = new Map<string, SessionToken>();

  public async authenticateSession(tokenId: string, secret: string): Promise<SessionToken> {
    if (!tokenId || tokenId.length < 8) {
      throw new Error('Invalid token identifier');
    }
    const existing = this.cache.get(tokenId);
    if (existing) {
      return existing;
    }

    const digest = crypto
      .createHmac('sha256', secret)
      .update(tokenId)
      .digest('hex');

    const record: SessionToken = {
      userId: tokenId.slice(0, 12),
      issuedAt: Date.now(),
      signature: digest,
    };

    this.cache.set(tokenId, record);
    return record;
  }

  public revokeSession(tokenId: string): boolean {
    return this.cache.delete(tokenId);
  }
}
`;

const SAMPLE_PY_VALIDATOR = `import hashlib
import json

def compute_payload_digest(payload: dict) -> str:
    serialized = json.dumps(payload, sort_keys=True)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

def normalize_scores(values, bucket=[]):
    total = 0
    for item in values:
        if item > 0:
            if item < 100:
                bucket.append(item)
                total += item
            else:
                bucket.append(100)
                total += 100
        elif item == 0:
            bucket.append(0)
    return total, bucket

def unsafe_eval_example(expr: str):
    return eval(expr)
`;

const SAMPLE_PY_TEST = `import unittest
from target_module import compute_payload_digest, normalize_scores

class TestValidator(unittest.TestCase):
    def test_digest_deterministic(self):
        d1 = compute_payload_digest({"b": 2, "a": 1})
        d2 = compute_payload_digest({"a": 1, "b": 2})
        self.assertEqual(d1, d2)

    def test_normalize_scores(self):
        total, items = normalize_scores([10, 20, 120], [])
        self.assertEqual(total, 130)
        self.assertEqual(items, [10, 20, 100])

if __name__ == "__main__":
    unittest.main()
`;

export function getSampleTestSuiteCode() {
  return SAMPLE_PY_TEST;
}

export async function seedWorkspaceForUser(db: PersistedDb, userId: string, org: string) {
  const tsAnalysis = await analyzeFileSource(SAMPLE_TS_AUTH, 'src/core/auth_orchestrator.ts');
  const pyAnalysis = await analyzeFileSource(SAMPLE_PY_VALIDATOR, 'services/token_validator.py');

  const repoId = `repo-${crypto.randomBytes(4).toString('hex')}`;
  const repo: StoredRepo = {
    id: repoId,
    ownerId: userId,
    name: 'codepilot-sample-workspace',
    owner: org || 'workspace',
    fullName: `${org || 'workspace'}/codepilot-sample-workspace`,
    language: 'TypeScript',
    langBadge: 'TS',
    branch: 'main',
    commitSha: 'a84f19c',
    filesCount: 2,
    astNodes: tsAnalysis.astNodesCount + pyAnalysis.astNodesCount,
    qualityScore: Number(
      ((tsAnalysis.maintainabilityIndex + pyAnalysis.maintainabilityIndex) / 2).toFixed(1)
    ),
    qualityDelta: 'Baseline',
    issuesCount: tsAnalysis.findings.length + pyAnalysis.findings.length,
    status: 'Active',
    lastAnalyzed: 'Just now',
    description: 'Starter TypeScript & Python workspace indexed with real AST & security rules.',
    sourceType: 'sample',
    files: [
      {
        path: 'src/core/auth_orchestrator.ts',
        language: 'TypeScript',
        content: SAMPLE_TS_AUTH,
        analysis: tsAnalysis,
      },
      {
        path: 'services/token_validator.py',
        language: 'Python',
        content: SAMPLE_PY_VALIDATOR,
        analysis: pyAnalysis,
      },
    ],
  };

  db.repos.unshift(repo);

  for (const file of repo.files) {
    createVersionSnapshot(db, {
      ownerId: userId,
      repoId,
      filePath: file.path,
      content: file.content,
      source: 'original',
      authorName: 'Workspace Seed',
      authorId: userId,
      summary: 'Initial baseline snapshot preserved for safe rollback.',
    });
  }

  const runId = `RUN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  db.runs.unshift({
    id: runId,
    ownerId: userId,
    repoId,
    repoName: repo.fullName,
    commitSha: repo.commitSha,
    branch: repo.branch,
    trigger: 'Initial Workspace Indexing',
    status: repo.issuesCount > 0 ? 'Issues Flagged' : 'Passed',
    qualityBefore: repo.qualityScore,
    qualityAfter: repo.qualityScore,
    issuesFound: repo.issuesCount,
    astNodes: repo.astNodes,
    durationSec: 1.4,
    timestamp: new Date().toISOString(),
    summary: `Indexed 2 source files (${repo.astNodes} AST nodes) and detected ${repo.issuesCount} actionable findings.`,
  });

  db.notifications.unshift(
    {
      id: `notif-${crypto.randomBytes(4).toString('hex')}`,
      ownerId: userId,
      title: 'Static AST Scan Completed',
      detail: `${repo.fullName} indexed (${repo.astNodes} AST nodes, ${repo.issuesCount} findings).`,
      category: 'security',
      read: false,
      time: 'Just now',
      route: '/security-analysis',
    },
    {
      id: `notif-${crypto.randomBytes(4).toString('hex')}`,
      ownerId: userId,
      title: 'Workspace Ready for Refactoring',
      detail: 'Open Refactoring Studio to inspect Monaco diffs and run AI validation.',
      category: 'refactor',
      read: false,
      time: 'Just now',
      route: '/refactoring-studio',
    }
  );

  db.reports.unshift({
    id: `REP-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    ownerId: userId,
    title: `${repo.name} Initial Codebase Audit`,
    repoName: repo.fullName,
    scope: `${repo.filesCount} source files analyzed`,
    format: 'JSON + SARIF',
    generatedAt: new Date().toISOString(),
    score: `${repo.qualityScore} / 100`,
    merkleHash: `0x${crypto.createHash('sha256').update(repo.id + repo.commitSha).digest('hex').slice(0, 12)}`,
    status: 'Certified',
    summary: `Automated AST quality and security baseline for ${repo.fullName}.`,
    findingsCount: repo.issuesCount,
    metrics: {
      maintainability: repo.qualityScore,
      avgComplexity: Number(
        ((tsAnalysis.avgComplexity + pyAnalysis.avgComplexity) / 2).toFixed(1)
      ),
      duplicationPct: Number(
        ((tsAnalysis.duplicationPct + pyAnalysis.duplicationPct) / 2).toFixed(1)
      ),
      securityCritical:
        tsAnalysis.findings.filter((f) => f.severity === 'Critical').length +
        pyAnalysis.findings.filter((f) => f.severity === 'Critical').length,
    },
  });
}

export async function upsertFirebaseUser(
  db: PersistedDb,
  params: { uid: string; email: string; name: string; emailVerified: boolean }
): Promise<{ user: StoredUser; created: boolean }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  let user = db.users.find(
    (u) => u.firebaseUid === params.uid || u.email.toLowerCase() === normalizedEmail
  );

  if (user) {
    user.firebaseUid = params.uid;
    user.authProvider = 'firebase';
    user.emailVerified = params.emailVerified;
    user.backendRole = resolveBackendRole(normalizedEmail, params.emailVerified);
    if (!user.name && params.name) user.name = params.name;
    return { user, created: false };
  }

  const orgSlug = (normalizedEmail.split('@')[0] || 'firebase-user')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');

  user = {
    id: `fb-${params.uid}`,
    firebaseUid: params.uid,
    authProvider: 'firebase',
    name: params.name.trim() || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    role: 'Software Engineer',
    backendRole: resolveBackendRole(normalizedEmail, params.emailVerified),
    emailVerified: params.emailVerified,
    organization: orgSlug,
    plan: 'Pro',
    stackTags: ['TypeScript', 'Python'],
    passwordHash: '',
    passwordSalt: '',
    createdAt: new Date().toISOString(),
  };

  db.users.push(user);
  await seedWorkspaceForUser(db, user.id, orgSlug);
  return { user, created: true };
}

let cachedDb: PersistedDb | null = null;
let saveQueue: Promise<void> = Promise.resolve();

function normalizeDbShape(parsed: Partial<PersistedDb>): PersistedDb {
  const users = Array.isArray(parsed.users)
    ? parsed.users.map((u) => ({
        ...u,
        emailVerified: typeof u.emailVerified === 'boolean' ? u.emailVerified : true,
        backendRole:
          u.backendRole === 'admin' &&
          u.email.toLowerCase() === ADMIN_EMAIL &&
          (typeof u.emailVerified === 'boolean' ? u.emailVerified : true)
            ? ('admin' as const)
            : ('developer' as const),
      }))
    : [];

  return {
    users,
    sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    repos: Array.isArray(parsed.repos) ? parsed.repos : [],
    runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    preferences: parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : {},
    triagedFindings:
      parsed.triagedFindings && typeof parsed.triagedFindings === 'object' ? parsed.triagedFindings : {},
    passwordResetTokens:
      parsed.passwordResetTokens && typeof parsed.passwordResetTokens === 'object'
        ? parsed.passwordResetTokens
        : {},
    githubConnections:
      parsed.githubConnections && typeof parsed.githubConnections === 'object'
        ? parsed.githubConnections
        : {},
    versionSnapshots: Array.isArray(parsed.versionSnapshots) ? parsed.versionSnapshots : [],
    patchProposals: Array.isArray(parsed.patchProposals) ? parsed.patchProposals : [],
    assistantThreads:
      parsed.assistantThreads && typeof parsed.assistantThreads === 'object'
        ? parsed.assistantThreads
        : {},
    auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
    githubWebhookEvents: Array.isArray(parsed.githubWebhookEvents) ? parsed.githubWebhookEvents : [],
    verificationResendLog:
      parsed.verificationResendLog && typeof parsed.verificationResendLog === 'object'
        ? parsed.verificationResendLog
        : {},
  };
}

export async function loadDb(): Promise<PersistedDb> {
  if (cachedDb) return cachedDb;
  await fs.promises.mkdir(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = await fs.promises.readFile(DB_FILE, 'utf8');
      cachedDb = normalizeDbShape(JSON.parse(raw) as Partial<PersistedDb>);
      return cachedDb;
    } catch {
      // fall through to clean seed
    }
  }

  const demoCreds = hashPassword('CodePilot!2026');
  const demoUser: StoredUser = {
    id: 'user-demo-dev',
    name: 'Workspace Developer',
    email: 'developer@codepilot.dev',
    role: 'Principal Systems Engineer',
    backendRole: 'developer',
    emailVerified: true,
    organization: 'codepilot-labs',
    plan: 'Pro',
    stackTags: ['TypeScript', 'Python', 'React', 'Node.js'],
    passwordHash: demoCreds.hash,
    passwordSalt: demoCreds.salt,
    authProvider: 'session',
    createdAt: new Date().toISOString(),
  };

  cachedDb = normalizeDbShape({ users: [demoUser] });
  await seedWorkspaceForUser(cachedDb, demoUser.id, demoUser.organization);
  await saveDb();
  return cachedDb;
}

export async function saveDb(): Promise<void> {
  if (!cachedDb) return;
  const snapshot = JSON.stringify(cachedDb, null, 2);
  saveQueue = saveQueue
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmpFile, snapshot, 'utf8');
      await fs.promises.rename(tmpFile, DB_FILE);
    })
    .catch((err) => {
      console.error('Failed to persist CodePilot store.json:', err);
    });
  return saveQueue;
}

export function getFirebaseProjectConfig(): { configured: boolean; projectId?: string } {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) {
    return { configured: false };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    return { configured: Boolean(parsed.projectId), projectId: parsed.projectId };
  } catch {
    return { configured: false };
  }
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseProjectConfig().configured;
}
