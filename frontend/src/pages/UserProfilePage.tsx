import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { apiUrl } from '../lib/apiClient';

export function UserProfilePage() {
  const navigate = useNavigate();
  const { user, token, updateProfile, databaseStatus, storageStatus } = useAuth();
  const { repos } = useWorkspace();
  const { addToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [role, setRole] = useState(user?.role || '');
  const [organization, setOrganization] = useState(user?.organizationName || user?.organization || '');
  const [stackTags, setStackTags] = useState<string[]>(user?.stackTags || []);
  const [newTag, setNewTag] = useState('');
  const [saving, setSaving] = useState(false);
  const [runCount, setRunCount] = useState<number>(0);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setRole(user.role);
      setOrganization(user.organizationName || user.organization);
      setStackTags(user.stackTags || []);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetch(apiUrl('/api/runs'), {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : { runs: [] }))
      .then((d) => setRunCount((d.runs || []).length))
      .catch(() => {});
  }, [user, token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      addToast({ title: 'Name must be at least 2 characters', variant: 'error' });
      return;
    }
    setSaving(true);
    const ok = await updateProfile({ name, role, organization, stackTags });
    setSaving(false);
    if (ok) {
      addToast({
        title: 'Developer Profile Updated',
        description: 'Changes saved to Neon PostgreSQL.',
        variant: 'success',
      });
    } else {
      addToast({ title: 'Unable to update profile', variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-code text-on-surface-variant mb-1">
            Authenticated Developer Identity
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Developer Profile
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Manage your engineering identity, organization workspace, and active AST technology stack.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="px-4 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50 self-start sm:self-auto"
        >
          Workspace Settings →
        </button>
      </div>

      {/* Identity Hero Card */}
      <section className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary text-on-primary flex items-center justify-center font-geist text-2xl font-bold shadow-md shrink-0">
            {user?.avatarInitials || 'CP'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-geist text-xl font-semibold text-on-surface">{user?.name}</h2>
              <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[11px] font-bold uppercase">
                {user?.systemRole || 'DEVELOPER'}
              </span>
              <span className="px-2 py-0.5 rounded bg-tertiary/15 text-tertiary font-mono-code text-[11px] font-bold uppercase">
                {user?.plan || 'Pro'}
              </span>
            </div>
            <div className="text-xs font-mono-code text-on-surface-variant mt-0.5">
              {user?.email} · {user?.role}
            </div>
            <div className="text-xs font-mono-code text-secondary mt-1">
              org/{user?.organization} · Auth: Better Auth (Neon PostgreSQL)
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 font-mono-code text-center">
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/35">
            <div className="text-[10px] text-on-surface-variant">REPOS</div>
            <div className="text-lg font-bold text-on-surface mt-0.5">{repos.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/35">
            <div className="text-[10px] text-on-surface-variant">RUNS</div>
            <div className="text-lg font-bold text-secondary mt-0.5">{runCount}</div>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/35">
            <div className="text-[10px] text-on-surface-variant">AST NODES</div>
            <div className="text-lg font-bold text-tertiary mt-0.5">
              {repos.reduce((acc, r) => acc + r.astNodes, 0).toLocaleString()}
            </div>
          </div>
        </div>
      </section>

      {/* Neon + Object Storage Status Card */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex items-start gap-3">
          <Icon
            name={databaseStatus.connected ? 'cloud_done' : 'warning'}
            className={`text-[20px] shrink-0 mt-0.5 ${databaseStatus.connected ? 'text-tertiary' : 'text-warning'}`}
          />
          <div>
            <div className="font-semibold text-on-surface">Neon PostgreSQL &amp; Row-Level Security</div>
            <p className="text-on-surface-variant mt-0.5">{databaseStatus.message}</p>
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex items-start gap-3">
          <Icon
            name={storageStatus.permanentStorageConfigured ? 'cloud_upload' : 'storage'}
            className={`text-[20px] shrink-0 mt-0.5 ${storageStatus.permanentStorageConfigured ? 'text-tertiary' : 'text-warning'}`}
          />
          <div>
            <div className="font-semibold text-on-surface">Repository Object Storage</div>
            <p className="text-on-surface-variant mt-0.5">{storageStatus.message}</p>
          </div>
        </div>
      </section>

      {/* Edit Form */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-5"
      >
        <h3 className="font-geist text-base font-semibold text-on-surface">
          Edit Profile &amp; Preferred Stack
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <AnimatedInput
            compact
            label="Full Name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <AnimatedInput
            compact
            label="Engineering Title"
            type="text"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
          <AnimatedInput
            compact
            label="Organization Workspace"
            type="text"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            className="font-mono-code"
          />
        </div>

        <div className="space-y-2">
          <div className="font-mono-code text-[11px] text-on-surface-variant">AST Stack Tags</div>
          <div className="flex flex-wrap items-center gap-2">
            {stackTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary font-mono-code text-xs font-semibold"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setStackTags((prev) => prev.filter((t) => t !== tag))}
                  className="hover:text-error"
                >
                  ×
                </button>
              </span>
            ))}
            <div className="inline-flex items-center gap-1.5">
              <div className="w-36">
                <AnimatedInput
                  compact
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="Add language..."
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (newTag.trim()) {
                    setStackTags((prev) => [...prev, newTag.trim()]);
                    setNewTag('');
                  }
                }}
                className="h-8 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
              >
                + Add
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 inline-flex items-center gap-2"
          >
            {saving ? <GlobalLoader variant="inline" message="Saving..." /> : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
