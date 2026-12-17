import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Hourglass,
  Link2,
  Loader2,
  Maximize2,
  QrCode,
  Sparkles,
} from 'lucide-react';
import {
  CARD_FONTS,
  CARD_THEMES,
  CardAspectRatio,
  CardFontId,
  CardState,
  CardThemeId,
} from '../types/card';
import {
  apiCreateScratchCard,
  apiGetScratchCard,
  apiTrackScratchReveal,
  ScratchCardFetchError,
  ScratchCardRecord,
  ScratchFoilStyle,
  ScratchLogoVariant,
} from '../services/cardRepository';
import { exportCardToPng } from '../utils/exportCardPng';
import {
  BrandMark,
  getBrandMarkSvgMarkup,
  LOGO_VARIANTS,
  LogoVariant,
} from '../components/BrandLogo';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { ScratchCardCanvas } from '../components/ScratchCardCanvas';

interface ScratchCardPageProps {
  scratchCardId?: string;
  isSignedIn: boolean;
  serverToken?: string | null;
  onNavigateNewScratch: () => void;
  onOpenScratchCard: (id: string) => void;
  onNavigateSignUp: () => void;
  onNavigateSignIn: () => void;
  onPromptFeedback?: () => void;
}

const FOIL_OPTIONS: { id: ScratchFoilStyle; label: string; swatchClass: string }[] = [
  { id: 'silver', label: 'Brushed Silver', swatchClass: 'from-zinc-200 via-white to-zinc-400' },
  { id: 'brass', label: 'Warm Brass', swatchClass: 'from-amber-400 via-amber-100 to-amber-600' },
  { id: 'obsidian', label: 'Obsidian Matte', swatchClass: 'from-zinc-800 via-zinc-900 to-black' },
  { id: 'sparkle', label: 'Midnight Sparkle', swatchClass: 'from-slate-600 via-zinc-800 to-slate-950' },
];

function formatTimeRemaining(expiresAtMs: number | null, nowMs: number): string {
  if (expiresAtMs === null) return 'Extended retention';
  const diff = Math.max(0, expiresAtMs - nowMs);
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
}

async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 440,
    margin: 2,
    color: {
      dark: '#09090B',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });
}

