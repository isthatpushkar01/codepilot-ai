import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';

interface GitHubStatusPayload {
  connected: boolean;
  revokedReason: string | null;
  connection: {
    githubLogin: string;
    githubAvatarUrl?: string;
    installationId?: number;
    tokenType: 'oauth' | 'installation' | 'pat';
    scopes: string[];
    connectedAt: string;
    updatedAt: string;
  } | null;
  appConfig: {
    oauthConfigured: boolean;
    appSlug: string | null;
    appJwtConfigured: boolean;
    webhookConfigured: boolean;
    callbackUrl: string;
    webhookUrl: string;
  };
  recentWebhooks: {
    id: string;
    event: string;
    repositoryFullName?: string;
    summary: string;
    receivedAt: string;
  }[];
}

interface RemoteRepo {
  id: number;
  name: string;
  owner: string;
  fullName: string;
  private: boolean;
  description: string;
  defaultBranch: string;
  language: string;
  updatedAt: string;
  htmlUrl: string;
}

interface RemoteBranch {
  name: string;
  protected: boolean;
}

interface RemoteTreeEntry {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
}

const POPULAR_SAMPLES = [
  { slug: 'lodash/lodash', branch: 'main', note: 'JavaScript utility library' },
  { slug: 'pallets/flask', branch: 'main', note: 'Python WSGI framework' },
  { slug: 'colinhacks/zod', branch: 'main', note: 'TypeScript schema validation' },
];

