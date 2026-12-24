import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deriveScanSafeQrPalette,
  generateBrandedQrDataUrl,
} from '../utils/brandedQrCode';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  History,
  Hourglass,
  Link2,
  Loader2,
  Maximize2,
  Pencil,
  QrCode,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CARD_FONTS,
  CARD_THEMES,
  CardAccentStyle,
  CardAspectRatio,
  CardFontId,
  CardLayoutConfig,
  CardPatternOverlay,
  CardState,
  CardThemeId,
  CardVisibility,
  resolveCardLayout,
} from '../types/card';
import {
  apiCreateScratchCard,
  apiDeleteScratchCard,
  apiGetScratchCard,
  apiGetScratchHistory,
  apiRenewScratchCard,
  apiSetScratchCardVisibility,
  apiTrackScratchReveal,
  apiUpdateScratchCard,
  ScratchCardFetchError,
  ScratchCardRecord,
  ScratchFoilStyle,
  ScratchHistoryEntry,
  ScratchLogoVariant,
  ScratchPanelShape,
} from '../services/cardRepository';
import { apiRedeemCode, createIdempotencyKey } from '../services/creditsApi';
import { WorkspacePlanTier } from '../types/credits';
import { exportCardToPng } from '../utils/exportCardPng';
import {
  BrandMark,
  getBrandMarkSvgMarkup,
  LOGO_VARIANTS,
  LogoVariant,
} from '../components/BrandLogo';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { EmbedCodeModal } from '../components/EmbedCodeModal';
import { ScratchCardCanvas } from '../components/ScratchCardCanvas';

interface ScratchCardPageProps {
  scratchCardId?: string;
  initialRedeemCode?: string;
  initialRedeemReward?: number;
  isOwner?: boolean;
  isSignedIn: boolean;
  serverToken?: string | null;
  plan?: WorkspacePlanTier;
  creditBalance?: number | null;
  unlimitedCreditsEnabled?: boolean;
  createCardCost?: number;
  renewCardCost?: number;
  onCreditsUpdated?: () => void;
  onOpenCreditsWithCode?: (code: string) => void;
  onNavigateNewScratch: () => void;
  onOpenScratchCard: (id: string) => void;
  onNavigateSignUp: () => void;
  onNavigateSignIn: () => void;
  onPromptFeedback?: () => void;
  onUpgradePlan?: (plan: 'pro' | 'business', limitCtx?: { kind: 'storage' | 'credits' | 'general'; message?: string }) => void;
}

const FOIL_OPTIONS: {
  id: ScratchFoilStyle;
  label: string;
  finishNote: string;
  swatchClass: string;
  posterAccent: string;
}[] = [
  {
    id: 'silver',
    label: 'Brushed Platinum',
    finishNote: 'Cool silver sheen',
    swatchClass: 'from-zinc-300 via-zinc-50 to-zinc-400',
    posterAccent: '#E4E4E7',
  },
  {
    id: 'brass',
    label: 'Champagne Gold',
    finishNote: '24k warm luster',
    swatchClass: 'from-amber-500 via-amber-100 to-amber-700',
    posterAccent: '#E5C158',
  },
  {
    id: 'rose-gold',
    label: 'Rose Copper',
    finishNote: 'Blush bronze foil',
    swatchClass: 'from-[#D8A392] via-[#F7E4DD] to-[#A96F5E]',
    posterAccent: '#D8A392',
  },
  {
    id: 'emerald',
    label: 'Atelier Emerald',
    finishNote: 'Forest & gold',
    swatchClass: 'from-[#0D3326] via-[#1C5B45] to-[#071F17]',
    posterAccent: '#34D399',
  },
  {
    id: 'obsidian',
    label: 'Obsidian Velvet',
    finishNote: 'Matte carbon',
    swatchClass: 'from-zinc-800 via-zinc-900 to-black',
    posterAccent: '#A1A1AA',
  },
  {
    id: 'sparkle',
    label: 'Midnight Starlight',
    finishNote: 'Iridescent flecks',
    swatchClass: 'from-slate-600 via-zinc-800 to-slate-950',
    posterAccent: '#CBD5E1',
  },
];

interface ScratchPreset {
  id: string;
  label: string;
  coverPrompt: string;
  headerBadge: string;
  revealMessage: string;
  attribution: string;
  foilStyle: ScratchFoilStyle;
  theme: CardThemeId;
  font: CardFontId;
  logoVariant: ScratchLogoVariant;
  patternOverlay: CardPatternOverlay;
  accentStyle: CardAccentStyle;
  textAlign: 'left' | 'center';
  backdropStrength: number;
}

const SCRATCH_PRESETS: ScratchPreset[] = [
  {
    id: 'champagne-vip',
    label: 'Champagne VIP',
    coverPrompt: 'Scratch to unlock your surprise',
    headerBadge: 'PRIVATE INVITATION',
    revealMessage:
      'You are invited to our studio launch dinner this Friday at 7:30 PM. Show this card at the door.',
    attribution: '@kontyra · Host Note',
    foilStyle: 'brass',
    theme: 'pro-obsidian-brass',
    font: 'fraunces',
    logoVariant: 'seal',
    patternOverlay: 'sparkles',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 80,
  },
  {
    id: 'atelier-emerald',
    label: 'Atelier Emerald',
    coverPrompt: 'Rub the emerald seal to reveal',
    headerBadge: 'LIMITED EDITION',
    revealMessage:
      'Your early-access studio pass is unlocked. Redeem before midnight to claim your custom collection.',
    attribution: 'Atelier Studio',
    foilStyle: 'emerald',
    theme: 'pro-emerald-atelier',
    font: 'cormorant',
    logoVariant: 'fan',
    patternOverlay: 'sparkles',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 75,
  },
  {
    id: 'rose-keepsake',
    label: 'Rose Keepsake',
    coverPrompt: 'A quiet thank-you note inside',
    headerBadge: 'WITH GRATITUDE',
    revealMessage:
      'Thank you for backing this project from day one. Something special is heading your way next week.',
    attribution: 'Warmly, Team Kontyra',
    foilStyle: 'rose-gold',
    theme: 'rose-clay',
    font: 'book',
    logoVariant: 'fold',
    patternOverlay: 'none',
    accentStyle: 'quotes',
    textAlign: 'center',
    backdropStrength: 60,
  },
  {
    id: 'platinum-drop',
    label: 'Platinum Minimal',
    coverPrompt: 'Scratch foil to reveal code',
    headerBadge: 'UNLOCKED DROP',
    revealMessage:
      'Shipping something meaningful today beats planning perfection for tomorrow.',
    attribution: '@logtocard',
    foilStyle: 'silver',
    theme: 'warm-paper',
    font: 'sans',
    logoVariant: 'stack',
    patternOverlay: 'grid',
    accentStyle: 'bar',
    textAlign: 'center',
    backdropStrength: 35,
  },
  {
    id: 'kontyra-christmas-eve',
    label: 'Christmas Eve',
    coverPrompt: 'Scratch tonight — a Christmas Eve note from Kontyra',
    headerBadge: 'CHRISTMAS EVE EDITION',
    revealMessage:
      'Wishing you a calm, glowing Christmas Eve filled with warmth and gratitude. May tomorrow bring joy to everyone around your table.',
    attribution: 'With love from Kontyra',
    foilStyle: 'emerald',
    theme: 'festive-pine',
    font: 'cormorant',
    logoVariant: 'seal',
    patternOverlay: 'snow',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 75,
  },
  {
    id: 'kontyra-christmas-day',
    label: 'Christmas Day',
    coverPrompt: 'Unwrap your Christmas gift from Kontyra',
    headerBadge: 'MERRY CHRISTMAS',
    revealMessage:
      'Merry Christmas! Here is a special holiday treat unlocked just for you—thank you for building and creating with Kontyra this year.',
    attribution: 'Warmly, Team Kontyra',
    foilStyle: 'brass',
    theme: 'festive-crimson',
    font: 'fraunces',
    logoVariant: 'fan',
    patternOverlay: 'sparkles',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 80,
  },
  {
    id: 'kontyra-new-years-eve',
    label: "New Year's Eve",
    coverPrompt: 'Scratch at midnight to open your NYE toast',
    headerBadge: "NEW YEAR'S EVE 2026",
    revealMessage:
      'Countdown to midnight! Cheers to every milestone we crossed together in 2026—something bold awaits at the stroke of twelve.',
    attribution: 'Cheers, Kontyra',
    foilStyle: 'sparkle',
    theme: 'pro-obsidian-brass',
    font: 'fraunces',
    logoVariant: 'seal',
    patternOverlay: 'sparkles',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 85,
  },
  {
    id: 'kontyra-new-year-2027',
    label: 'New Year 2027',
    coverPrompt: 'Scratch to reveal your 2027 welcome gift',
    headerBadge: 'HAPPY NEW YEAR 2027',
    revealMessage:
      'Happy New Year 2027! Wishing you bold beginnings, bright wins, and unforgettable moments all year long.',
    attribution: 'Kontyra · 2027 Launch',
    foilStyle: 'brass',
    theme: 'festive-champagne',
    font: 'cormorant',
    logoVariant: 'fold',
    patternOverlay: 'sparkles',
    accentStyle: 'frame',
    textAlign: 'center',
    backdropStrength: 75,
  },
];

