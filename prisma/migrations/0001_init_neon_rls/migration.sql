-- CodePilot AI — Initial Neon PostgreSQL Schema & Row-Level Security (RLS) Migration

-- CreateEnum
CREATE TYPE "SystemRole" AS ENUM ('PLATFORM_ADMIN', 'ORG_ADMIN', 'DEVELOPER', 'REVIEWER', 'VIEWER');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "UploadSourceType" AS ENUM ('ZIP', 'MULTI_FILE', 'FOLDER', 'SAMPLE');

-- CreateEnum
CREATE TYPE "PatchStatus" AS ENUM ('PENDING', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'Pro',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_members" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "SystemRole" NOT NULL DEFAULT 'DEVELOPER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "role" "SystemRole" NOT NULL DEFAULT 'DEVELOPER',
    "engineeringTitle" TEXT NOT NULL DEFAULT 'Software Engineer',
    "plan" TEXT NOT NULL DEFAULT 'Pro',
    "organizationId" TEXT,
    "stackTags" TEXT[] DEFAULT ARRAY['TypeScript', 'Python']::TEXT[],
    "accountStatus" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "activeOrganizationId" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "keymap" TEXT NOT NULL DEFAULT 'vscode',
    "diffMode" TEXT NOT NULL DEFAULT 'split',
    "consensusPct" INTEGER NOT NULL DEFAULT 92,
    "z3Timeout" INTEGER NOT NULL DEFAULT 4500,
    "notifications" JSONB NOT NULL DEFAULT '{"cveAlerts":true,"prSynthesized":true,"weeklyDigest":true,"swarmFailure":true}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repositories" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "uploadType" "UploadSourceType" NOT NULL DEFAULT 'ZIP',
    "primaryLanguage" TEXT NOT NULL DEFAULT 'TypeScript',
    "langBadge" TEXT NOT NULL DEFAULT 'TS',
    "totalFiles" INTEGER NOT NULL DEFAULT 0,
    "totalFolders" INTEGER NOT NULL DEFAULT 0,
    "totalSizeBytes" INTEGER NOT NULL DEFAULT 0,
    "astNodesCount" INTEGER NOT NULL DEFAULT 0,
    "issuesCount" INTEGER NOT NULL DEFAULT 0,
    "qualityScore" DOUBLE PRECISION NOT NULL DEFAULT 85,
    "qualityDelta" TEXT NOT NULL DEFAULT 'Baseline',
    "status" TEXT NOT NULL DEFAULT 'Active',
    "analysisStatus" TEXT NOT NULL DEFAULT 'completed',
    "storageProvider" TEXT NOT NULL DEFAULT 'local_server',
    "storagePrefix" TEXT NOT NULL DEFAULT '',
    "lastAnalyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repositories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repository_shares" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "sharedWithUserId" TEXT NOT NULL,
    "role" "SystemRole" NOT NULL DEFAULT 'VIEWER',
    "grantedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repository_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repository_files" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "folderPath" TEXT NOT NULL DEFAULT '',
    "fileName" TEXT NOT NULL,
    "extension" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT 'Plaintext',
    "mimeType" TEXT NOT NULL DEFAULT 'text/plain',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "checksumSha256" TEXT NOT NULL DEFAULT '',
    "storageReference" TEXT NOT NULL,
    "storageProvider" TEXT NOT NULL DEFAULT 'local_server',
    "isBinary" BOOLEAN NOT NULL DEFAULT false,
    "loc" INTEGER NOT NULL DEFAULT 0,
    "astNodesCount" INTEGER NOT NULL DEFAULT 0,
    "avgComplexity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "maintainabilityIndex" DOUBLE PRECISION NOT NULL DEFAULT 85,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repository_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repository_analyses" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "loc" INTEGER NOT NULL DEFAULT 0,
    "astNodesCount" INTEGER NOT NULL DEFAULT 0,
    "maxDepth" INTEGER NOT NULL DEFAULT 1,
    "parseLatencyMs" INTEGER NOT NULL DEFAULT 1,
    "avgComplexity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "duplicationPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maintainabilityIndex" DOUBLE PRECISION NOT NULL DEFAULT 85,
    "capabilityTier" TEXT NOT NULL DEFAULT 'heuristic',
    "capabilityLabel" TEXT NOT NULL DEFAULT 'Static Analyzer',
    "syntaxErrors" JSONB NOT NULL DEFAULT '[]',
    "diagnostics" JSONB NOT NULL DEFAULT '[]',
    "findings" JSONB NOT NULL DEFAULT '[]',
    "nodes" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repository_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_runs" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "repositoryId" TEXT NOT NULL,
    "repoName" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "qualityBefore" DOUBLE PRECISION NOT NULL,
    "qualityAfter" DOUBLE PRECISION NOT NULL,
    "issuesFound" INTEGER NOT NULL DEFAULT 0,
    "astNodes" INTEGER NOT NULL DEFAULT 0,
    "durationSec" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ast_graphs" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "nodesJson" JSONB NOT NULL,
    "edgesJson" JSONB NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ast_graphs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refactoring_patches" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "repositoryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "agentName" TEXT NOT NULL,
    "prompt" TEXT,
    "explanation" TEXT NOT NULL,
    "unitTestsCode" TEXT,
    "status" "PatchStatus" NOT NULL DEFAULT 'PENDING',
    "filesMeta" JSONB NOT NULL,
    "acceptedFiles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refactoring_patches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_versions" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "repositoryId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "agentName" TEXT,
    "patchId" TEXT,
    "summary" TEXT NOT NULL,
    "storageReference" TEXT NOT NULL,
    "checksumSha256" TEXT NOT NULL DEFAULT '',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "code_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "organizationId" TEXT,
    "title" TEXT NOT NULL DEFAULT 'CodePilot Assistant Thread',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "languageHint" TEXT,
    "relatedFiles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "patchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "repositoryId" TEXT,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "route" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "repositoryId" TEXT,
    "title" TEXT NOT NULL,
    "repoName" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "score" TEXT NOT NULL,
    "merkleHash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "findingsCount" INTEGER NOT NULL DEFAULT 0,
    "metrics" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "triaged_findings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "repositoryId" TEXT,
    "findingId" TEXT NOT NULL,
    "triaged" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "triaged_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_resend_logs" (
    "id" TEXT NOT NULL,
    "rateKey" TEXT NOT NULL,
    "lastSentAt" BIGINT NOT NULL,
    "timestamps" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_resend_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");
CREATE INDEX "organization_members_userId_idx" ON "organization_members"("userId");
CREATE UNIQUE INDEX "organization_members_organizationId_userId_key" ON "organization_members"("organizationId", "userId");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_organizationId_idx" ON "users"("organizationId");
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");
CREATE INDEX "accounts_userId_idx" ON "accounts"("userId");
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");
CREATE UNIQUE INDEX "user_preferences_userId_key" ON "user_preferences"("userId");
CREATE INDEX "repositories_ownerId_idx" ON "repositories"("ownerId");
CREATE INDEX "repositories_organizationId_idx" ON "repositories"("organizationId");
CREATE INDEX "repository_shares_sharedWithUserId_idx" ON "repository_shares"("sharedWithUserId");
CREATE UNIQUE INDEX "repository_shares_repositoryId_sharedWithUserId_key" ON "repository_shares"("repositoryId", "sharedWithUserId");
CREATE INDEX "repository_files_repositoryId_idx" ON "repository_files"("repositoryId");
CREATE UNIQUE INDEX "repository_files_repositoryId_filePath_key" ON "repository_files"("repositoryId", "filePath");
CREATE INDEX "repository_analyses_repositoryId_idx" ON "repository_analyses"("repositoryId");
CREATE UNIQUE INDEX "repository_analyses_fileId_key" ON "repository_analyses"("fileId");
CREATE INDEX "analysis_runs_ownerId_idx" ON "analysis_runs"("ownerId");
CREATE INDEX "analysis_runs_repositoryId_idx" ON "analysis_runs"("repositoryId");
CREATE INDEX "ast_graphs_repositoryId_idx" ON "ast_graphs"("repositoryId");
CREATE UNIQUE INDEX "ast_graphs_repositoryId_filePath_key" ON "ast_graphs"("repositoryId", "filePath");
CREATE INDEX "refactoring_patches_ownerId_idx" ON "refactoring_patches"("ownerId");
CREATE INDEX "refactoring_patches_repositoryId_idx" ON "refactoring_patches"("repositoryId");
CREATE INDEX "code_versions_ownerId_repositoryId_idx" ON "code_versions"("ownerId", "repositoryId");
CREATE INDEX "code_versions_repositoryId_filePath_idx" ON "code_versions"("repositoryId", "filePath");
CREATE INDEX "ai_conversations_userId_idx" ON "ai_conversations"("userId");
CREATE UNIQUE INDEX "ai_conversations_userId_repositoryId_key" ON "ai_conversations"("userId", "repositoryId");
CREATE INDEX "ai_messages_conversationId_idx" ON "ai_messages"("conversationId");
CREATE INDEX "audit_logs_ownerId_idx" ON "audit_logs"("ownerId");
CREATE INDEX "audit_logs_organizationId_idx" ON "audit_logs"("organizationId");
CREATE INDEX "audit_logs_repositoryId_idx" ON "audit_logs"("repositoryId");
CREATE INDEX "notifications_ownerId_idx" ON "notifications"("ownerId");
CREATE INDEX "reports_ownerId_idx" ON "reports"("ownerId");
CREATE INDEX "triaged_findings_userId_idx" ON "triaged_findings"("userId");
CREATE UNIQUE INDEX "triaged_findings_userId_findingId_key" ON "triaged_findings"("userId", "findingId");
CREATE UNIQUE INDEX "verification_resend_logs_rateKey_key" ON "verification_resend_logs"("rateKey");

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repositories" ADD CONSTRAINT "repositories_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repositories" ADD CONSTRAINT "repositories_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "repository_shares" ADD CONSTRAINT "repository_shares_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repository_shares" ADD CONSTRAINT "repository_shares_sharedWithUserId_fkey" FOREIGN KEY ("sharedWithUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repository_shares" ADD CONSTRAINT "repository_shares_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repository_files" ADD CONSTRAINT "repository_files_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repository_analyses" ADD CONSTRAINT "repository_analyses_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "repository_analyses" ADD CONSTRAINT "repository_analyses_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "repository_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "analysis_runs" ADD CONSTRAINT "analysis_runs_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ast_graphs" ADD CONSTRAINT "ast_graphs_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "refactoring_patches" ADD CONSTRAINT "refactoring_patches_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "refactoring_patches" ADD CONSTRAINT "refactoring_patches_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "refactoring_patches" ADD CONSTRAINT "refactoring_patches_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_versions" ADD CONSTRAINT "code_versions_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_versions" ADD CONSTRAINT "code_versions_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "triaged_findings" ADD CONSTRAINT "triaged_findings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ==============================================================================
-- POSTGRESQL ROW-LEVEL SECURITY (RLS) POLICIES & NON-SUPERUSER APPLICATION ROLE
-- ==============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'codepilot_app') THEN
    CREATE ROLE codepilot_app NOLOGIN NOBYPASSRLS;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping codepilot_app role creation due to Neon privilege limits; FORCE ROW LEVEL SECURITY still applies.';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'codepilot_app') THEN
    GRANT USAGE ON SCHEMA public TO codepilot_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO codepilot_app;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping codepilot_app grants.';
END $$;

-- Helper functions for transaction-local RLS evaluation (safe on pooled Neon connections)
CREATE OR REPLACE FUNCTION app_uid() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '');
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_user_role', true), ''), 'VIEWER');
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_org_id() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '');
$$ LANGUAGE SQL STABLE;