export function GitHubConnectPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshWorkspace, setActiveRepo } = useWorkspace();
  const { addToast } = useToast();

  const [statusLoading, setStatusLoading] = useState(true);
  const [ghStatus, setGhStatus] = useState<GitHubStatusPayload | null>(null);
  const [reposLoading, setReposLoading] = useState(false);
  const [remoteRepos, setRemoteRepos] = useState<RemoteRepo[]>([]);
  const [repoSearch, setRepoSearch] = useState('');

  // Selected GitHub repo live API browser
  const [selectedRemote, setSelectedRemote] = useState<RemoteRepo | null>(null);
  const [branches, setBranches] = useState<RemoteBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [treeEntries, setTreeEntries] = useState<RemoteTreeEntry[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [codeQuery, setCodeQuery] = useState('');
  const [codeResults, setCodeResults] = useState<{ path: string; name: string }[]>([]);
  const [connectingRepo, setConnectingRepo] = useState(false);

  // Encrypted token / PAT connect drawer
  const [patInput, setPatInput] = useState('');
  const [savingPat, setSavingPat] = useState(false);
  const [showPatBox, setShowPatBox] = useState(false);

  // Secondary public import
  const [repoInput, setRepoInput] = useState('');
  const [manualBranch, setManualBranch] = useState('');
  const [manualImporting, setManualImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const loadGitHubRepos = useCallback(async () => {
    if (!token) return;
    setReposLoading(true);
    try {
      const res = await fetch('/api/github/repos?perPage=40', { headers: authHeaders });
      const data = await res.json();
      if (!res.ok) {
        if (data.revoked) {
          setErrorMsg(data.error || 'GitHub authorization was revoked. Reconnect GitHub.');
        }
        return;
      }
      setRemoteRepos(data.repositories || []);
    } finally {
      setReposLoading(false);
    }
  }, [authHeaders, token]);

  const fetchStatus = useCallback(async () => {
    if (!token) return;
    setStatusLoading(true);
    try {
      const res = await fetch('/api/github/status', { headers: authHeaders });
      if (res.ok) {
        const data = (await res.json()) as GitHubStatusPayload;
        setGhStatus(data);
        if (data.connected) {
          void loadGitHubRepos();
        } else {
          setRemoteRepos([]);
        }
      }
    } finally {
      setStatusLoading(false);
    }
  }, [authHeaders, token, loadGitHubRepos]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const d = event.data as { type?: string; login?: string; error?: string };
      if (!d || typeof d !== 'object') return;
      if (d.type === 'GITHUB_OAUTH_SUCCESS') {
        addToast({
          title: 'GitHub Connected',
          description: `Authorized @${d.login || 'github'} via secure server-side token storage.`,
          variant: 'success',
        });
        void fetchStatus();
      } else if (d.type === 'GITHUB_OAUTH_ERROR') {
        setErrorMsg(d.error || 'GitHub authorization cancelled or failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [addToast, fetchStatus]);

  const startGitHubOAuth = async (mode: 'oauth' | 'install') => {
    setErrorMsg('');
    const popup = window.open(
      'about:blank',
      'codepilot_github_oauth',
      'width=620,height=740,menubar=no,toolbar=no,status=no'
    );
    try {
      const res = await fetch(`/api/github/auth-url?mode=${mode}`, { headers: authHeaders });
      const data = await res.json();
      if (!res.ok || !data.url) {
        popup?.close();
        if (data.code === 'GITHUB_APP_NOT_CONFIGURED') {
          setShowPatBox(true);
        }
        setErrorMsg(data.error || 'Could not start GitHub OAuth flow.');
        return;
      }
      if (popup) {
        popup.location.href = data.url;
      } else {
        setErrorMsg('Popup was blocked by the browser. Allow popups for CodePilot AI to sign in with GitHub.');
      }
    } catch (err) {
      popup?.close();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach GitHub auth endpoint.');
    }
  };

  const handleSavePat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patInput.trim()) return;
    setErrorMsg('');
    setSavingPat(true);
    try {
      const res = await fetch('/api/github/connect-pat', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ token: patInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Token validation failed.');
        return;
      }
      setPatInput('');
      setShowPatBox(false);
      addToast({
        title: `Connected @${data.connection.githubLogin}`,
        description: 'Token encrypted server-side with AES-256-GCM.',
        variant: 'success',
      });
      await fetchStatus();
    } finally {
      setSavingPat(false);
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg('');
    await fetch('/api/github/disconnect', { method: 'POST', headers: authHeaders });
    setSelectedRemote(null);
    setTreeEntries([]);
    setRemoteRepos([]);
    addToast({
      title: 'GitHub Disconnected',
      description: 'Encrypted GitHub credentials have been purged from server storage.',
      variant: 'info',
    });
    await fetchStatus();
  };

  const inspectRemoteRepo = async (repo: RemoteRepo, branchOverride?: string) => {
    setSelectedRemote(repo);
    setCodeResults([]);
    setCodeQuery('');
    const branchToLoad = branchOverride || repo.defaultBranch || 'main';
    setSelectedBranch(branchToLoad);
    setTreeLoading(true);
    try {
      const [brRes, treeRes] = await Promise.all([
        fetch(
          `/api/github/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/branches`,
          { headers: authHeaders }
        ),
        fetch(
          `/api/github/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/tree?branch=${encodeURIComponent(branchToLoad)}`,
          { headers: authHeaders }
        ),
      ]);
      if (brRes.ok) {
        const bData = await brRes.json();
        setBranches(bData.branches || []);
      }
      if (treeRes.ok) {
        const tData = await treeRes.json();
        setTreeEntries(tData.entries || []);
      }
    } finally {
      setTreeLoading(false);
    }
  };

  const handleCodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRemote || !codeQuery.trim()) return;
    const res = await fetch(
      `/api/github/repos/${encodeURIComponent(selectedRemote.owner)}/${encodeURIComponent(selectedRemote.name)}/search?q=${encodeURIComponent(codeQuery.trim())}&branch=${encodeURIComponent(selectedBranch)}`,
      { headers: authHeaders }
    );
    if (res.ok) {
      const data = await res.json();
      setCodeResults(data.results || []);
    }
  };

  const handleConnectRemoteToStudio = async () => {
    if (!selectedRemote) return;
    setConnectingRepo(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/github/repos/connect', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          owner: selectedRemote.owner,
          repo: selectedRemote.name,
          branch: selectedBranch || selectedRemote.defaultBranch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not connect repository.');
        return;
      }
      await refreshWorkspace();
      if (data.repo) {
        setActiveRepo(data.repo);
      }
      addToast({
        title: `Synced ${selectedRemote.fullName}@${selectedBranch}`,
        description: 'Files loaded on demand via GitHub API (no local full clone).',
        variant: 'success',
      });
      navigate('/refactoring-studio');
    } finally {
      setConnectingRepo(false);
    }
  };

  const handleManualImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoInput.trim()) {
      setErrorMsg('Enter a GitHub repository URL or owner/repo slug.');
      return;
    }
    setErrorMsg('');
    setManualImporting(true);
    try {
      const res = await fetch('/api/repos/github', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          repoInput: repoInput.trim(),
          branch: manualBranch.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to import GitHub repository.');
        return;
      }
      await refreshWorkspace();
      if (data.repo) setActiveRepo(data.repo);
      addToast({
        title: `Connected ${data.repo.fullName}`,
        description: `Indexed ${data.repo.filesCount} files.`,
        variant: 'success',
      });
      navigate('/refactoring-studio');
    } finally {
      setManualImporting(false);
    }
  };

  const filteredRemoteRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return remoteRepos;
    return remoteRepos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.language.toLowerCase().includes(q)
    );
  }, [remoteRepos, repoSearch]);

  if (statusLoading) {
    return <GlobalLoader variant="section" message="Checking GitHub App integration status..." />;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/repositories" className="hover:text-primary">
              Repositories
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">GitHub App Integration</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            GitHub App &amp; Live Repository Workspace
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Authorize once via GitHub App OAuth, browse branches &amp; trees on demand without full cloning, and push reviewed changes via working branches and Pull Requests.
          </p>
        </div>

        <Link
          to="/repositories/upload"
          className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-secondary/60"
        >
          Switch to ZIP Upload
        </Link>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
          <Icon name="error" className="text-[17px] shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Connection Status Card */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                ghStatus?.connected
                  ? 'bg-tertiary/15 text-tertiary border border-tertiary/40'
                  : 'bg-primary/15 text-primary border border-primary/30'
              }`}
            >
              <Icon name={ghStatus?.connected ? 'verified_user' : 'hub'} className="text-[22px]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-geist text-base font-semibold text-on-surface">
                  {ghStatus?.connected
                    ? `Connected as @${ghStatus.connection?.githubLogin}`
                    : 'Connect Your GitHub Account'}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded font-mono-code text-[10px] font-semibold uppercase ${
                    ghStatus?.connected
                      ? 'bg-tertiary/15 text-tertiary'
                      : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {ghStatus?.connected
                    ? ghStatus.connection?.tokenType === 'oauth'
                      ? 'GitHub App OAuth'
                      : ghStatus.connection?.tokenType === 'installation'
                      ? 'GitHub App Installation'
                      : 'Encrypted Token'
                    : 'Not Connected'}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {ghStatus?.connected
                  ? 'Tokens are AES-256-GCM encrypted on the server and never exposed to client JavaScript.'
                  : ghStatus?.revokedReason ||
                    'Authorize via GitHub App OAuth or connect an encrypted Personal Access Token for private & organizational repositories.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!ghStatus?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => startGitHubOAuth('oauth')}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:opacity-95"
                >
                  <Icon name="hub" className="text-[16px]" />
                  <span>Connect GitHub App</span>
                </button>
                {ghStatus?.appConfig.appSlug && (
                  <button
                    type="button"
                    onClick={() => startGitHubOAuth('install')}
                    className="px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface"
                  >
                    Install App on Repos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPatBox((v) => !v)}
                  className="px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface"
                >
                  {showPatBox ? 'Hide Token Input' : 'Use Personal Access Token'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void loadGitHubRepos()}
                  disabled={reposLoading}
                  className="px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface flex items-center gap-1.5"
                >
                  <Icon name="refresh" className="text-[15px]" />
                  <span>Refresh Repos</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="px-3.5 py-2 rounded-xl bg-error/15 hover:bg-error/25 border border-error/40 text-xs font-semibold text-error flex items-center gap-1.5"
                >
                  <Icon name="link_off" className="text-[15px]" />
                  <span>Disconnect GitHub</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Callback & Webhook Info when OAuth App not configured */}
        {!ghStatus?.connected && !ghStatus?.appConfig.oauthConfigured && (
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/45 text-[11px] font-mono-code text-on-surface-variant space-y-1">
            <div className="font-semibold text-on-surface">
              GitHub App Server Configuration (Settings &gt; Secrets):
            </div>
            <div>Callback URL: {ghStatus?.appConfig.callbackUrl}</div>
            <div>Webhook URL: {ghStatus?.appConfig.webhookUrl}</div>
            <div className="text-[10px]">
              Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET (and optional GITHUB_APP_SLUG, GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET) — or connect a fine-grained PAT right away below.
            </div>
          </div>
        )}

        {showPatBox && !ghStatus?.connected && (
          <form
            onSubmit={handleSavePat}
            className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 flex flex-col sm:flex-row items-end gap-3"
          >
            <div className="flex-1 w-full">
              <AnimatedInput
                label="Fine-Grained GitHub Token (stored encrypted server-side)"
                type="password"
                value={patInput}
                onChange={(e) => setPatInput(e.target.value)}
                placeholder="ghp_... or github_pat_..."
                required
                className="font-mono-code"
              />
            </div>
            <button
              type="submit"
              disabled={savingPat}
              className="px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold whitespace-nowrap disabled:opacity-60"
            >
              {savingPat ? <GlobalLoader variant="inline" message="Verifying..." /> : 'Verify & Connect'}
            </button>
          </form>
        )}
      </section>

      {/* Connected GitHub Repositories Browser */}
      {ghStatus?.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Repo List */}
          <section className="lg:col-span-5 p-5 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-geist text-sm font-semibold text-on-surface">
                Accessible Repositories ({filteredRemoteRepos.length})
              </h3>
              {reposLoading && <GlobalLoader variant="inline" message="Loading..." />}
            </div>

            <AnimatedInput
              compact
              type="text"
              value={repoSearch}
              onChange={(e) => setRepoSearch(e.target.value)}
              placeholder="Search repositories by name or language..."
              leftIcon={<Icon name="search" className="text-[16px]" />}
            />

            <div className="space-y-2 max-h-[500px] overflow-y-auto codepilot-scrollbar pr-1">
              {filteredRemoteRepos.map((repo) => {
                const active = selectedRemote?.id === repo.id;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => void inspectRemoteRepo(repo)}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-primary/10 border-primary'
                        : 'bg-surface-container-low border-outline-variant/40 hover:border-primary/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-code text-xs font-semibold text-on-surface truncate">
                        {repo.fullName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-code bg-surface-container-high text-on-surface-variant shrink-0">
                        {repo.private ? 'Private' : 'Public'}
                      </span>
                    </div>
                    {repo.description && (
                      <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">{repo.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-[10px] font-mono-code text-on-surface-variant">
                      <span className="text-primary font-semibold">{repo.language}</span>
                      <span>Branch: {repo.defaultBranch}</span>
                      <span>Updated {new Date(repo.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                );
              })}
              {!reposLoading && filteredRemoteRepos.length === 0 && (
                <div className="p-6 text-center text-xs text-on-surface-variant">
                  No accessible repositories matched your filter.
                </div>
              )}
            </div>
          </section>

          {/* Branch & Tree Inspector */}
          <section className="lg:col-span-7 p-5 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-4">
            {!selectedRemote ? (
              <div className="py-16 text-center space-y-2 text-xs text-on-surface-variant">
                <Icon name="folder_open" className="text-[32px] text-primary mx-auto" />
                <div className="font-geist text-base font-semibold text-on-surface">
                  Select a repository on the left
                </div>
                <p>Inspect branches, folders, code search, and open directly into Refactoring Studio without cloning.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/35">
                  <div>
                    <div className="font-mono-code text-sm font-semibold text-on-surface">
                      {selectedRemote.fullName}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                      {selectedRemote.description || 'Live GitHub tree & branch view'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleConnectRemoteToStudio}
                    disabled={connectingRepo}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60"
                  >
                    {connectingRepo ? (
                      <GlobalLoader variant="inline" message="Syncing Workspace..." />
                    ) : (
                      <>
                        <Icon name="auto_fix_high" className="text-[16px]" />
                        <span>Open in Code Studio</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block font-mono-code text-[11px] font-medium text-on-surface-variant mb-1">
                      Branch Selector
                    </label>
                    <AnimatedSelect
                      compact
                      value={selectedBranch}
                      onChange={(e) => void inspectRemoteRepo(selectedRemote, e.target.value)}
                    >
                      {(branches.length > 0
                        ? branches
                        : [{ name: selectedRemote.defaultBranch, protected: false }]
                      ).map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name} {b.protected ? '(protected)' : ''}
                        </option>
                      ))}
                    </AnimatedSelect>
                  </div>

                  <form onSubmit={handleCodeSearch} className="flex gap-2">
                    <div className="flex-1">
                      <AnimatedInput
                        compact
                        type="text"
                        value={codeQuery}
                        onChange={(e) => setCodeQuery(e.target.value)}
                        placeholder="Search file/code inside repo..."
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 h-9 rounded-lg bg-surface-container-low border border-outline-variant/60 text-xs font-semibold text-on-surface"
                    >
                      Search
                    </button>
                  </form>
                </div>

                {codeResults.length > 0 && (
                  <div className="p-3 rounded-xl bg-primary/5 border border-primary/25 space-y-1.5">
                    <div className="text-[11px] font-mono-code font-semibold text-primary">
                      Search Matches ({codeResults.length})
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1 font-mono-code text-xs">
                      {codeResults.map((r) => (
                        <div key={r.path} className="truncate text-on-surface">
                          {r.path}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {treeLoading ? (
                  <GlobalLoader variant="section" minHeight="220px" message="Loading branch file tree..." />
                ) : (
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 max-h-[340px] overflow-y-auto codepilot-scrollbar font-mono-code text-xs space-y-1">
                    {treeEntries.slice(0, 120).map((entry) => (
                      <div
                        key={entry.path}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-surface-container text-on-surface"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            name={entry.type === 'tree' ? 'folder_open' : 'code'}
                            className={`text-[15px] ${entry.type === 'tree' ? 'text-secondary' : 'text-primary'}`}
                          />
                          <span className="truncate">{entry.path}</span>
                        </div>
                        {entry.size !== undefined && (
                          <span className="text-[10px] text-on-surface-variant shrink-0">
                            {(entry.size / 1024).toFixed(1)} KB
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Quick Public Repo Import (fallback / one-click open-source import) */}
      <form
        onSubmit={handleManualImport}
        className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Quick Import Any Public Repository (owner/repo)
            </h2>
            <p className="text-xs text-on-surface-variant">
              Fetch source files on demand from any public GitHub URL without configuring OAuth.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="md:col-span-2">
            <AnimatedInput
              label="GitHub Repository URL or owner/repo"
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="e.g. pallets/flask or https://github.com/colinhacks/zod"
              required
              className="font-mono-code"
            />
          </div>

          <AnimatedInput
            label="Branch (optional)"
            type="text"
            value={manualBranch}
            onChange={(e) => setManualBranch(e.target.value)}
            placeholder="Auto-detect default"
            className="font-mono-code"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {POPULAR_SAMPLES.map((sample) => (
              <button
                key={sample.slug}
                type="button"
                onClick={() => {
                  setRepoInput(sample.slug);
                  setManualBranch(sample.branch);
                }}
                className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-[11px] font-mono-code text-primary"
              >
                {sample.slug}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={manualImporting}
            className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/60 text-xs font-semibold text-on-surface flex items-center gap-2 disabled:opacity-60"
          >
            {manualImporting ? (
              <GlobalLoader variant="inline" message="Fetching & Parsing AST..." />
            ) : (
              <>
                <Icon name="download" className="text-[16px]" />
                <span>Import Public Repo</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