type SurfaceFilterId = 'all' | 'atelier' | 'editorial' | 'atmospheric' | 'festive';

const SURFACE_FILTERS: { id: SurfaceFilterId; label: string }[] = [
  { id: 'all', label: 'All (16)' },
  { id: 'atelier', label: 'Luxury Atelier' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'atmospheric', label: 'Atmospheric' },
  { id: 'festive', label: 'Festive' },
];

const SURFACE_GROUPS: Record<Exclude<SurfaceFilterId, 'all'>, CardThemeId[]> = {
  atelier: [
    'pro-obsidian-brass',
    'pro-emerald-atelier',
    'pro-copper-slate',
    'pro-nordic-frost',
  ],
  editorial: ['midnight-dark', 'warm-paper', 'bold-monochrome', 'blueprint'],
  atmospheric: ['glass-gradient', 'ocean-dusk', 'rose-clay', 'citrus-pop'],
  festive: ['festive-champagne', 'festive-pine', 'festive-crimson', 'festive-snowfall'],
};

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

async function generateQrDataUrl(
  url: string,
  options?: { logoVariant?: LogoVariant; accentHex?: string }
): Promise<string> {
  const palette = options?.accentHex
    ? deriveScanSafeQrPalette(options.accentHex, '#FFFFFF')
    : { fgColor: '#09090B', eyeColor: '#09090B' };
  return generateBrandedQrDataUrl(url, {
    size: 460,
    fgColor: palette.fgColor,
    fgColorEnd: palette.eyeColor,
    bgColor: '#FFFFFF',
    eyeColor: palette.eyeColor,
    quietZoneModules: 2,
    logoVariant: options?.logoVariant || 'fan',
  });
}