-- Enable & Force RLS across tenant/user-scoped workspace tables
ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_preferences" FORCE ROW LEVEL SECURITY;

ALTER TABLE "organization_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_members" FORCE ROW LEVEL SECURITY;

ALTER TABLE "repositories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "repositories" FORCE ROW LEVEL SECURITY;

ALTER TABLE "repository_shares" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "repository_shares" FORCE ROW LEVEL SECURITY;

ALTER TABLE "repository_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "repository_files" FORCE ROW LEVEL SECURITY;

ALTER TABLE "repository_analyses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "repository_analyses" FORCE ROW LEVEL SECURITY;

ALTER TABLE "analysis_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analysis_runs" FORCE ROW LEVEL SECURITY;

ALTER TABLE "ast_graphs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ast_graphs" FORCE ROW LEVEL SECURITY;

ALTER TABLE "refactoring_patches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refactoring_patches" FORCE ROW LEVEL SECURITY;

ALTER TABLE "code_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "code_versions" FORCE ROW LEVEL SECURITY;

ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_conversations" FORCE ROW LEVEL SECURITY;

ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_messages" FORCE ROW LEVEL SECURITY;

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;

ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;

ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reports" FORCE ROW LEVEL SECURITY;

ALTER TABLE "triaged_findings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "triaged_findings" FORCE ROW LEVEL SECURITY;

