import React, { useEffect, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { ThemePreference, useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { auth, saveFirebasePreferences } from '../lib/firebase';

export function SettingsPage() {
  const { preference, setThemePreference } = useTheme();
  const { addToast } = useToast();
  const { user, token, updateProfile, firebaseStatus } = useAuth();

  const [fullName, setFullName] = useState(user?.name || '');
  const [role, setRole] = useState(user?.role || '');
  const [email, setEmail] = useState(user?.email || '');
  const [stackTags, setStackTags] = useState<string[]>(user?.stackTags || ['TypeScript', 'Python']);
  const [newTag, setNewTag] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.name);
      setRole(user.role);
      setEmail(user.email);
      setStackTags(user.stackTags || []);
    }
  }, [user]);

  const [keymap, setKeymap] = useState<'vim' | 'vscode' | 'emacs'>('vscode');
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('split');
  const [consensusPct, setConsensusPct] = useState<number>(92);
  const [z3Timeout, setZ3Timeout] = useState<number>(4500);

  const [notifications, setNotifications] = useState({
    cveAlerts: true,
    prSynthesized: true,
    weeklyDigest: true,
    swarmFailure: true,
  });

  const [sessions] = useState([
    { id: 'sess-1', device: `Browser Session · ${user?.organization || 'workspace'} enclave`, current: true, lastSeen: 'Active now' },
  ]);

  useEffect(() => {
    if (!token) return;
    fetch('/api/auth/preferences', {
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const p = data?.preferences;
        if (!p) return;
        if (p.keymap) setKeymap(p.keymap);
        if (p.diffMode) setDiffMode(p.diffMode);
        if (typeof p.consensusPct === 'number') setConsensusPct(p.consensusPct);
        if (typeof p.z3Timeout === 'number') setZ3Timeout(p.z3Timeout);
        if (p.notifications) setNotifications(p.notifications);
      })
      .catch(() => {});
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const profileOk = await updateProfile({ name: fullName, role, stackTags });
      const prefRes = await fetch('/api/auth/preferences', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          keymap,
          diffMode,
          consensusPct,
          z3Timeout,
          notifications,
        }),
      });

      if (auth.currentUser) {
        try {
          await saveFirebasePreferences(auth.currentUser.uid, {
            keymap,
            diffMode,
            consensusPct,
            z3Timeout,
            theme: preference,
          });
        } catch {
          // Non-fatal if Firestore sync is unavailable
        }
      }

      if (profileOk && prefRes.ok) {
        addToast({
          title: 'Workspace & Profile Settings Saved',
          description: 'Profile and preferences synchronized cleanly.',
          variant: 'success',
        });
      } else {
        addToast({
          title: 'Could not persist profile updates',
          description: 'Check your connection or ensure name is at least 2 characters.',
          variant: 'error',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Settings Scope Sub-Nav */}
      <aside className="lg:col-span-3 lg:sticky lg:top-20 p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-1.5 text-xs">
        <div className="px-2 pb-1.5 font-mono-code text-[10px] font-bold uppercase text-on-surface-variant">
          Settings Scope
        </div>
        {[
          { href: '#profile', label: 'Profile & Tech Stack', icon: 'person' },
          { href: '#appearance', label: 'Appearance & Theme', icon: 'palette' },
          { href: '#preferences', label: 'Developer Preferences', icon: 'tune' },
          { href: '#notifications', label: 'Notification Matrix', icon: 'notifications' },
          { href: '#sessions', label: 'Sessions & Firebase Status', icon: 'security' },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
          >
            <Icon name={item.icon} className="text-[17px] text-primary" />
            <span className="font-medium">{item.label}</span>
          </a>
        ))}
      </aside>

      {/* Main Settings Form Sections */}
      <form onSubmit={handleSave} className="lg:col-span-9 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
              Account Settings &amp; Developer Profile
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Configure your dual-theme studio workspace, analysis thresholds, and active session security.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm self-start sm:self-auto disabled:opacity-60 inline-flex items-center gap-2"
          >
            {saving ? <GlobalLoader variant="inline" message="Saving..." /> : 'Save Preferences'}
          </button>
        </div>

        {/* Section 1: Profile */}
        <section
          id="profile"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4"
        >
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Developer Profile &amp; Stack
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <AnimatedInput
              compact
              label="Full Name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <AnimatedInput
              compact
              label="Engineering Title"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
            <div className="md:col-span-2">
              <AnimatedInput
                compact
                label="Enterprise Work Email"
                type="email"
                value={email}
                readOnly
                helperText="Managed by your authenticated sign-in identity."
                className="font-mono-code"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-mono-code text-[11px] text-on-surface-variant">
              Primary AST Stack Tags
            </div>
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
                <div className="w-32">
                  <AnimatedInput
                    compact
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Add stack..."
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
                  className="h-8 px-2.5 rounded-lg bg-surface-container text-xs font-semibold"
                >
                  + Add
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Appearance & Theme */}
        <section
          id="appearance"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4"
        >
          <div>
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Appearance &amp; Dual Global Theme
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Switch live between Dark Precision and Light Studio across all CodePilot surfaces.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'dark', label: 'Dark Precision', desc: 'Midnight Navy & Electric Purple', icon: 'dark_mode' },
                { id: 'light', label: 'Light Studio', desc: 'Crisp White & Royal Purple', icon: 'light_mode' },
                { id: 'system', label: 'System Auto', desc: 'Follows OS color scheme', icon: 'contrast' },
              ] as { id: ThemePreference; label: string; desc: string; icon: string }[]
            ).map((opt) => {
              const active = preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemePreference(opt.id)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-primary bg-primary/15 ring-2 ring-primary/25'
                      : 'border-outline-variant/45 bg-surface-container-low hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon name={opt.icon} className="text-[20px] text-primary" />
                    {active && <Icon name="check_circle" className="text-[18px] text-tertiary" />}
                  </div>
                  <div className="font-geist text-sm font-semibold text-on-surface mt-2.5">
                    {opt.label}
                  </div>
                  <div className="text-xs text-on-surface-variant mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 3: Developer Preferences */}
        <section
          id="preferences"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4"
        >
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Developer &amp; Swarm Preferences
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-mono-code text-[11px] text-on-surface-variant mb-1.5">
                Editor Keymap
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['vscode', 'vim', 'emacs'] as const).map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setKeymap(km)}
                    className={`py-2 rounded-lg border font-mono-code uppercase ${
                      keymap === km
                        ? 'border-primary bg-primary/15 text-primary font-semibold'
                        : 'border-outline-variant/40 bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    {km}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-mono-code text-[11px] text-on-surface-variant mb-1.5">
                Default Diff Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['split', 'unified'] as const).map((dm) => (
                  <button
                    key={dm}
                    type="button"
                    onClick={() => setDiffMode(dm)}
                    className={`py-2 rounded-lg border font-mono-code capitalize ${
                      diffMode === dm
                        ? 'border-primary bg-primary/15 text-primary font-semibold'
                        : 'border-outline-variant/40 bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    {dm} Diff
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between font-mono-code text-[11px] mb-1.5">
                <span className="text-on-surface-variant">Byzantine Consensus Quorum</span>
                <span className="font-semibold text-primary">{consensusPct}%</span>
              </div>
              <input
                type="range"
                min={75}
                max={100}
                value={consensusPct}
                onChange={(e) => setConsensusPct(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>

            <AnimatedInput
              compact
              label="Z3 Solver Timeout (ms)"
              type="number"
              min={500}
              max={60000}
              value={z3Timeout}
              onChange={(e) => setZ3Timeout(Number(e.target.value))}
              className="font-mono-code"
            />
          </div>
        </section>

        {/* Section 4: Notification Matrix */}
        <section
          id="notifications"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-3"
        >
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Notification Matrix
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              { key: 'cveAlerts', label: 'Critical CWE / CVE Real-Time Alerts' },
              { key: 'prSynthesized', label: 'Autonomous PR Synthesized & Verified' },
              { key: 'weeklyDigest', label: 'Weekly ISO-5055 Quality Digest' },
              { key: 'swarmFailure', label: 'Z3 Proof Timeout or Swarm Failure' },
            ].map((item) => {
              const k = item.key as keyof typeof notifications;
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low border border-outline-variant/35 cursor-pointer"
                >
                  <span className="text-on-surface">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={notifications[k]}
                    onChange={() =>
                      setNotifications((prev) => ({ ...prev, [k]: !prev[k] }))
                    }
                    className="accent-primary"
                  />
                </label>
              );
            })}
          </div>
        </section>

        {/* Section 5: Active Sessions & Firebase Status */}
        <section
          id="sessions"
          className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-3"
        >
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Active Session &amp; Firebase Provisioning Status
          </h2>
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs flex items-start gap-2.5">
            <Icon
              name={firebaseStatus.configured ? 'cloud_done' : 'info'}
              className={`text-[18px] shrink-0 mt-0.5 ${firebaseStatus.configured ? 'text-tertiary' : 'text-warning'}`}
            />
            <div>
              <div className="font-semibold text-on-surface">
                {firebaseStatus.configured ? 'Firebase Auth & Firestore Active' : 'Firebase Not Yet Provisioned'}
              </div>
              <p className="text-on-surface-variant mt-0.5">{firebaseStatus.message}</p>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/35 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-on-surface">{s.device}</div>
                  <div className="font-mono-code text-[11px] text-on-surface-variant mt-0.5">
                    {s.lastSeen} {s.current ? '· Current Authenticated Session' : ''}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-tertiary/15 text-tertiary font-mono-code text-[10px] font-semibold">
                  Active
                </span>
              </div>
            ))}
          </div>
        </section>
      </form>
    </div>
  );
}