async function exportScratchQrPosterPng(params: {
  url: string;
  coverPrompt: string;
  logoVariant: LogoVariant;
  foilStyle: ScratchFoilStyle;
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

  const foilMeta =
    FOIL_OPTIONS.find((opt) => opt.id === params.foilStyle) || FOIL_OPTIONS[0];
  const accent = foilMeta.posterAccent;

  // Deep matte background
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  // Inner gallery card panel
  ctx.fillStyle = '#121215';
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(44, 44, width - 88, height - 88, 28);
  ctx.fill();
  ctx.stroke();

  // Accent perimeter hairline inside poster
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(62, 62, width - 124, height - 124, 20);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Brand lockup + chosen SVG Logo mark
  const logoSvg = getBrandMarkSvgMarkup(params.logoVariant, accent, 64);
  await new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 96, 98, 42, 42);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`;
  });

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('LogToCard Scratch', 152, 128);

  ctx.fillStyle = accent;
  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillText(`SCAN QR TO SCRATCH · ${foilMeta.label.toUpperCase()}`, 96, 188);

  // Cover Prompt headline
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
  const words = (params.coverPrompt || 'Scratch to reveal').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width - 192 && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 2).forEach((l, idx) => {
    ctx.fillText(l, 96, 250 + idx * 48);
  });

  // White QR frame
  const qrBoxSize = 460;
  const qrX = (width - qrBoxSize) / 2;
  const qrY = 368;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(qrX, qrY, qrBoxSize, qrBoxSize, 24);
  ctx.fill();

  const qrDataUrl = await generateQrDataUrl(params.url, {
    logoVariant: params.logoVariant,
    accentHex: accent,
  });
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
  ctx.fillText(params.url.replace(/^https?:\/\//, ''), width / 2, 902);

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

function buildScratchCardState(params: {
  message: string;
  attribution: string;
  headerBadge?: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  layout?: Partial<CardLayoutConfig>;
}): CardState {
  const cleanBadge = params.headerBadge?.trim() || '';
  return {
    quote: params.message || 'Write your hidden message to preview it here.',
    author: params.attribution,
    theme: params.theme,
    font: params.font,
    aspectRatio: params.aspectRatio,
    showWatermark: true,
    mode: cleanBadge ? 'announcement' : 'quote',
    modeMeta: cleanBadge ? { badge: cleanBadge } : undefined,
    layout: resolveCardLayout(params.layout),
  };
}

export const ScratchCardPage: React.FC<ScratchCardPageProps> = ({
  scratchCardId,
  initialRedeemCode,
  initialRedeemReward,
  isOwner = false,
  isSignedIn,
  serverToken,
  plan = 'starter',
  creditBalance = null,
  unlimitedCreditsEnabled = false,
  createCardCost = plan === 'pro' || plan === 'business' ? 0 : 2,
  renewCardCost = plan === 'pro' || plan === 'business' ? 0 : 2,
  onCreditsUpdated,
  onOpenCreditsWithCode,
  onNavigateNewScratch,
  onOpenScratchCard,
  onNavigateSignUp,
  onNavigateSignIn,
  onPromptFeedback,
  onUpgradePlan,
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
  const [copiedRedeemCode, setCopiedRedeemCode] = useState(false);
  const [redeemKey, setRedeemKey] = useState(() => createIdempotencyKey('scr_rdm'));
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [redeemResult, setRedeemResult] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Creator Studio & History State (no sign-in required)
  const [studioTab, setStudioTab] = useState<'designer' | 'history'>('designer');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editingCardCanManageVisibility, setEditingCardCanManageVisibility] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>('champagne-vip');
  const [coverPrompt, setCoverPrompt] = useState(SCRATCH_PRESETS[0].coverPrompt);
  const [headerBadge, setHeaderBadge] = useState(SCRATCH_PRESETS[0].headerBadge);
  const [cardTitle, setCardTitle] = useState('');
  const [scratchInstructions, setScratchInstructions] = useState('');
  const [panelShape, setPanelShape] = useState<ScratchPanelShape>('rounded');
  const [panelCount, setPanelCount] = useState(1);
  const [backgroundColor, setBackgroundColor] = useState('#17212b');
  const [illustrationDataUrl, setIllustrationDataUrl] = useState('');
  const [foilTexture, setFoilTexture] = useState('brushed');
  const [revealMessage, setRevealMessage] = useState(SCRATCH_PRESETS[0].revealMessage);
  const [redeemCode, setRedeemCode] = useState(isOwner && initialRedeemCode ? initialRedeemCode : '');
  const [attribution, setAttribution] = useState(SCRATCH_PRESETS[0].attribution);
  const [theme, setTheme] = useState<CardThemeId>(SCRATCH_PRESETS[0].theme);
  const [font, setFont] = useState<CardFontId>(SCRATCH_PRESETS[0].font);
  const [aspectRatio, setAspectRatio] = useState<CardAspectRatio>('1:1');
  const [foilStyle, setFoilStyle] = useState<ScratchFoilStyle>(SCRATCH_PRESETS[0].foilStyle);
  const [logoVariant, setLogoVariant] = useState<ScratchLogoVariant>(SCRATCH_PRESETS[0].logoVariant);
  const [surfaceFilter, setSurfaceFilter] = useState<SurfaceFilterId>('all');
  const [patternOverlay, setPatternOverlay] = useState<CardPatternOverlay>(
    SCRATCH_PRESETS[0].patternOverlay
  );
  const [accentStyle, setAccentStyle] = useState<CardAccentStyle>(SCRATCH_PRESETS[0].accentStyle);
  const [textAlign, setTextAlign] = useState<'left' | 'center'>(SCRATCH_PRESETS[0].textAlign);
  const [backdropStrength, setBackdropStrength] = useState<number>(
    SCRATCH_PRESETS[0].backdropStrength
  );
  const [guestHours, setGuestHours] = useState<number>(24);
  const [visibility, setVisibility] = useState<CardVisibility>('public');
  const [testRevealed, setTestRevealed] = useState(false);
  const [mobileDesignerMode, setMobileDesignerMode] = useState<'edit' | 'preview'>('edit');
  const [customOpen, setCustomOpen] = useState(false);
  const [sealOpen, setSealOpen] = useState(false);
  const [foilOpen, setFoilOpen] = useState(false);
  const [surfaceOpen, setSurfaceOpen] = useState(false);
  const [backdropOpen, setBackdropOpen] = useState(false);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdRecord, setCreatedRecord] = useState<ScratchCardRecord | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // History State
  const [historyEntries, setHistoryEntries] = useState<ScratchHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null);
  const [expandedQrId, setExpandedQrId] = useState<string | null>(null);
  const [historyQrUrls, setHistoryQrUrls] = useState<Record<string, string>>({});
  const [embedTarget, setEmbedTarget] = useState<{ id: string; title: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [visibilitySavingId, setVisibilitySavingId] = useState<string | null>(null);
  const [downloadingHistoryPosterId, setDownloadingHistoryPosterId] = useState<string | null>(null);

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

  const refreshHistory = useCallback(async () => {
    if (scratchCardId) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const entries = await apiGetScratchHistory(serverToken);
      setHistoryEntries(entries);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Unable to load scratch card history.'
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [scratchCardId, serverToken]);

  useEffect(() => {
    if (!scratchCardId) {
      void refreshHistory();
    }
  }, [scratchCardId, refreshHistory]);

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
    setRedeemResult(null);
    setCopiedRedeemCode(false);

    void apiGetScratchCard(scratchCardId, serverToken)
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
  }, [scratchCardId, serverToken]);
  const activeShareRecord = scratchCardId ? loadedCard : createdRecord;
  const activeShareUrl = useMemo(() => {
    if (!activeShareRecord || typeof window === 'undefined') return '';
    return `${window.location.origin}/scratch/${encodeURIComponent(activeShareRecord.id)}`;
  }, [activeShareRecord]);

  const activeShareAccent =
    FOIL_OPTIONS.find((opt) => opt.id === activeShareRecord?.foilStyle)?.posterAccent ||
    '#09090B';

  useEffect(() => {
    if (!activeShareUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    void generateQrDataUrl(activeShareUrl, {
      logoVariant: activeShareRecord?.logoVariant || 'fan',
      accentHex: activeShareAccent,
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeShareUrl, activeShareRecord?.logoVariant, activeShareAccent]);

  const handleViewerReveal = useCallback(() => {
    setViewerRevealed(true);
    if (scratchCardId && !revealTracked) {
      setRevealTracked(true);
      void apiTrackScratchReveal(scratchCardId, serverToken);
    }
  }, [revealTracked, scratchCardId, serverToken]);

  useEffect(() => {
    if (!isOwner || !initialRedeemCode || scratchCardId || editingCardId) return;
    const rewardCopy = initialRedeemReward
      ? ` (+${initialRedeemReward} credits)`
      : '';
    setActivePresetId('');
    setRedeemCode(initialRedeemCode);
    setCoverPrompt(
      initialRedeemReward
        ? `Scratch to unlock +${initialRedeemReward} credits`
        : 'Scratch foil to reveal redeem code'
    );
    setHeaderBadge(
      initialRedeemReward ? `+${initialRedeemReward} CREDITS GIFT` : 'REDEEM CODE DROP'
    );
    setRevealMessage(
      `Your credit gift code is ${initialRedeemCode}${rewardCopy}. Redeem it directly below!`
    );
    setAttribution('@logtocard · Credits Drop');
    setFoilStyle('brass');
    setTheme(plan === 'pro' || plan === 'business' ? 'pro-obsidian-brass' : 'midnight-dark');
    setFont('sans');
    setTestRevealed(false);
    setStudioTab('designer');
  }, [isOwner, initialRedeemCode, initialRedeemReward, scratchCardId, editingCardId, plan]);

  const handleViewerRedeemCode = async (codeToClaim: string) => {
    if (!serverToken) {
      onNavigateSignIn();
      return;
    }
    setRedeemingCode(true);
    setRedeemResult(null);
    try {
      const res = await apiRedeemCode(serverToken, {
        code: codeToClaim,
        idempotencyKey: redeemKey,
      });
      setRedeemKey(createIdempotencyKey('scr_rdm'));
      setRedeemResult({
        kind: 'success',
        text: `Redeemed +${res.creditsAwarded} credits. New balance: ${res.summary.balance} credits.`,
      });
      onCreditsUpdated?.();
    } catch (err) {
      setRedeemKey(createIdempotencyKey('scr_rdm'));
      setRedeemResult({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to redeem this code right now.',
      });
    } finally {
      setRedeemingCode(false);
    }
  };
  const applyPreset = (preset: ScratchPreset) => {
    setActivePresetId(preset.id);
    setCoverPrompt(preset.coverPrompt);
    setHeaderBadge(preset.headerBadge);
    setCardTitle('');
    setScratchInstructions('');
    setPanelShape('rounded');
    setPanelCount(1);
    setBackgroundColor('#17212b');
    setIllustrationDataUrl('');
    setFoilTexture('brushed');
    setRevealMessage(preset.revealMessage);
    setAttribution(preset.attribution);
    setFoilStyle(preset.foilStyle);
    setTheme(preset.theme);
    setFont(preset.font);
    setLogoVariant(preset.logoVariant);
    setPatternOverlay(preset.patternOverlay);
    setAccentStyle(preset.accentStyle);
    setTextAlign(preset.textAlign);
    setBackdropStrength(preset.backdropStrength);
    setTestRevealed(false);
  };

  const startEditingRecord = (
    record: ScratchCardRecord,
    canManageVisibility: boolean
  ) => {
    const resolved = resolveCardLayout(record.layout);
    setEditingCardId(record.id);
    setEditingCardCanManageVisibility(canManageVisibility);
    setVisibility(record.visibility || 'public');
    setActivePresetId('');
    setCoverPrompt(record.coverPrompt);
    setHeaderBadge(record.headerBadge || '');
    setRevealMessage(record.revealMessage);
    setRedeemCode(isOwner ? record.redeemCode || '' : '');
    setAttribution(record.attribution || '');
    setFoilStyle(record.foilStyle);
    setLogoVariant(record.logoVariant);
    setTheme(record.theme);
    setFont(record.font);
    setAspectRatio(record.aspectRatio);
    setPatternOverlay(
      resolved.patternOverlay === 'auto' ? 'none' : resolved.patternOverlay
    );
    setAccentStyle(resolved.accentStyle);
    setTextAlign(resolved.textAlign === 'left' ? 'left' : 'center');
    setBackdropStrength(resolved.backdropStrength);
    setCreatedRecord(record);
    setCreateError(null);
    setSaveNotice(null);
    setTestRevealed(false);
    setStudioTab('designer');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const cancelEditing = () => {
    setEditingCardId(null);
    setEditingCardCanManageVisibility(false);
    setCreateError(null);
    setSaveNotice(null);
  };

  const handleSubmitScratch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revealMessage.trim()) {
      setCreateError('Write the message you want revealed underneath the foil.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    setSaveNotice(null);
    const basePayload = {
      coverPrompt: coverPrompt.trim() || 'Scratch to reveal',
      headerBadge: headerBadge.trim() || undefined,
      title: cardTitle.trim(),
      scratchInstructions: scratchInstructions.trim(),
      panelShape,
      panelCount,
      backgroundColor,
      illustrationDataUrl,
      foilTexture,
      foilStyle,
      logoVariant,
      revealMessage: revealMessage.trim(),
      ...(isOwner
        ? {
            redeemCode: redeemCode.trim()
              ? redeemCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40)
              : '',
          }
        : {}),
      attribution: attribution.trim(),
      theme,
      font,
      aspectRatio,
      layout: {
        patternOverlay,
        accentStyle,
        textAlign,
        verticalAlign: 'center' as const,
        paddingScale: 'balanced' as const,
        fontScale: 1,
        backdropStrength,
      },
      ...(serverToken && (!editingCardId || editingCardCanManageVisibility)
        ? { visibility }
        : {}),
    };

    try {
      if (editingCardId) {
        const updated = await apiUpdateScratchCard(editingCardId, basePayload, {
          token: serverToken,
        });
        setCreatedRecord(updated);
        setSaveNotice('Changes saved · Your link and QR code remain unchanged.');
        setEditingCardId(null);
        setEditingCardCanManageVisibility(false);
        await refreshHistory();
      } else {
        const record = await apiCreateScratchCard(
          {
            ...basePayload,
            guestHours,
            visibility,
          },
          serverToken
        );
        setCreatedRecord(record);
        setSaveNotice(null);
        onCreditsUpdated?.();
        await refreshHistory();
        onPromptFeedback?.();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save scratch card right now.';
      setCreateError(msg);
      if (/credit|balance|limit|402|403|quota|storage/i.test(msg)) {
        onUpgradePlan?.('pro', { kind: 'credits', message: msg });
      }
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

  const getShareUrlForId = (id: string) =>
    typeof window === 'undefined'
      ? `/scratch/${encodeURIComponent(id)}`
      : `${window.location.origin}/scratch/${encodeURIComponent(id)}`;

  const handleCopyHistoryLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(getShareUrlForId(id));
      setCopiedHistoryId(id);
      window.setTimeout(() => {
        setCopiedHistoryId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      setCopiedHistoryId(null);
    }
  };

  const handleToggleHistoryQr = async (
    id: string,
    foilStyle?: ScratchFoilStyle,
    logoVariant?: LogoVariant
  ) => {
    if (expandedQrId === id) {
      setExpandedQrId(null);
      return;
    }
    setExpandedQrId(id);
    if (!historyQrUrls[id]) {
      try {
        const accentHex =
          FOIL_OPTIONS.find((opt) => opt.id === foilStyle)?.posterAccent || '#09090B';
        const dataUrl = await generateQrDataUrl(getShareUrlForId(id), {
          logoVariant: logoVariant || 'fan',
          accentHex,
        });
        setHistoryQrUrls((prev) => ({ ...prev, [id]: dataUrl }));
      } catch {
        // Ignore QR generation error
      }
    }
  };

  const handleDeleteHistoryCard = async (id: string) => {
    setDeletingId(id);
    setHistoryError(null);
    try {
      await apiDeleteScratchCard(id, { token: serverToken });
      if (createdRecord?.id === id) setCreatedRecord(null);
      if (editingCardId === id) setEditingCardId(null);
      await refreshHistory();
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Could not delete scratch card.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleScratchVisibilityChange = async (
    id: string,
    nextVisibility: CardVisibility
  ) => {
    if (!serverToken) return;
    setVisibilitySavingId(id);
    setHistoryError(null);
    try {
      const updated = await apiSetScratchCardVisibility(serverToken, id, nextVisibility);
      setHistoryEntries((entries) =>
        entries.map((entry) =>
          entry.scratchCard.id === id ? { ...entry, scratchCard: updated } : entry
        )
      );
      if (createdRecord?.id === id) setCreatedRecord(updated);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Could not update scratch card visibility.'
      );
    } finally {
      setVisibilitySavingId(null);
    }
  };

  const handleRenewHistoryCard = async (id: string) => {
    if (!serverToken) return;
    setRenewingId(id);
    setHistoryError(null);
    try {
      const result = await apiRenewScratchCard(
        serverToken,
        id,
        createIdempotencyKey('scr_rnw')
      );
      setHistoryEntries((entries) =>
        entries.map((entry) =>
          entry.scratchCard.id === id
            ? { ...entry, scratchCard: result.scratchCard, isExpired: false }
            : entry
        )
      );
      if (createdRecord?.id === id) setCreatedRecord(result.scratchCard);
      onCreditsUpdated?.();
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Could not renew scratch card.'
      );
    } finally {
      setRenewingId(null);
    }
  };

  const visibleThemes = useMemo(() => {
    if (surfaceFilter === 'all') {
      return Object.values(CARD_THEMES);
    }
    return SURFACE_GROUPS[surfaceFilter].map((id) => CARD_THEMES[id]);
  }, [surfaceFilter]);

  const activeFoilOption =
    FOIL_OPTIONS.find((opt) => opt.id === foilStyle) || FOIL_OPTIONS[0];
  const activeThemeMeta = CARD_THEMES[theme] || CARD_THEMES['midnight-dark'];
  const activeFontMeta = CARD_FONTS.find((f) => f.id === font) || CARD_FONTS[0];

  const viewerCardState: CardState | null = loadedCard
    ? buildScratchCardState({
        message: loadedCard.revealMessage,
        attribution: loadedCard.attribution,
        headerBadge: loadedCard.headerBadge,
        theme: loadedCard.theme,
        font: loadedCard.font,
        aspectRatio: loadedCard.aspectRatio,
        layout: loadedCard.layout,
      })
    : null;

  const studioPreviewCardState: CardState = buildScratchCardState({
    message: revealMessage,
    attribution,
    headerBadge,
    theme,
    font,
    aspectRatio,
    layout: {
      patternOverlay,
      accentStyle,
      textAlign,
      verticalAlign: 'center',
      paddingScale: 'balanced',
      fontScale: 1,
      backdropStrength,
    },
  });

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
                : !isSignedIn
                  ? 'This link is not available without a signed-in account. If it was shared with Close Friends, sign in with the approved account.'
                  : viewerError?.message || 'This scratch card link may be invalid or removed.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNavigateNewScratch}
                className="w-full sm:w-auto min-h-[42px] rounded-lg bg-[#09090B] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
              >
                Create a Scratch Card
              </button>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={isExpired ? onNavigateSignUp : onNavigateSignIn}
                  className="w-full sm:w-auto min-h-[42px] rounded-lg border border-zinc-200 bg-zinc-50 px-5 text-xs sm:text-sm font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer whitespace-nowrap"
                >
                  {isExpired ? 'Sign up to save longer' : 'Sign in to check access'}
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

    const activeFoilMeta =
      FOIL_OPTIONS.find((opt) => opt.id === loadedCard.foilStyle) || FOIL_OPTIONS[0];

    return (
      <section className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onNavigateNewScratch}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Create your own scratch card
            </button>

            <div className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              <BrandMark variant={loadedCard.logoVariant} size={14} />
              <span>{activeFoilMeta.label}</span>
              <span aria-hidden="true">·</span>
              <Clock className="h-3 w-3" />
              <span>{formatTimeRemaining(loadedCard.expiresAtMs, nowMs)}</span>
            </div>
          </div>

          {/* Centered Museum Reveal Pedestal */}
          <div className="relative overflow-hidden rounded-3xl border liquid-glass p-5 sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-3xl"
              style={{ backgroundColor: activeFoilMeta.posterAccent }}
            />
            <div className="relative z-10 mx-auto max-w-2xl">
              <ScratchCardCanvas
                card={viewerCardState}
                coverPrompt={loadedCard.coverPrompt}
                foilStyle={loadedCard.foilStyle}
                logoVariant={loadedCard.logoVariant}
                revealed={viewerRevealed}
                onReveal={handleViewerReveal}
              />
            </div>
          </div>

          {viewerRevealed && loadedCard.redeemCode && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-emerald-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-emerald-400">
                    <Gift className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-500">
                      Unlocked Credit Redeem Code
                    </div>
                    <div className="font-mono text-base sm:text-lg font-bold tracking-wider text-zinc-950 dark:text-white truncate">
                      {loadedCard.redeemCode}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(loadedCard.redeemCode!);
                      setCopiedRedeemCode(true);
                      window.setTimeout(() => setCopiedRedeemCode(false), 1600);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    {copiedRedeemCode ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedRedeemCode ? 'Copied Code' : 'Copy Code'}
                  </button>
                  {isSignedIn ? (
                    <button
                      type="button"
                      disabled={redeemingCode}
                      onClick={() => void handleViewerRedeemCode(loadedCard.redeemCode!)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                    >
                      {redeemingCode ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Gift className="h-3.5 w-3.5" />
                      )}
                      {redeemingCode ? 'Redeeming…' : 'Redeem Credits Now'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCreditsWithCode
                          ? onOpenCreditsWithCode(loadedCard.redeemCode!)
                          : onNavigateSignIn()
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      Sign in to Redeem
                    </button>
                  )}
                </div>
              </div>
              {redeemResult && (
                <div
                  role={redeemResult.kind === 'error' ? 'alert' : 'status'}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                    redeemResult.kind === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <span>{redeemResult.text}</span>
                  {onOpenCreditsWithCode && redeemResult.kind === 'success' && (
                    <button
                      type="button"
                      onClick={() => onOpenCreditsWithCode(loadedCard.redeemCode!)}
                      className="underline underline-offset-2 font-semibold cursor-pointer whitespace-nowrap"
                    >
                      View Credit Wallet
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Clean Share & Export Section */}
          <div className="border-t border-zinc-200 pt-5 dark:border-[#27272A] space-y-5">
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
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>

                {loadedCard.visibility === 'public' && (
                  <button
                    type="button"
                    onClick={() =>
                      setEmbedTarget({
                        id: loadedCard.id,
                        title: loadedCard.coverPrompt || 'Scratch Card',
                      })
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Embed
                  </button>
                )}

                {viewerRevealed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setFullScreenOpen(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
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
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPng ? 'Exporting…' : 'Save Card PNG'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {qrDataUrl && (
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl border liquid-glass p-4">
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
                    {loadedCard.visibility === 'public'
                      ? 'Anyone scanning this code can open this scratch card without signing in.'
                      : 'This link only opens for the card owner or people approved to view its visibility.'}
                  </p>
                  <div className="mt-2.5 flex flex-wrap justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadQrPng}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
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
                            foilStyle: loadedCard.foilStyle,
                            isGuest: loadedCard.isGuest,
                            expiresAtMs: loadedCard.expiresAtMs,
                          });
                        } finally {
                          setDownloadingPoster(false);
                        }
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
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
        <EmbedCodeModal
          open={Boolean(embedTarget)}
          onClose={() => setEmbedTarget(null)}
          embedType="scratch"
          cardId={embedTarget?.id || ''}
          title={embedTarget?.title}
        />
      </section>
    );
  }

  // --- MODE B: CREATOR STUDIO & HISTORY (/scratch) ---
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-12">
      <div className="mb-7 flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-[#27272A]">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span>Interactive Reveal Studio</span>
            <span aria-hidden="true">·</span>
            <span>6 Metallic Foils</span>
            <span aria-hidden="true">·</span>
            <span>16 Editorial Surfaces</span>
          </div>
          <h1
            className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Scratch Card Studio
          </h1>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
            Craft tactile foil reveal cards with curated backdrops, centered editorial typography, and embossed logo seals. Share via link or QR code, and revisit or edit any card in history.
          </p>
        </div>

        <div className="flex flex-col items-start lg:items-end gap-3">
          <div
            role="tablist"
            aria-label="Scratch Studio Views"
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'designer'}
              onClick={() => setStudioTab('designer')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                studioTab === 'designer'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#09090B] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Studio Designer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'history'}
              onClick={() => {
                setStudioTab('history');
                void refreshHistory();
              }}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                studioTab === 'history'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#09090B] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Card History
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                ({historyEntries.length})
              </span>
            </button>
          </div>

          {!isSignedIn ? (
            <div className="text-xs text-zinc-600 dark:text-zinc-400 lg:text-right">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-200">
                <Clock className="h-3.5 w-3.5" />
                Guest cards expire in up to 24h · Free to create &amp; scratch
              </span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="font-semibold underline underline-offset-2 text-zinc-950 dark:text-white cursor-pointer"
              >
                Sign in for saved retention
              </button>
            </div>
          ) : (
            <div className="text-xs text-zinc-600 dark:text-zinc-400 lg:text-right">
              <span>
                {unlimitedCreditsEnabled
                  ? 'Unlimited credits active'
                  : plan === 'pro' || plan === 'business'
                    ? `${plan === 'business' ? 'Business' : 'Pro'}: 0 credits to save & renew · Recipients scratch free`
                    : `Free plan: ${createCardCost} cr per save/renewal · Edits, shares & recipient reveals free${typeof creditBalance === 'number' ? ` · Balance: ${creditBalance} cr` : ''}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {studioTab === 'history' ? (
        /* --- CARD HISTORY TAB --- */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-zinc-950 dark:text-white">
                Scratch Card History
              </h2>
              <p className="text-xs text-zinc-500">
                {isSignedIn
                  ? 'Check share links, open QR posters, or edit your saved scratch cards while keeping the exact same URL.'
                  : 'Showing guest scratch cards created in this browser session. Check links, download QR codes, or edit active cards.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshHistory()}
                disabled={historyLoading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingCardId(null);
                  setStudioTab('designer');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                New Scratch Card
              </button>
            </div>
          </div>

          {historyError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {historyError}
            </p>
          )}

          {historyLoading && historyEntries.length === 0 ? (
            <div className="flex min-h-[220px] items-center justify-center gap-2 rounded-2xl border liquid-glass text-sm text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your scratch cards…
            </div>
          ) : historyEntries.length === 0 ? (
            <div className="rounded-2xl border liquid-glass px-6 py-14 text-center">
              <History className="mx-auto mb-3 h-7 w-7 text-zinc-400" />
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                No scratch cards in history yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500">
                Create a scratch card in the Studio Designer to generate a shareable link and QR code—every card appears here so you can check links or edit it later.
              </p>
              <button
                type="button"
                onClick={() => setStudioTab('designer')}
                className="mt-5 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#09090B] px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Create Your First Scratch Card
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {historyEntries.map((entry) => {
                const card = entry.scratchCard;
                const foilMeta =
                  FOIL_OPTIONS.find((opt) => opt.id === card.foilStyle) || FOIL_OPTIONS[0];
                const surfaceMeta =
                  CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
                const shareUrl = getShareUrlForId(card.id);
                const isQrOpen = expandedQrId === card.id;
                const isCopied = copiedHistoryId === card.id;
                const isDeleting = deletingId === card.id;
                const isExpired =
                  entry.isExpired ||
                  (card.expiresAtMs !== null && nowMs >= card.expiresAtMs);

                return (
                  <article
                    key={card.id}
                    className="rounded-2xl border liquid-glass p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        {/* Dual Foil + Surface Swatch */}
                        <div className="relative flex h-16 w-16 shrink-0 flex-col overflow-hidden rounded-xl border border-zinc-200 dark:border-[#27272A]">
                          <div className={`h-1/2 w-full bg-gradient-to-r ${foilMeta.swatchClass}`} />
                          <div className={`h-1/2 w-full ${surfaceMeta.swatchClass}`} />
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-white/60 bg-zinc-950/75 text-white backdrop-blur-sm">
                              <BrandMark variant={card.logoVariant} size={14} className="!text-white" />
                            </div>
                          </div>
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h3 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                              {card.coverPrompt}
                            </h3>
                            {card.headerBadge && (
                              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                                {card.headerBadge}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                            <span>{foilMeta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span>{surfaceMeta.shortName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {card.scratchedCount}{' '}
                              {card.scratchedCount === 1 ? 'unlock' : 'unlocks'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                isExpired
                                  ? 'font-medium text-red-600 dark:text-red-400'
                                  : 'font-medium text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {isExpired
                                ? 'Expired'
                                : formatTimeRemaining(card.expiresAtMs, nowMs)}
                            </span>
                          </div>

                          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 pt-0.5">
                            “{card.revealMessage}”
                            {card.attribution ? ` — ${card.attribution}` : ''}
                          </p>
                        </div>
                      </div>

                          {entry.canManageVisibility && !isExpired && (
                            <label className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                              Visibility
                              <select
                                aria-label={`Visibility for ${card.coverPrompt}`}
                                value={card.visibility || 'public'}
                                disabled={visibilitySavingId === card.id}
                                onChange={(event) =>
                                  void handleScratchVisibilityChange(
                                    card.id,
                                    event.target.value as CardVisibility
                                  )
                                }
                                className="min-h-[34px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 disabled:opacity-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                              >
                                <option value="private">Private</option>
                                <option value="public">Public</option>
                                <option value="close_friends">Close Friends</option>
                                <option value="early_access">Early Access</option>
                              </select>
                            </label>
                          )}

                          {/* Primary Card History Actions */}

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleHistoryQr(
                              card.id,
                              card.foilStyle,
                              card.logoVariant
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          {isQrOpen ? 'Hide QR' : 'QR Code'}
                        </button>

                        {card.visibility === 'public' && !isExpired && (
                          <button
                            type="button"
                            onClick={() =>
                              setEmbedTarget({
                                id: card.id,
                                title: card.coverPrompt || 'Scratch Card',
                              })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                          >
                            <Code2 className="h-3.5 w-3.5" />
                            Embed
                          </button>
                        )}

                        {entry.canEdit && (
                          <button
                            type="button"
                            disabled={isExpired}
                            onClick={() =>
                              startEditingRecord(card, entry.canManageVisibility)
                            }
                            title={
                              isExpired
                                ? 'Expired scratch cards cannot be edited'
                                : 'Edit card message, foil, or design (keeps same link)'
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-45 disabled:cursor-not-allowed dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}

                        {entry.canEdit &&
                          !card.isGuest &&
                          serverToken &&
                          card.expiresAtMs !== null && (
                            <button
                              type="button"
                              disabled={renewingId === card.id}
                              onClick={() => void handleRenewHistoryCard(card.id)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {renewingId === card.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Clock className="h-3.5 w-3.5" />
                              )}
                              Renew +30d ({unlimitedCreditsEnabled || renewCardCost === 0 ? '0 cr' : `${renewCardCost} cr`})
                            </button>
                          )}

                        {entry.canEdit && (
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteHistoryCard(card.id)}
                            aria-label={`Delete ${card.coverPrompt}`}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 hover:border-red-200 hover:text-red-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:text-red-400 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isDeleting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Check / Copy Direct Link Row */}
                    <div className="flex flex-col sm:flex-row gap-2 border-t border-zinc-100 pt-3.5 dark:border-[#27272A]">
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        aria-label={`Share link for ${card.coverPrompt}`}
                        className="flex-1 min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyHistoryLink(card.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {isCopied ? 'Copied' : 'Copy Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenScratchCard(card.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </button>
                      </div>
                    </div>

                    {/* Expandable QR Code & Poster Export Drawer */}
                    {isQrOpen && (
                      <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
                        {historyQrUrls[card.id] ? (
                          <img
                            src={historyQrUrls[card.id]}
                            alt={`QR code for ${card.coverPrompt}`}
                            className="h-24 w-24 rounded-lg border border-zinc-200 bg-white p-1 dark:border-[#27272A]"
                          />
                        ) : (
                          <div className="flex h-24 w-24 items-center justify-center rounded-lg border border-zinc-200 bg-white dark:border-[#27272A]">
                            <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                          </div>
                        )}
                        <div className="flex-1 text-center sm:text-left space-y-2">
                          <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                            QR Code for this Scratch Card
                          </div>
                          <p className="text-xs text-zinc-500">
                            Editing the card later updates the experience behind this same QR code automatically.
                          </p>
                          <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                            <button
                              type="button"
                              disabled={!historyQrUrls[card.id]}
                              onClick={() => {
                                const url = historyQrUrls[card.id];
                                if (!url) return;
                                const a = document.createElement('a');
                                a.download = `logtocard-qr-${card.id}.png`;
                                a.href = url;
                                a.click();
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download QR PNG
                            </button>
                            <button
                              type="button"
                              disabled={downloadingHistoryPosterId === card.id}
                              onClick={async () => {
                                setDownloadingHistoryPosterId(card.id);
                                try {
                                  await exportScratchQrPosterPng({
                                    url: shareUrl,
                                    coverPrompt: card.coverPrompt,
                                    logoVariant: card.logoVariant,
                                    foilStyle: card.foilStyle,
                                    isGuest: card.isGuest,
                                    expiresAtMs: card.expiresAtMs,
                                  });
                                } finally {
                                  setDownloadingHistoryPosterId(null);
                                }
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {downloadingHistoryPosterId === card.id
                                ? 'Rendering…'
                                : 'QR Poster PNG'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* --- STUDIO DESIGNER TAB --- */
        <div className="space-y-6">
          {/* Mobile & Tablet View Toggle: Edit card | Preview (matches lg:flex studio layout) */}
          <div
            className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 lg:hidden dark:border-white/10"
            role="group"
            aria-label="Scratch Studio mobile view"
          >
            <button
              type="button"
              aria-pressed={mobileDesignerMode === 'edit'}
              onClick={() => setMobileDesignerMode('edit')}
              className={`min-h-10 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
                mobileDesignerMode === 'edit'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500'
              }`}
            >
              Edit card
            </button>
            <button
              type="button"
              aria-pressed={mobileDesignerMode === 'preview'}
              onClick={() => setMobileDesignerMode('preview')}
              className={`min-h-10 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
                mobileDesignerMode === 'preview'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500'
              }`}
            >
              Preview
            </button>
          </div>

          {/* Studio Workspace Surface: Split 12-Column Layout */}
          <div className="overflow-hidden rounded-2xl border liquid-glass">
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200/80 dark:divide-white/10 items-stretch">
              {/* Primary Artboard / Interactive Foil Stage (7 Columns) */}
              <div
                className={`lg:col-span-7 min-w-0 flex flex-col justify-between bg-zinc-50/45 dark:bg-black/25 ${
                  mobileDesignerMode === 'edit' ? 'hidden lg:flex' : 'flex'
                }`}
              >
                {/* Stage Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 dark:border-white/10 liquid-glass-subtle px-3.5 sm:px-6 py-2.5 sm:py-3">
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 min-w-0 truncate">
                    <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                      Interactive Foil Preview
                    </span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span className="font-mono tabular-nums">{aspectRatio}</span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span>{activeFoilOption.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTestRevealed((prev) => !prev)}
                      className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {testRevealed ? 'Reset Foil' : 'Scratch Reveal'}
                    </button>
                  </div>
                </div>

                {/* Signature Presets & Kontyra Holiday Edition Bar */}
                <div className="border-b border-zinc-200/70 dark:border-white/10 px-3.5 sm:px-6 py-2 bg-white/40 dark:bg-black/10 space-y-1.5">
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 shrink-0">
                      Presets:
                    </span>
                    {SCRATCH_PRESETS.filter((p) => !p.id.startsWith('kontyra-')).map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-zinc-950 text-white shadow-sm dark:bg-white dark:text-zinc-950'
                              : 'bg-zinc-100/80 text-zinc-600 hover:text-zinc-950 dark:bg-zinc-800/60 dark:text-zinc-300 dark:hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 shrink-0">
                      <Sparkles className="h-3 w-3" />
                      Kontyra Holiday:
                    </span>
                    {SCRATCH_PRESETS.filter((p) => p.id.startsWith('kontyra-')).map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-emerald-950 text-emerald-50 shadow-sm dark:bg-emerald-400 dark:text-zinc-950'
                              : 'bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:hover:bg-emerald-400/20'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Canvas Center Stage */}
                <div className="relative flex flex-1 items-center justify-center p-4 sm:p-8 min-h-[360px] sm:min-h-[460px] overflow-hidden">
                  {/* Subtle metallic spotlight behind test card */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-3xl transition-colors duration-300"
                    style={{ backgroundColor: activeFoilOption.posterAccent }}
                  />

                  <div className="relative z-10 w-full max-w-sm sm:max-w-md flex flex-col items-center">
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
                    <p className="mt-3 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                      Rub across the metallic surface above to simulate recipient scratch reveal
                    </p>
                  </div>
                </div>

                {/* Stage Bottom Metadata Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 dark:border-white/10 liquid-glass-subtle px-3.5 sm:px-6 py-2.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  <div className="flex items-center gap-2">
                    <span>{activeFoilOption.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeThemeMeta.shortName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeFontMeta.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span>Logo: {LOGO_VARIANTS.find((l) => l.id === logoVariant)?.name || 'Default'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{aspectRatio}</span>
                  </div>
                </div>
              </div>

              {/* Secondary Inspector Console (5 Columns) */}
              <div
                className={`lg:col-span-5 min-w-0 flex flex-col bg-white/70 dark:bg-[#121215]/80 ${
                  mobileDesignerMode === 'preview' ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <form onSubmit={(e) => void handleSubmitScratch(e)} className="flex flex-col divide-y divide-zinc-200/80 dark:divide-white/10">
                  {/* Editing Existing Card Banner */}
                  {editingCardId && (
                    <div className="flex items-center justify-between gap-3 bg-amber-50/80 px-4 py-3 text-xs dark:bg-amber-950/20">
                      <div className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong className="font-semibold">Editing existing scratch card</strong>
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {' · '}
                            Your share link and QR code stay identical.
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer whitespace-nowrap"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Section 1: Content & Copywriting */}
                  <div className="p-4 sm:p-5 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">Card title</label>
                        <input
                          type="text"
                          maxLength={80}
                          value={cardTitle}
                          onChange={(e) => setCardTitle(e.target.value)}
                          placeholder="A little surprise for you"
                          className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                          Foil Cover Prompt
                        </label>
                        <input
                          type="text"
                          maxLength={90}
                          value={coverPrompt}
                          onChange={(e) => {
                            setActivePresetId('');
                            setCoverPrompt(e.target.value);
                          }}
                          placeholder="Scratch to unlock your surprise"
                          className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                        Reveal Header Stamp
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={headerBadge}
                        onChange={(e) => {
                          setActivePresetId('');
                          setHeaderBadge(e.target.value);
                        }}
                        placeholder="PRIVATE INVITATION (optional)"
                        className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                        Hidden Message (Revealed Under Foil)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={600}
                        value={revealMessage}
                        onChange={(e) => {
                          setActivePresetId('');
                          setRevealMessage(e.target.value);
                        }}
                        placeholder="Write the message or note they uncover after scratching..."
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                      />
                    </div>

                    {isOwner && redeemCode && (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-zinc-500">
                            Admin Redeem Code Drop
                          </div>
                          <div className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-950 dark:text-white truncate">
                            {redeemCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRedeemCode('')}
                          className="shrink-0 rounded-md border border-zinc-200 px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                        >
                          Detach
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Section 2: Card Customization */}
                  <div className="p-4 sm:p-5">
                    <button
                      type="button"
                      onClick={() => setCustomOpen((prev) => !prev)}
                      aria-expanded={customOpen}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Card customization
                        </span>
                        {!customOpen && (
                          <span className="text-[11px] text-zinc-500 truncate capitalize">
                            · {panelShape} · {panelCount} panel{panelCount > 1 ? 's' : ''} · {foilTexture}
                          </span>
                        )}
                      </div>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 shrink-0 ${
                          customOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {customOpen && (
                      <div className="mt-3 space-y-3">
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Scratch instructions
                          <input
                            value={scratchInstructions}
                            maxLength={120}
                            onChange={(e) => setScratchInstructions(e.target.value)}
                            placeholder="Scratch to reveal your surprise"
                            className="mt-1 w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-normal text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Panel shape
                            <select
                              value={panelShape}
                              onChange={(e) => setPanelShape(e.target.value as ScratchPanelShape)}
                              className="mt-1 w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-normal text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                            >
                              <option value="rounded">Rounded</option>
                              <option value="circle">Circle</option>
                              <option value="ticket">Ticket</option>
                            </select>
                          </label>
                          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Scratch panels
                            <select
                              value={panelCount}
                              onChange={(e) => setPanelCount(Number(e.target.value))}
                              className="mt-1 w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-normal text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                            >
                              <option value={1}>1 panel</option>
                              <option value={2}>2 panels</option>
                              <option value={3}>3 panels</option>
                            </select>
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Background color
                            <input
                              type="color"
                              value={backgroundColor}
                              onChange={(e) => setBackgroundColor(e.target.value)}
                              className="mt-1 block h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-[#27272A] dark:bg-[#09090B]"
                            />
                          </label>
                          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Foil texture
                            <select
                              value={foilTexture}
                              onChange={(e) => setFoilTexture(e.target.value)}
                              className="mt-1 w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-normal text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                            >
                              <option value="brushed">Brushed</option>
                              <option value="smooth">Smooth</option>
                              <option value="sparkle">Sparkle</option>
                              <option value="rainbow">Rainbow</option>
                              <option value="custom">Custom</option>
                            </select>
                          </label>
                        </div>
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Upload an illustration <span className="font-normal text-zinc-500">(PNG, JPEG or WebP; under 24 KB)</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (file.size > 24 * 1024) {
                                setCreateError('Please choose an image under 24 KB.');
                                e.currentTarget.value = '';
                                return;
                              }
                              const reader = new FileReader();
                              reader.onload = () => setIllustrationDataUrl(typeof reader.result === 'string' ? reader.result : '');
                              reader.readAsDataURL(file);
                            }}
                            className="mt-1 block w-full text-xs text-zinc-600 file:mr-2.5 file:rounded-md file:border-0 file:bg-zinc-100 file:px-2.5 file:py-1.5 file:font-medium dark:text-zinc-300 dark:file:bg-zinc-800"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Signature & Visibility */}
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                          Signature / Handle
                        </label>
                        <input
                          type="text"
                          maxLength={64}
                          value={attribution}
                          onChange={(e) => setAttribution(e.target.value)}
                          placeholder="@kontyra or Your Name"
                          className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                        />
                      </div>

                      {!isSignedIn && !editingCardId ? (
                        <div>
                          <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                            Guest Expiry Window
                          </label>
                          <select
                            value={guestHours}
                            onChange={(e) => setGuestHours(Number(e.target.value))}
                            className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                          >
                            <option value={1}>Expires in 1 hour</option>
                            <option value={6}>Expires in 6 hours</option>
                            <option value={12}>Expires in 12 hours</option>
                            <option value={24}>Expires in 24 hours (Max)</option>
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                            Aspect Ratio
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
                      )}
                    </div>

                    {isSignedIn && (!editingCardId || editingCardCanManageVisibility) && (
                      <div>
                        <label
                          htmlFor="scratch-card-visibility"
                          className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1"
                        >
                          Who can view this card?
                        </label>
                        <select
                          id="scratch-card-visibility"
                          value={visibility}
                          onChange={(event) => setVisibility(event.target.value as CardVisibility)}
                          className="w-full min-h-[38px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                        >
                          <option value="private">Private</option>
                          <option value="public">Anyone with the link</option>
                          <option value="close_friends">Close Friends</option>
                          <option value="early_access">Early Access for Close Friends</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Section 4: Embossed Seal Marks & Typography */}
                  <div className="p-4 sm:p-5">
                    <button
                      type="button"
                      onClick={() => setSealOpen((prev) => !prev)}
                      aria-expanded={sealOpen}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Embossed Seal Mark
                        </span>
                        {!sealOpen && (
                          <span className="text-[11px] text-zinc-500 truncate">
                            · {LOGO_VARIANTS.find((l) => l.id === logoVariant)?.name || 'Default'} · {activeFontMeta.label}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-zinc-500 hidden sm:inline">Seal &amp; font</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                            sealOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {sealOpen && (
                      <div className="mt-3 space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {LOGO_VARIANTS.map((item) => {
                            const active = logoVariant === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setLogoVariant(item.id)}
                                aria-pressed={active}
                                className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-colors cursor-pointer ${
                                  active
                                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800'
                                }`}
                              >
                                <BrandMark
                                  variant={item.id}
                                  size={18}
                                  className={active ? '!text-white dark:!text-[#09090B]' : ''}
                                />
                                <span className="text-[10px] font-semibold">{item.name}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className={`grid grid-cols-1 ${!isSignedIn && !editingCardId ? 'sm:grid-cols-2' : ''} gap-3 pt-1`}>
                          <div>
                            <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                              Typography Voice
                            </label>
                            <select
                              value={font}
                              onChange={(e) => setFont(e.target.value as CardFontId)}
                              className="w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                            >
                              {Object.values(CARD_FONTS).map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {!isSignedIn && !editingCardId && (
                            <div>
                              <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                                Aspect Ratio
                              </label>
                              <select
                                value={aspectRatio}
                                onChange={(e) => setAspectRatio(e.target.value as CardAspectRatio)}
                                className="w-full min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                              >
                                <option value="1:1">1:1 Square</option>
                                <option value="4:5">4:5 Portrait</option>
                                <option value="16:9">16:9 Landscape</option>
                                <option value="9:16">9:16 Story</option>
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 5: Scratch Foil Finishes */}
                  <div className="p-4 sm:p-5">
                    <button
                      type="button"
                      onClick={() => setFoilOpen((prev) => !prev)}
                      aria-expanded={foilOpen}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Scratch Foil Finish
                        </span>
                        {!foilOpen && (
                          <span className="text-[11px] text-zinc-500 truncate">
                            · {activeFoilOption.label}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-zinc-500">6 styles</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                            foilOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {foilOpen && (
                      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {FOIL_OPTIONS.map((opt) => {
                          const active = foilStyle === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setActivePresetId('');
                                setFoilStyle(opt.id);
                              }}
                              aria-pressed={active}
                              className={`flex flex-col items-start gap-1 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                                active
                                  ? 'border-zinc-950 bg-zinc-50 dark:border-white dark:bg-zinc-900'
                                  : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:bg-zinc-900/60'
                              }`}
                            >
                              <span
                                className={`h-3.5 w-full rounded-md bg-gradient-to-r ${opt.swatchClass} border border-black/10`}
                              />
                              <div>
                                <div className="text-[11px] font-semibold text-zinc-950 dark:text-white leading-tight">
                                  {opt.label}
                                </div>
                                <div className="text-[9px] text-zinc-500">{opt.finishNote}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section 6: Revealed Background Surface */}
                  <div className="p-4 sm:p-5">
                    <button
                      type="button"
                      onClick={() => setSurfaceOpen((prev) => !prev)}
                      aria-expanded={surfaceOpen}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Revealed Background Surface
                        </span>
                        {!surfaceOpen && (
                          <span className="text-[11px] text-zinc-500 truncate">
                            · {activeThemeMeta.shortName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-zinc-500">{Object.keys(CARD_THEMES).length} presets</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                            surfaceOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {surfaceOpen && (
                      <div className="mt-3 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-[#09090B]">
                          {SURFACE_FILTERS.map((cat) => {
                            const active = surfaceFilter === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setSurfaceFilter(cat.id)}
                                className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                                }`}
                              >
                                {cat.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-[170px] overflow-y-auto pr-0.5">
                          {visibleThemes.map((t) => {
                            const active = theme === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setActivePresetId('');
                                  setTheme(t.id);
                                }}
                                aria-pressed={active}
                                title={t.description}
                                className={`flex flex-col items-start gap-1 rounded-xl border p-1.5 text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'border-zinc-950 bg-zinc-50 dark:border-white dark:bg-zinc-900'
                                    : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:bg-zinc-900/60'
                                }`}
                              >
                                <span className={`h-6 w-full rounded-md ${t.swatchClass}`} />
                                <span className="w-full truncate text-[10px] font-medium text-zinc-900 dark:text-zinc-100">
                                  {t.shortName}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 7: Backdrop Texture & Surface Framing */}
                  <div className="p-4 sm:p-5 space-y-3">
                    <button
                      type="button"
                      onClick={() => setBackdropOpen((prev) => !prev)}
                      aria-expanded={backdropOpen}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Backdrop Texture
                        </span>
                        {!backdropOpen && (
                          <span className="text-[11px] text-zinc-500 truncate capitalize">
                            · {patternOverlay === 'none' ? 'Clean' : patternOverlay === 'sparkles' ? 'Glow' : patternOverlay === 'snow' ? 'Drift' : 'Grid'} · {accentStyle}
                          </span>
                        )}
                      </div>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 shrink-0 ${
                          backdropOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {backdropOpen && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Backdrop Texture
                        </span>
                        <div className="grid grid-cols-4 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                          {(
                            [
                              { id: 'none', label: 'Clean' },
                              { id: 'sparkles', label: 'Glow' },
                              { id: 'grid', label: 'Grid' },
                              { id: 'snow', label: 'Drift' },
                            ] as const
                          ).map((pat) => (
                            <button
                              key={pat.id}
                              type="button"
                              onClick={() => setPatternOverlay(pat.id)}
                              className={`rounded-md py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                patternOverlay === pat.id
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                              }`}
                            >
                              {pat.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Card Framing
                        </span>
                        <div className="grid grid-cols-4 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                          {(
                            [
                              { id: 'frame', label: 'Frame' },
                              { id: 'bar', label: 'Bar' },
                              { id: 'quotes', label: 'Quote' },
                              { id: 'none', label: 'None' },
                            ] as const
                          ).map((acc) => (
                            <button
                              key={acc.id}
                              type="button"
                              onClick={() => setAccentStyle(acc.id)}
                              className={`rounded-md py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                accentStyle === acc.id
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                              }`}
                            >
                              {acc.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Typography Alignment
                        </span>
                        <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                          {(['center', 'left'] as const).map((align) => (
                            <button
                              key={align}
                              type="button"
                              onClick={() => setTextAlign(align)}
                              className={`rounded-md py-1 text-[10px] font-medium capitalize transition-colors cursor-pointer ${
                                textAlign === align
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                              }`}
                            >
                              {align}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Ambient Spotlight
                        </span>
                        <div className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                          {(
                            [
                              { val: 0, label: 'Flat' },
                              { val: 50, label: 'Soft' },
                              { val: 90, label: 'Rich' },
                            ] as const
                          ).map((glow) => (
                            <button
                              key={glow.val}
                              type="button"
                              onClick={() => setBackdropStrength(glow.val)}
                              className={`rounded-md py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                backdropStrength === glow.val
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                              }`}
                            >
                              {glow.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    )}
                  </div>

                  {/* Section 8: Submit & Action Bar */}
                  <div className="p-4 sm:p-5 space-y-3 bg-zinc-50/50 dark:bg-[#09090B]/40">
                    {createError && (
                      <p role="alert" className="text-center text-xs font-medium text-red-600 dark:text-red-400">
                        {createError}
                      </p>
                    )}

                    {saveNotice && (
                      <p className="text-center text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {saveNotice}
                      </p>
                    )}

                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <button
                        type="submit"
                        disabled={creating}
                        className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#09090B] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                      >
                        {creating ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {editingCardId ? 'Saving Changes…' : 'Generating Link & QR Code…'}
                          </>
                        ) : editingCardId ? (
                          <>
                            <Check className="h-4 w-4" />
                            Save Changes (Keep Same Link &amp; QR)
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4" />
                            {isSignedIn
                              ? unlimitedCreditsEnabled || createCardCost === 0
                                ? `Save Scratch Card (0 cr · ${plan === 'business' ? 'Business' : 'Pro'})`
                                : `Save Scratch Card (${createCardCost} cr)`
                              : 'Create Scratch Card (Free 24h)'}
                          </>
                        )}
                      </button>

                      {editingCardId && (
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>


          {/* 2 Access Channels: Direct Link + Scannable QR Code */}
          {createdRecord && (
            <div className="mx-auto max-w-3xl rounded-2xl border border-zinc-300 bg-white p-5 sm:p-6 shadow-sm dark:border-zinc-700 dark:bg-[#121215] space-y-5">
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300">
                    <Clock className="h-3 w-3" />
                    {formatTimeRemaining(createdRecord.expiresAtMs, nowMs)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
          startEditingRecord(
            createdRecord,
            Boolean(serverToken && createdRecord.ownerId)
          )
        }
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStudioTab('history');
                      void refreshHistory();
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    <History className="h-3 w-3" />
                    History
                  </button>
                </div>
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
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy Link'}
                    </button>
                    {createdRecord.visibility === 'public' && (
                      <button
                        type="button"
                        onClick={() =>
                          setEmbedTarget({
                            id: createdRecord.id,
                            title: createdRecord.coverPrompt || 'Scratch Card',
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Embed
                      </button>
                    )}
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
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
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
                              foilStyle: createdRecord.foilStyle,
                              isGuest: createdRecord.isGuest,
                              expiresAtMs: createdRecord.expiresAtMs,
                            });
                          } finally {
                            setDownloadingPoster(false);
                          }
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60 whitespace-nowrap"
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
      )}

      <EmbedCodeModal
        open={Boolean(embedTarget)}
        onClose={() => setEmbedTarget(null)}
        embedType="scratch"
        cardId={embedTarget?.id || ''}
        title={embedTarget?.title}
      />
    </section>
  );
};