async function exportScratchQrPosterPng(params: {
  url: string;
  coverPrompt: string;
  logoVariant: LogoVariant;
  isGuest: boolean;
  expiresAtMs: number | null;
}): Promise<void> {
  const width = 900;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  // Inner card panel
  ctx.fillStyle = '#121215';
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(44, 44, width - 88, height - 88, 28);
  ctx.fill();
  ctx.stroke();

  // Brand lockup + chosen SVG Logo mark
  const logoSvg = getBrandMarkSvgMarkup(params.logoVariant, '#FAFAFA', 64);
  await new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 92, 92, 42, 42);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`;
  });

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('LogToCard Scratch', 148, 122);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('SCAN QR TO SCRATCH & REVEAL', 92, 184);

  // Cover Prompt headline
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
  const words = (params.coverPrompt || 'Scratch to reveal').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width - 184 && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 2).forEach((l, idx) => {
    ctx.fillText(l, 92, 248 + idx * 48);
  });

  // White QR frame
  const qrBoxSize = 460;
  const qrX = (width - qrBoxSize) / 2;
  const qrY = 365;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(qrX, qrY, qrBoxSize, qrBoxSize, 24);
  ctx.fill();

  const qrDataUrl = await generateQrDataUrl(params.url);
  await new Promise<void>((resolve) => {
    const qrImg = new Image();
    qrImg.onload = () => {
      ctx.drawImage(qrImg, qrX + 24, qrY + 24, qrBoxSize - 48, qrBoxSize - 48);
      resolve();
    };
    qrImg.onerror = () => resolve();
    qrImg.src = qrDataUrl;
  });

  // Expiry & URL footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(params.url.replace(/^https?:\/\//, ''), width / 2, 900);

  ctx.fillStyle = '#71717A';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  const footerSub =
    params.isGuest && params.expiresAtMs
      ? `Guest Scratch Card · Expires ${new Date(params.expiresAtMs).toLocaleString()}`
      : 'Created with LogToCard by Kontyra';
  ctx.fillText(footerSub, width / 2, 956);

  const link = document.createElement('a');
  link.download = `logtocard-scratch-qr.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const ScratchCardPage: React.FC<ScratchCardPageProps> = ({
  scratchCardId,
  isSignedIn,
  serverToken,
  onNavigateNewScratch,
  onOpenScratchCard,
  onNavigateSignUp,
  onNavigateSignIn,
  onPromptFeedback,
}) => {
  // Viewer State (when scratchCardId is in URL)
  const [loadedCard, setLoadedCard] = useState<ScratchCardRecord | null>(null);
  const [viewerLoading, setViewerLoading] = useState(Boolean(scratchCardId));
  const [viewerError, setViewerError] = useState<{
    message: string;
    expired: boolean;
    isGuest?: boolean;
  } | null>(null);
  const [viewerRevealed, setViewerRevealed] = useState(false);
  const [revealTracked, setRevealTracked] = useState(false);

  // Creator Studio State (no sign-in required!)
  const [coverPrompt, setCoverPrompt] = useState('Scratch to unlock your surprise');
  const [revealMessage, setRevealMessage] = useState(
    'Shipping something meaningful today beats planning perfection for tomorrow.'
  );
  const [attribution, setAttribution] = useState('');
  const [theme, setTheme] = useState<CardThemeId>('pro-obsidian-brass');
  const [font, setFont] = useState<CardFontId>('fraunces');
  const [aspectRatio, setAspectRatio] = useState<CardAspectRatio>('1:1');
  const [foilStyle, setFoilStyle] = useState<ScratchFoilStyle>('silver');
  const [logoVariant, setLogoVariant] = useState<ScratchLogoVariant>('fan');
  const [guestHours, setGuestHours] = useState<number>(24);
  const [testRevealed, setTestRevealed] = useState(false);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdRecord, setCreatedRecord] = useState<ScratchCardRecord | null>(null);

  // Shared UI / QR / Export state
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Load Viewer Card
  useEffect(() => {
    if (!scratchCardId) {
      setLoadedCard(null);
      setViewerError(null);
      setViewerLoading(false);
      return;
    }
    let active = true;
    setViewerLoading(true);
    setViewerError(null);
    setViewerRevealed(false);
    setRevealTracked(false);

    void apiGetScratchCard(scratchCardId)
      .then((record) => {
        if (!active) return;
        setLoadedCard(record);
        document.title = `${record.coverPrompt} · Scratch Card | LogToCard`;
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ScratchCardFetchError) {
          setViewerError({
            message: err.message,
            expired: err.expired,
            isGuest: err.isGuest,
          });
        } else {
          setViewerError({
            message: err instanceof Error ? err.message : 'Scratch card not found.',
            expired: false,
          });
        }
      })
      .finally(() => {
        if (active) setViewerLoading(false);
      });

    return () => {
      active = false;
    };
  }, [scratchCardId]);

  const activeShareRecord = scratchCardId ? loadedCard : createdRecord;
  const activeShareUrl = useMemo(() => {
    if (!activeShareRecord || typeof window === 'undefined') return '';
    return `${window.location.origin}/scratch/${encodeURIComponent(activeShareRecord.id)}`;
  }, [activeShareRecord]);

  useEffect(() => {
    if (!activeShareUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    void generateQrDataUrl(activeShareUrl)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeShareUrl]);

  const handleViewerReveal = useCallback(() => {
    setViewerRevealed(true);
    if (scratchCardId && !revealTracked) {
      setRevealTracked(true);
      void apiTrackScratchReveal(scratchCardId);
    }
  }, [revealTracked, scratchCardId]);

  const handleCreateScratch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revealMessage.trim()) {
      setCreateError('Write the message you want revealed underneath the foil.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const record = await apiCreateScratchCard(
        {
          coverPrompt: coverPrompt.trim() || 'Scratch to reveal',
          foilStyle,
          logoVariant,
          revealMessage: revealMessage.trim(),
          attribution: attribution.trim(),
          theme,
          font,
          aspectRatio,
          guestHours,
        },
        serverToken
      );
      setCreatedRecord(record);
      onPromptFeedback?.();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Unable to create scratch card right now.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!activeShareUrl) return;
    try {
      await navigator.clipboard.writeText(activeShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !activeShareRecord) return;
    const link = document.createElement('a');
    link.download = `logtocard-qr-${activeShareRecord.id}.png`;
    link.href = qrDataUrl;
    link.click();
  };

  const viewerCardState: CardState | null = loadedCard
    ? {
        quote: loadedCard.revealMessage,
        author: loadedCard.attribution,
        theme: loadedCard.theme,
        font: loadedCard.font,
        aspectRatio: loadedCard.aspectRatio,
        showWatermark: true,
        mode: 'quote',
      }
    : null;

  const studioPreviewCardState: CardState = {
    quote: revealMessage || 'Write your hidden message to preview it here.',
    author: attribution,
    theme,
    font,
    aspectRatio,
    showWatermark: true,
    mode: 'quote',
  };

  // --- MODE A: VIEWER (/scratch/:id) ---
  if (scratchCardId) {
    if (viewerLoading) {
      return (
        <section className="mx-auto flex min-h-[55vh] max-w-2xl items-center justify-center gap-2 px-4 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Preparing scratch card…
        </section>
      );
    }

    if (viewerError || !loadedCard || !viewerCardState) {
      const isExpired = Boolean(viewerError?.expired);
      return (
        <section className="mx-auto w-full max-w-xl px-4 py-12 sm:py-20">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
              {isExpired ? <Hourglass className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {isExpired ? 'Scratch card expired' : 'Scratch card unavailable'}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {isExpired
                ? 'Scratch cards created without an account automatically expire after 24 hours. You can make a fresh card in seconds—or sign in for extended retention.'
                : viewerError?.message || 'This scratch card link may be invalid or removed.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNavigateNewScratch}
                className="w-full sm:w-auto min-h-[42px] rounded-lg bg-[#09090B] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
              >
                Create a Scratch Card
              </button>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onNavigateSignUp}
                  className="w-full sm:w-auto min-h-[42px] rounded-lg border border-zinc-200 bg-zinc-50 px-5 text-xs sm:text-sm font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                >
                  Sign up to save longer
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    const isTimeExpired =
      loadedCard.expiresAtMs !== null && nowMs >= loadedCard.expiresAtMs;

    if (isTimeExpired) {
      return (
        <section className="mx-auto w-full max-w-xl px-4 py-12 sm:py-20">
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
            <Hourglass className="mx-auto mb-4 h-7 w-7 text-zinc-700 dark:text-zinc-300" />
            <h1 className="text-xl font-bold text-zinc-950 dark:text-white">
              This scratch card just expired
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Temporary scratch cards expire cleanly once their timer runs out.
            </p>
            <button
              type="button"
              onClick={onNavigateNewScratch}
              className="mt-6 min-h-[42px] rounded-lg bg-[#09090B] px-5 text-sm font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
            >
              Create New Scratch Card
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onNavigateNewScratch}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Create your own scratch card
            </button>

            <div className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-mono text-zinc-600 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300">
              <BrandMark variant={loadedCard.logoVariant} size={14} />
              <span>·</span>
              <Clock className="h-3 w-3" />
              <span>{formatTimeRemaining(loadedCard.expiresAtMs, nowMs)}</span>
            </div>
          </div>

          <ScratchCardCanvas
            card={viewerCardState}
            coverPrompt={loadedCard.coverPrompt}
            foilStyle={loadedCard.foilStyle}
            logoVariant={loadedCard.logoVariant}
            revealed={viewerRevealed}
            onReveal={handleViewerReveal}
          />

          {/* Unlocked Share & Export Strip */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                  {loadedCard.ownerUsername
                    ? `Scratch card by @${loadedCard.ownerUsername}`
                    : 'Guest Scratch Card'}
                </div>
                <p className="text-xs text-zinc-500">
                  {loadedCard.isGuest
                    ? 'Temporary link · automatically expires in 24h unless saved by an account.'
                    : 'Share via direct link or scannable QR code.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>

                {viewerRevealed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setFullScreenOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      Full Screen
                    </button>
                    <button
                      type="button"
                      disabled={downloadingPng}
                      onClick={async () => {
                        setDownloadingPng(true);
                        try {
                          await exportCardToPng(viewerCardState);
                        } finally {
                          setDownloadingPng(false);
                        }
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPng ? 'Exporting…' : 'Save Card PNG'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {qrDataUrl && (
              <div className="flex flex-col sm:flex-row items-center gap-4 border-t border-zinc-100 pt-4 dark:border-[#27272A]">
                <img
                  src={qrDataUrl}
                  alt="QR code to open this scratch card"
                  className="h-24 w-24 rounded-lg border border-zinc-200 bg-white p-1 dark:border-[#27272A]"
                />
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                    Share via QR Code
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Anyone scanning this code opens this scratch card immediately without signing in.
                  </p>
                  <div className="mt-2.5 flex flex-wrap justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadQrPng}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Download QR
                    </button>
                    <button
                      type="button"
                      disabled={downloadingPoster}
                      onClick={async () => {
                        setDownloadingPoster(true);
                        try {
                          await exportScratchQrPosterPng({
                            url: activeShareUrl,
                            coverPrompt: loadedCard.coverPrompt,
                            logoVariant: loadedCard.logoVariant,
                            isGuest: loadedCard.isGuest,
                            expiresAtMs: loadedCard.expiresAtMs,
                          });
                        } finally {
                          setDownloadingPoster(false);
                        }
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPoster ? 'Rendering…' : 'QR Poster PNG'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <CardFullScreenModal
          open={fullScreenOpen}
          onClose={() => setFullScreenOpen(false)}
          card={viewerCardState}
          title={loadedCard.coverPrompt}
          subtitle={
            loadedCard.ownerUsername
              ? `Scratch card by @${loadedCard.ownerUsername}`
              : 'Public Scratch Card'
          }
          permalinkPath={`/scratch/${encodeURIComponent(loadedCard.id)}`}
        />
      </section>
    );
  }

  // --- MODE B: CREATOR STUDIO (/scratch) ---
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-12">
      <div className="mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-[#27272A]">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-zinc-950 dark:text-white" />
            <span>Interactive Reveal Cards · Open Access</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Scratch Card Studio
          </h1>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
            Hide a note, coupon, release teaser, or personal message beneath tactile metallic foil. Share it two ways—via direct link or scannable QR code—with no account required.
          </p>
        </div>

        {!isSignedIn && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 max-w-sm">
            <div className="font-semibold text-zinc-950 dark:text-white flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Guest cards expire automatically
            </div>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              No sign-in needed. Guest scratch cards stay active up to 24 hours.{' '}
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="font-semibold underline underline-offset-2 text-zinc-950 dark:text-white cursor-pointer"
              >
                Sign in
              </button>{' '}
              for 30-day or unlimited retention.
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Configuration Form */}
        <form
          onSubmit={(e) => void handleCreateScratch(e)}
          className="lg:col-span-6 space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]"
        >
          <div>
            <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
              Foil Cover Prompt
            </label>
            <input
              type="text"
              maxLength={90}
              value={coverPrompt}
              onChange={(e) => setCoverPrompt(e.target.value)}
              placeholder="Scratch to unlock your surprise"
              className="w-full min-h-[42px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
              Hidden Message (Revealed Under Foil)
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={revealMessage}
              onChange={(e) => setRevealMessage(e.target.value)}
              placeholder="Write the message or note they uncover after scratching..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                Signature / Handle
              </label>
              <input
                type="text"
                maxLength={64}
                value={attribution}
                onChange={(e) => setAttribution(e.target.value)}
                placeholder="@kontyra or Your Name"
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
              />
            </div>

            {!isSignedIn && (
              <div>
                <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                  Guest Expiry Window
                </label>
                <select
                  value={guestHours}
                  onChange={(e) => setGuestHours(Number(e.target.value))}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                >
                  <option value={1}>Expires in 1 hour</option>
                  <option value={6}>Expires in 6 hours</option>
                  <option value={12}>Expires in 12 hours</option>
                  <option value={24}>Expires in 24 hours (Max)</option>
                </select>
              </div>
            )}
          </div>

          {/* 4 SVG Logo Variations Selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Foil &amp; QR Seal Mark (All 4 SVG Logos)
              </span>
              <span className="text-[11px] text-zinc-500">Stamped on foil &amp; QR poster</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LOGO_VARIANTS.map((item) => {
                const active = logoVariant === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLogoVariant(item.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <BrandMark
                      variant={item.id}
                      size={20}
                      className={active ? '!text-white dark:!text-[#09090B]' : ''}
                    />
                    <span className="text-[11px] font-semibold">{item.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Foil Finish */}
          <div>
            <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
              Scratch Foil Finish
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FOIL_OPTIONS.map((opt) => {
                const active = foilStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFoilStyle(opt.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-zinc-950 bg-zinc-100 dark:border-white dark:bg-zinc-900'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <span
                      className={`h-4 w-full rounded bg-gradient-to-r ${opt.swatchClass} border border-black/10`}
                    />
                    <span className="text-[11px] font-medium text-zinc-900 dark:text-zinc-100">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card Theme, Font & Ratio */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                Card Surface
              </label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as CardThemeId)}
                className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                {Object.values(CARD_THEMES).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                Typography
              </label>
              <select
                value={font}
                onChange={(e) => setFont(e.target.value as CardFontId)}
                className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                {Object.values(CARD_FONTS).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                Ratio
              </label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as CardAspectRatio)}
                className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="1:1">1:1 Square</option>
                <option value="4:5">4:5 Portrait</option>
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Story</option>
              </select>
            </div>
          </div>

          {createError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {createError}
            </p>
          )}

          <button
            type="submit"
            disabled={creating}
            className="inline-flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#09090B] px-5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating Link &amp; QR Code…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Create Shareable Scratch Card
              </>
            )}
          </button>
        </form>

        {/* Right: Live Interactive Foil Preview + 2-Way Share Output */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Interactive Foil Sandbox
              </span>
              <span className="font-mono text-[11px]">
                Scratch below to test before sharing
              </span>
            </div>

            <ScratchCardCanvas
              card={studioPreviewCardState}
              coverPrompt={coverPrompt}
              foilStyle={foilStyle}
              logoVariant={logoVariant}
              revealed={testRevealed}
              onReveal={() => setTestRevealed(true)}
              allowReset
              onReset={() => setTestRevealed(false)}
            />
          </div>

          {/* 2 Access Channels: Direct Link + Scannable QR Code */}
          {createdRecord && (
            <div className="rounded-2xl border border-zinc-300 bg-white p-5 sm:p-6 shadow-sm dark:border-zinc-700 dark:bg-[#121215] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3 dark:border-[#27272A]">
                <div>
                  <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                    Ready to Share (2 Ways)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {createdRecord.isGuest && createdRecord.expiresAtMs
                      ? `Guest card expires ${new Date(createdRecord.expiresAtMs).toLocaleString()}`
                      : 'Saved with your workspace account retention'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 font-mono text-[11px] text-zinc-700 dark:border-[#27272A] dark:text-zinc-300">
                  <Clock className="h-3 w-3" />
                  {formatTimeRemaining(createdRecord.expiresAtMs, nowMs)}
                </span>
              </div>

              {/* Way 1: Direct Link */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Link2 className="h-3.5 w-3.5" />
                  1. Direct Share Link
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activeShareUrl}
                    aria-label="Scratch card direct URL"
                    className="flex-1 min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenScratchCard(createdRecord.id)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </button>
                  </div>
                </div>
              </div>

              {/* Way 2: QR Code */}
              <div className="space-y-2.5 border-t border-zinc-100 pt-4 dark:border-[#27272A]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <QrCode className="h-3.5 w-3.5" />
                  2. Scannable QR Code
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
                  {qrDataUrl && (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-[#27272A]">
                      <img
                        src={qrDataUrl}
                        alt="QR code for your scratch card"
                        className="h-32 w-32"
                      />
                      <div className="inline-flex items-center gap-1.5 text-[10px] font-mono text-zinc-600">
                        <BrandMark variant={createdRecord.logoVariant} size={13} className="!text-zinc-950" />
                        <span>SCAN TO SCRATCH</span>
                      </div>
                    </div>
                  )}

                  <div className="flex-1 space-y-2.5 text-center sm:text-left">
                    <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      Print or drop the QR Poster card into slides, packaging, or messages—friends scan with any phone camera to scratch &amp; reveal.
                    </p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadQrPng}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download QR PNG
                      </button>
                      <button
                        type="button"
                        disabled={downloadingPoster}
                        onClick={async () => {
                          setDownloadingPoster(true);
                          try {
                            await exportScratchQrPosterPng({
                              url: activeShareUrl,
                              coverPrompt: createdRecord.coverPrompt,
                              logoVariant: createdRecord.logoVariant,
                              isGuest: createdRecord.isGuest,
                              expiresAtMs: createdRecord.expiresAtMs,
                            });
                          } finally {
                            setDownloadingPoster(false);
                          }
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloadingPoster ? 'Rendering Poster…' : 'QR Poster PNG'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