-- Policies: user_preferences
CREATE POLICY "user_preferences_isolation" ON "user_preferences"
  USING ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN')
  WITH CHECK ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

-- Policies: organization_members
CREATE POLICY "org_members_isolation" ON "organization_members"
  USING (
    "userId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR "userId" = app_uid()
  );

-- Policies: repositories (owner, shared collaborator, org admin, or platform admin)
CREATE POLICY "repositories_select" ON "repositories"
  FOR SELECT USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "repositories"."id"
        AND rs."sharedWithUserId" = app_uid()
    )
  );

CREATE POLICY "repositories_insert" ON "repositories"
  FOR INSERT WITH CHECK (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
  );

CREATE POLICY "repositories_update" ON "repositories"
  FOR UPDATE USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "repositories"."id"
        AND rs."sharedWithUserId" = app_uid()
        AND rs."role" IN ('DEVELOPER', 'ORG_ADMIN')
    )
  )
  WITH CHECK (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
  );

CREATE POLICY "repositories_delete" ON "repositories"
  FOR DELETE USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
  );

-- Policies: repository_shares
CREATE POLICY "repo_shares_isolation" ON "repository_shares"
  USING (
    "sharedWithUserId" = app_uid()
    OR "grantedById" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_shares"."repositoryId"
        AND (r."ownerId" = app_uid() OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id()))
    )
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_shares"."repositoryId"
        AND (r."ownerId" = app_uid() OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id()))
    )
  );

