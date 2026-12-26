import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Code2,
  Copy,
  KeyRound,
  Loader2,
  Play,
  Plus,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import {
  CARD_FONTS,
  CARD_THEME_LIST,
  type CardAspectRatio,
  type CardFontId,
  type CardMode,
  type CardTextAlign,
  type CardThemeId,
} from '../types/card';
import { formatCreditAmount } from '../types/credits';

interface DeveloperApiKey {
  id: string;
  label: string;
  prefix: string;
  teamId: string | null;
  allowedDomains: string[];
  status: 'active' | 'revoked';
  renderCount: number;
  cacheHitCount: number;
  creditsSpent: number;
  createdAtMs: number;
  lastUsedAtMs: number | null;
  revokedAtMs: number | null;
}

interface DeveloperTeamOption {
  id: string;
  name: string;
}

interface DevelopersApiConfig {
  enabled: boolean;
  costPerRender: number;
  rateLimitHourly: number;
  rateLimitDaily: number;
}

interface DevelopersPageProps {
  serverToken: string | null;
  isSignedIn: boolean;
  isPaidPlan: boolean;
  onNavigateSignIn: () => void;
  onNavigatePricing: () => void;
}

type SnippetLang = 'curl' | 'js' | 'node';

export const DevelopersPage: React.FC<DevelopersPageProps> = ({
  serverToken,
  isSignedIn,
  isPaidPlan,
  onNavigateSignIn,
  onNavigatePricing,
}) => {
  const [keys, setKeys] = useState<DeveloperApiKey[]>([]);
  const [teams, setTeams] = useState<DeveloperTeamOption[]>([]);
  const [balance, setBalance] = useState<number>(0);
  const [apiConfig, setApiConfig] = useState<DevelopersApiConfig>({
    enabled: true,
    costPerRender: 0.25,
    rateLimitHourly: 120,
    rateLimitDaily: 1000,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create key modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDomains, setNewDomains] = useState('');
  const [newTeamId, setNewTeamId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Revoke confirmation
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Live Tester state
  const [headline, setHeadline] = useState('ChangelogHunt Soft Launch 🚀');
  const [quote, setQuote] = useState(
    'Whose changelog are we missing? Ship your product updates where builders actually look.'
  );
  const [author, setAuthor] = useState('Rinas');
  const [theme, setTheme] = useState<CardThemeId>('midnight-dark');
  const [font, setFont] = useState<CardFontId>('sans');
  const [aspectRatio, setAspectRatio] = useState<CardAspectRatio>('1:1');
  const [mode, setMode] = useState<CardMode>('announcement');
  const [badge, setBadge] = useState('LAUNCH');
  const [headlineAlign, setHeadlineAlign] = useState<CardTextAlign>('left');
  const [bodyAlign, setBodyAlign] = useState<CardTextAlign>('left');
  const [format, setFormat] = useState<'png' | 'svg' | 'url'>('png');
  const [scale, setScale] = useState<1 | 2>(1);
  const [watermark, setWatermark] = useState(true);

  const [rightTab, setRightTab] = useState<'preview' | 'code'>('preview');
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{
    width?: string | null;
    height?: string | null;
    ms?: string | null;
  } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    if (!serverToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/developers/keys', {
        headers: { Authorization: `Bearer ${serverToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not load API keys.');
      setKeys(Array.isArray(json.keys) ? json.keys : []);
      setTeams(Array.isArray(json.teams) ? json.teams : []);
      setBalance(typeof json.balance === 'number' ? json.balance : 0);
      if (json.apiConfig) setApiConfig(json.apiConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load API keys.');
    } finally {
      setLoading(false);
    }
  }, [serverToken]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const requestPayload = useMemo(
    () => ({
      ...(headline.trim() ? { headline: headline.trim() } : {}),
      quote: quote.trim() || 'Turn every note into a frame worth sharing.',
      ...(author.trim() ? { author: author.trim() } : {}),
      theme,
      font,
      aspectRatio,
      mode,
      ...(mode === 'announcement' && badge.trim()
        ? { modeMeta: { badge: badge.trim() } }
        : {}),
      layout: {
        headlineAlign,
        bodyAlign,
        textAlign: headlineAlign,
      },
      scale,
      watermark,
      format,
    }),
    [headline, quote, author, theme, font, aspectRatio, mode, badge, headlineAlign, bodyAlign, scale, watermark, format]
  );

  const apiBaseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://logtocard.app';

  const snippet = useMemo(() => {
    const bodyJson = JSON.stringify(requestPayload, null, 2);
    if (snippetLang === 'curl') {
      const outFlag = format === 'svg' ? ' -o card.svg' : format === 'png' ? ' -o card.png' : '';
      return `curl -X POST "${apiBaseUrl}/api/v1/render" \\
  -H "Authorization: Bearer ltc_live_YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${bodyJson}'${outFlag}`;
    }
    if (snippetLang === 'js') {
      return `const response = await fetch("${apiBaseUrl}/api/v1/render", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ltc_live_YOUR_API_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${bodyJson}),
});

${
  format === 'url'
    ? 'const { url, width, height, cacheHit } = await response.json();\nconsole.log(url, width, height, cacheHit);'
    : 'const blob = await response.blob();\n// Use blob in <img>, upload, or download'
}`;
    }
    return `import fs from "node:fs/promises";

const res = await fetch("${apiBaseUrl}/api/v1/render", {
  method: "POST",
  headers: {
    "Authorization": \`Bearer \${process.env.LOGTOCARD_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${bodyJson}),
});

if (!res.ok) throw new Error(await res.text());
${
  format === 'url'
    ? 'const data = await res.json();\nconsole.log("Hosted card URL:", data.url);'
    : `const buf = Buffer.from(await res.arrayBuffer());\nawait fs.writeFile("card.${format === 'svg' ? 'svg' : 'png'}", buf);`
}`;
  }, [apiBaseUrl, requestPayload, snippetLang, format]);

  const handleRunPreview = async () => {
    if (!serverToken) return;
    setRendering(true);
    setRenderError(null);
    setRightTab('preview');
    try {
      const res = await fetch('/api/developers/preview-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serverToken}`,
        },
        body: JSON.stringify({
          ...requestPayload,
          format: format === 'svg' ? 'svg' : 'png',
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || `Preview failed (${res.status}).`);
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPreviewMeta({
        width: res.headers.get('X-LogToCard-Width'),
        height: res.headers.get('X-LogToCard-Height'),
        ms: res.headers.get('X-LogToCard-Render-Ms'),
      });
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Preview render failed.');
    } finally {
      setRendering(false);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverToken) return;
    setCreating(true);
    setError(null);
    try {
      const allowedDomains = newDomains
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/developers/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serverToken}`,
        },
        body: JSON.stringify({
          label: newLabel.trim(),
          allowedDomains,
          teamId: newTeamId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not create API key.');
      setCreatedSecret(json.secret || null);
      setCopiedSecret(false);
      setNewLabel('');
      setNewDomains('');
      setNewTeamId('');
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    if (!serverToken) return;
    setRevokingId(keyId);
    setError(null);
    try {
      const res = await fetch(`/api/developers/keys/${encodeURIComponent(keyId)}/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${serverToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not revoke API key.');
      setConfirmRevokeId(null);
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke API key.');
    } finally {
      setRevokingId(null);
    }
  };

  const closeCreateModal = () => {
    setCreateOpen(false);
    setCreatedSecret(null);
    setCopiedSecret(false);
  };

  if (!isSignedIn) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-3xl border liquid-glass p-8 text-center">
          <Terminal className="mx-auto h-6 w-6 text-zinc-500" />
          <h1 className="mt-4 font-display text-2xl font-bold text-zinc-950 dark:text-white">
            Headless Render API
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
            Turn any blog post, changelog, or update into a branded PNG, SVG, or hosted URL with one HTTP request. Sign in to create API keys and test live renders.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-6 min-h-10 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
          >
            Sign in to get started
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-6xl px-4 py-7 sm:px-6 sm:py-10 space-y-6">
      <header className="flex flex-col gap-4 rounded-3xl border liquid-glass p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
        <div className="min-w-0 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
            <Code2 className="h-4 w-4 shrink-0" />
            Developers · Render API v1
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
            Headless Render API
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            Create API keys to export posts as PNG, SVG, or hosted URLs from any app, blog, or changelog. Cached repeat requests are free.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-xl border border-zinc-200/80 liquid-glass-bar px-3.5 py-2 text-xs dark:border-white/10">
            <div className="text-[10px] uppercase tracking-wide text-zinc-500">Metering</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">
              {formatCreditAmount(apiConfig.costPerRender)} cr / new render
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200/80 liquid-glass-bar px-3.5 py-2 text-xs dark:border-white/10">
            <div className="text-[10px] uppercase tracking-wide text-zinc-500">Balance</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">
              {formatCreditAmount(balance)} credits
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedSecret(null);
              setCreateOpen(true);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Create API Key
          </button>
        </div>
      </header>

      {!apiConfig.enabled && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          The Headless Render API is currently paused by the platform administrator.
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </p>
      )}

      {/* API Keys */}
      <section className="min-w-0 rounded-2xl border liquid-glass p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">API Keys</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Rate limits: {apiConfig.rateLimitHourly}/hr · {apiConfig.rateLimitDaily}/day per key.
            </p>
          </div>
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
            {keys.filter((k) => k.status === 'active').length} active
          </span>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading your API keys…
          </div>
        ) : keys.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center dark:border-[#3F3F46]">
            <KeyRound className="mx-auto h-5 w-5 text-zinc-400" />
            <p className="mt-2.5 text-sm font-medium text-zinc-900 dark:text-white">
              No API keys yet
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              1. Create a key → 2. POST a card payload to <code className="font-mono">/api/v1/render</code> → 3. Get a crisp PNG, SVG, or URL.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]">
            {keys.map((item) => {
              const teamName = item.teamId
                ? teams.find((t) => t.id === item.teamId)?.name || 'Team'
                : null;
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-950 dark:text-white break-words">
                        {item.label}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          item.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      {teamName && (
                        <span className="text-[11px] text-zinc-500">· Brand Kit: {teamName}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                      <span>{item.prefix}</span>
                      <span>{item.renderCount} renders ({item.cacheHitCount} cached)</span>
                      <span>{formatCreditAmount(item.creditsSpent)} cr spent</span>
                      {item.lastUsedAtMs && (
                        <span>Last used {new Date(item.lastUsedAtMs).toLocaleDateString()}</span>
                      )}
                    </div>
                    {item.allowedDomains.length > 0 && (
                      <div className="text-[11px] text-zinc-500 break-words">
                        Domains: {item.allowedDomains.join(', ')}
                      </div>
                    )}
                  </div>

                  {item.status === 'active' && (
                    <div className="flex shrink-0 items-center gap-2">
                      {confirmRevokeId === item.id ? (
                        <>
                          <button
                            type="button"
                            disabled={revokingId === item.id}
                            onClick={() => void handleRevokeKey(item.id)}
                            className="min-h-8 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            {revokingId === item.id ? 'Revoking…' : 'Confirm Revoke'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            className="min-h-8 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(item.id)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#3F3F46] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Revoke
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Interactive Quickstart & Live Tester */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5 rounded-2xl border liquid-glass p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              Live Request Builder
            </h2>
            <span className="font-mono text-[11px] text-zinc-500">POST /api/v1/render</span>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Title / Headline
                </label>
                <div className="inline-flex rounded border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                  {(['left', 'center', 'right'] as const).map((a) => {
                    const Icon = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
                    return (
                      <button
                        key={a}
                        type="button"
                        aria-label={`Headline align ${a}`}
                        onClick={() => setHeadlineAlign(a)}
                        className={`flex h-6 w-6 items-center justify-center rounded cursor-pointer ${
                          headlineAlign === a
                            ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                            : 'text-zinc-500'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="text"
                maxLength={90}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Optional headline"
                className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Quote / Body
                </label>
                <div className="inline-flex rounded border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                  {(['left', 'center', 'right'] as const).map((a) => {
                    const Icon = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
                    return (
                      <button
                        key={a}
                        type="button"
                        aria-label={`Body align ${a}`}
                        onClick={() => setBodyAlign(a)}
                        className={`flex h-6 w-6 items-center justify-center rounded cursor-pointer ${
                          bodyAlign === a
                            ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                            : 'text-zinc-500'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                      </button>
                    );
                  })}
                </div>
              </div>
              <textarea
                rows={3}
                maxLength={260}
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Author
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Badge (Announcement)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Theme
                </label>
                <AppSelect
                  value={theme}
                  menuTitle="Theme"
                  onChange={(e) => setTheme(e.target.value as CardThemeId)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  {CARD_THEME_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}{t.isPro ? ' (Pro)' : ''}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Font
                </label>
                <AppSelect
                  value={font}
                  menuTitle="Font"
                  onChange={(e) => setFont(e.target.value as CardFontId)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  {CARD_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}{f.isPro ? ' (Pro)' : ''}
                    </option>
                  ))}
                </AppSelect>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Ratio
                </label>
                <AppSelect
                  value={aspectRatio}
                  menuTitle="Aspect Ratio"
                  onChange={(e) => setAspectRatio(e.target.value as CardAspectRatio)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  <option value="1:1">1:1</option>
                  <option value="16:9">16:9</option>
                  <option value="4:5">4:5</option>
                  <option value="9:16">9:16</option>
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Mode
                </label>
                <AppSelect
                  value={mode}
                  menuTitle="Mode"
                  onChange={(e) => setMode(e.target.value as CardMode)}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  <option value="announcement">Announcement</option>
                  <option value="quote">Quote</option>
                  <option value="greeting">Greeting</option>
                  <option value="qotd">QOTD</option>
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Format
                </label>
                <AppSelect
                  value={format}
                  menuTitle="Format"
                  onChange={(e) => setFormat(e.target.value as 'png' | 'svg' | 'url')}
                  className="min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  <option value="png">png</option>
                  <option value="svg">svg</option>
                  <option value="url">url</option>
                </AppSelect>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={watermark}
                  disabled={!isPaidPlan}
                  onChange={(e) => setWatermark(e.target.checked)}
                  className="h-4 w-4 accent-zinc-950 dark:accent-white"
                />
                Watermark {!isPaidPlan && <span className="text-[11px] text-zinc-500">(required on Free)</span>}
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={scale === 2}
                  disabled={!isPaidPlan}
                  onChange={(e) => setScale(e.target.checked ? 2 : 1)}
                  className="h-4 w-4 accent-zinc-950 dark:accent-white"
                />
                2× Retina
              </label>
            </div>

            {!isPaidPlan && (
              <button
                type="button"
                onClick={onNavigatePricing}
                className="text-[11px] font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
              >
                Upgrade to Pro or Business to remove watermarks &amp; unlock 2× renders
              </button>
            )}

            <button
              type="button"
              disabled={rendering}
              onClick={() => void handleRunPreview()}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
            >
              {rendering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {rendering ? 'Rendering…' : 'Run Free Test Render'}
            </button>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 rounded-2xl border liquid-glass p-4 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
              <button
                type="button"
                onClick={() => setRightTab('preview')}
                className={`min-h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
                  rightTab === 'preview'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500'
                }`}
              >
                Live Preview
              </button>
              <button
                type="button"
                onClick={() => setRightTab('code')}
                className={`min-h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
                  rightTab === 'code'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500'
                }`}
              >
                Code Snippets
              </button>
            </div>

            {rightTab === 'code' && (
              <div className="flex items-center gap-1.5">
                {(['curl', 'js', 'node'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSnippetLang(lang)}
                    className={`min-h-7 rounded-md px-2.5 font-mono text-[11px] font-medium cursor-pointer ${
                      snippetLang === lang
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                        : 'border border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400'
                    }`}
                  >
                    {lang === 'curl' ? 'cURL' : lang === 'js' ? 'fetch' : 'Node.js'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(snippet);
                    setCopiedSnippet(true);
                    window.setTimeout(() => setCopiedSnippet(false), 1800);
                  }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {copiedSnippet ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedSnippet ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>

          {rightTab === 'preview' ? (
            <div className="flex min-h-[340px] flex-1 flex-col items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
              {renderError && (
                <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                  {renderError}
                </p>
              )}
              {previewUrl ? (
                <>
                  <img
                    src={previewUrl}
                    alt="Rendered API card preview"
                    className="max-h-[420px] w-auto max-w-full rounded-xl shadow-lg"
                  />
                  {previewMeta && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-[11px] text-zinc-500 tabular-nums">
                      <span>{previewMeta.width}×{previewMeta.height}px</span>
                      <span>·</span>
                      <span>{format === 'svg' ? 'SVG' : 'PNG'}</span>
                      {previewMeta.ms && (
                        <>
                          <span>·</span>
                          <span>{previewMeta.ms}ms</span>
                        </>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center space-y-2 max-w-sm">
                  <Terminal className="mx-auto h-6 w-6 text-zinc-400" />
                  <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Click &ldquo;Run Free Test Render&rdquo;
                  </p>
                  <p className="text-xs text-zinc-500">
                    This calls the exact same server-side SVG → PNG engine that powers <code className="font-mono">/api/v1/render</code> — free inside your sandbox.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-950 p-4 text-zinc-100 dark:border-[#27272A]">
              <pre className="font-mono text-xs leading-relaxed whitespace-pre">
                <code>{snippet}</code>
              </pre>
            </div>
          )}

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-[11px] text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B]/70 dark:text-zinc-400">
            Discovery catalog: <code className="font-mono text-zinc-900 dark:text-zinc-200">GET /api/v1/themes</code> returns all theme IDs, fonts, aspect ratios, pixel limits, and modes.
          </div>
        </div>
      </section>

      {/* Create Key / Show-Once Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={createdSecret ? 'API Key Created' : 'Create API Key'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !createdSecret) closeCreateModal();
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                {createdSecret ? 'Copy your API key now' : 'Create API Key'}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={closeCreateModal}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdSecret ? (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-200 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-950/30">
                  For security, this secret is shown <strong>only once</strong>. Store it in your server environment variables — it cannot be recovered after closing this dialog.
                </p>
                <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <code className="min-w-0 flex-1 break-all font-mono text-xs text-zinc-950 dark:text-white">
                    {createdSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(createdSecret);
                      setCopiedSecret(true);
                    }}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
                  >
                    {copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedSecret ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={closeCreateModal}
                  className="min-h-10 w-full rounded-xl border border-zinc-300 text-xs font-semibold text-zinc-950 hover:bg-zinc-100 dark:border-[#3F3F46] dark:text-white dark:hover:bg-zinc-800 cursor-pointer"
                >
                  I&rsquo;ve saved it
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCreateKey(e)} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Key label
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g. Kontyra Production"
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                {teams.length > 0 && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Team Brand Kit (optional)
                    </label>
                    <AppSelect
                      value={newTeamId}
                      menuTitle="Team Brand Kit"
                      onChange={(e) => setNewTeamId(e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    >
                      <option value="">Personal Brand Kit</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </AppSelect>
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Allowed domains (optional)
                  </label>
                  <input
                    type="text"
                    value={newDomains}
                    onChange={(e) => setNewDomains(e.target.value)}
                    placeholder="kontyra.app, blog.example.com"
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Comma-separated hostnames checked on browser Origin headers. Leave blank for server-to-server use.
                  </p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeCreateModal}
                    className="min-h-9 rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating || newLabel.trim().length < 2}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                  >
                    {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Create Key
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