-- Policies: repository_files & repository_analyses & ast_graphs (derived from repository access)
CREATE POLICY "repo_files_isolation" ON "repository_files"
  USING (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_files"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
          OR EXISTS (
            SELECT 1 FROM "repository_shares" rs
            WHERE rs."repositoryId" = r."id" AND rs."sharedWithUserId" = app_uid()
          )
        )
    )
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_files"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
          OR EXISTS (
            SELECT 1 FROM "repository_shares" rs
            WHERE rs."repositoryId" = r."id"
              AND rs."sharedWithUserId" = app_uid()
              AND rs."role" IN ('DEVELOPER', 'REVIEWER', 'ORG_ADMIN')
          )
        )
    )
  );

CREATE POLICY "repo_analyses_isolation" ON "repository_analyses"
  USING (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_analyses"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
          OR EXISTS (
            SELECT 1 FROM "repository_shares" rs
            WHERE rs."repositoryId" = r."id" AND rs."sharedWithUserId" = app_uid()
          )
        )
    )
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "repository_analyses"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
          OR EXISTS (
            SELECT 1 FROM "repository_shares" rs
            WHERE rs."repositoryId" = r."id"
              AND rs."sharedWithUserId" = app_uid()
              AND rs."role" IN ('DEVELOPER', 'REVIEWER', 'ORG_ADMIN')
          )
        )
    )
  );

CREATE POLICY "ast_graphs_isolation" ON "ast_graphs"
  USING (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "ast_graphs"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
          OR EXISTS (
            SELECT 1 FROM "repository_shares" rs
            WHERE rs."repositoryId" = r."id" AND rs."sharedWithUserId" = app_uid()
          )
        )
    )
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repositories" r
      WHERE r."id" = "ast_graphs"."repositoryId"
        AND (
          r."ownerId" = app_uid()
          OR (app_role() = 'ORG_ADMIN' AND r."organizationId" = app_org_id())
        )
    )
  );

-- Policies: analysis_runs, refactoring_patches, code_versions, audit_logs, reports
CREATE POLICY "analysis_runs_isolation" ON "analysis_runs"
  USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "analysis_runs"."repositoryId" AND rs."sharedWithUserId" = app_uid()
    )
  )
  WITH CHECK ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "patches_isolation" ON "refactoring_patches"
  USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "refactoring_patches"."repositoryId" AND rs."sharedWithUserId" = app_uid()
    )
  )
  WITH CHECK (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "refactoring_patches"."repositoryId"
        AND rs."sharedWithUserId" = app_uid()
        AND rs."role" IN ('DEVELOPER', 'REVIEWER', 'ORG_ADMIN')
    )
  );

CREATE POLICY "code_versions_isolation" ON "code_versions"
  USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
    OR EXISTS (
      SELECT 1 FROM "repository_shares" rs
      WHERE rs."repositoryId" = "code_versions"."repositoryId" AND rs."sharedWithUserId" = app_uid()
    )
  )
  WITH CHECK ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "ai_conversations_isolation" ON "ai_conversations"
  USING ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN')
  WITH CHECK ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "ai_messages_isolation" ON "ai_messages"
  USING (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "ai_conversations" c
      WHERE c."id" = "ai_messages"."conversationId" AND c."userId" = app_uid()
    )
  )
  WITH CHECK (
    app_role() = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM "ai_conversations" c
      WHERE c."id" = "ai_messages"."conversationId" AND c."userId" = app_uid()
    )
  );

CREATE POLICY "audit_logs_isolation" ON "audit_logs"
  USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
  )
  WITH CHECK ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "notifications_isolation" ON "notifications"
  USING ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN')
  WITH CHECK ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "reports_isolation" ON "reports"
  USING (
    "ownerId" = app_uid()
    OR app_role() = 'PLATFORM_ADMIN'
    OR (app_role() = 'ORG_ADMIN' AND "organizationId" = app_org_id())
  )
  WITH CHECK ("ownerId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');

CREATE POLICY "triaged_findings_isolation" ON "triaged_findings"
  USING ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN')
  WITH CHECK ("userId" = app_uid() OR app_role() = 'PLATFORM_ADMIN');
