import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppSelect } from './AppSelect';
import { VerifiedBadge } from './VerifiedBadge';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Gift,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  LockKeyhole,
  Megaphone,
  QrCode,
  Quote,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
  UploadCloud,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  apiGetBackgrounds,
  apiPublishTemplate,
  apiUploadCardAsset,
} from '../services/cardRepository';
import {
  BackgroundLibraryItem,
  BrandKitConfig,
  CARD_FONTS,
  CARD_TEMPLATES,
  CARD_THEME_LIST,
  CardAccentStyle,
  CardAspectRatio,
  CardCollectionId,
  CardImageLayer,
  CardFontId,
  CardMode,
  CardOwnerBadge,
  CardPaddingScale,
  CardPatternOverlay,
  CardState,
  CardTemplate,
  CardTextAlign,
  CardThemeId,
  CARD_MAX_CANVAS_AREA_PX,
  CARD_MAX_CANVAS_SIDE_PX,
  CardVerticalAlign,
  getCardExportDimensions,
  getQuoteOfTheDay,
  resolveCardLayout,
  TeamMemberRole,
  TeamWorkspace,
} from '../types/card';
import {
  CustomUploadedFont,
  getStoredCustomFonts,
  registerAllStoredCustomFonts,
  removeCustomFont,
  uploadCustomFontFile,
} from '../utils/customFonts';
import {
  CardExportFormat,
  copyCardImageToClipboard,
  exportCardToImage,
} from '../utils/exportCardPng';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import { createIdempotencyKey } from '../services/creditsApi';
import { CardPreview } from './CardPreview';
import { CardImageLayersPanel } from './CardImageLayersPanel';
import { MOTION_BASE, MOTION_FAST } from './MotionPrimitives';
import { ShapeElementsPanel } from './ShapeElementsPanel';
import { TextLayersPanel } from './TextLayersPanel';
import { CarouselBuilderModal } from './CarouselBuilderModal';
import { DraftQueueModal } from './DraftQueueModal';
import { LinkImportModal } from './LinkImportModal';
import { REBALANCE_PRESETS, analyzeCardReadability } from '../utils/smartLayout';
import { PlanTier } from './PricingSection';

interface HeroPlaygroundProps {
  accessReady: boolean;
  card: CardState;
  onChange: (next: Partial<CardState>) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  userLabel: string | null;
  ownerBadge?: CardOwnerBadge;
  plan: PlanTier;
  customWatermark?: string;
  brandKit?: BrandKitConfig;
  serverToken?: string | null;
  getMediaToken: () => Promise<string | null>;
  editingCardId?: string | null;
  teams?: TeamWorkspace[];
  activeTeamId?: string | null;
  activeTeamRole?: TeamMemberRole | null;
  onChangeActiveTeam?: (teamId: string | null) => void;
  onCancelEdit?: () => void;
  onNavigateSignIn: () => void;
  onNavigateAccount: () => void;
  onNavigateCredits: () => void;
  onPromptFeedback: () => void;
  onRequestPro: () => void;
  onNavigateMarketplace?: () => void;
  onSaveCard: (options?: { saveAsNew?: boolean; idempotencyKey?: string }) => Promise<void>;
  creditBalance?: number | null;
  unlimitedCreditsEnabled?: boolean;
  createCardCost?: number;
}

const SAMPLE_THOUGHTS = [
  'Running a milestone beats jogging a few steps',
  'Good software feels quiet. Great software disappears into your rhythm.',
  'Wishing builders and friends a calm, joyful holiday season and bright momentum in the new year.',
  'Write for the builder reading your changelog six months from today.',
];

export const HeroPlayground: React.FC<HeroPlaygroundProps> = ({
  accessReady,
  card,
  onChange,
  inputRef,
  userLabel,
  ownerBadge,
  plan,
  customWatermark,
  brandKit,
  serverToken,
  getMediaToken,
  editingCardId,
  teams = [],
  activeTeamId,
  activeTeamRole = null,
  onChangeActiveTeam,
  onCancelEdit,
  onNavigateSignIn,
  onNavigateAccount,
  onNavigateCredits,
  onPromptFeedback,
  onRequestPro,
  onNavigateMarketplace,
  onSaveCard,
  creditBalance = null,
  unlimitedCreditsEnabled = false,
  createCardCost = 2,
}) => {
  const isPro = plan === 'pro' || plan === 'business';
  const isViewer = Boolean(activeTeamId && activeTeamRole === 'viewer');
  const isCreditBlocked =
    !unlimitedCreditsEnabled &&
    typeof creditBalance === 'number' &&
    creditBalance < createCardCost;
  const layout = resolveCardLayout(card.layout);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const bgImageInputRef = useRef<HTMLInputElement | null>(null);
  const logoImageInputRef = useRef<HTMLInputElement | null>(null);
  const authorAvatarInputRef = useRef<HTMLInputElement | null>(null);

  const [pulseKey, setPulseKey] = useState(0);
  const [mobileWorkspaceMode, setMobileWorkspaceMode] = useState<'edit' | 'preview'>('edit');
  const [libraryBackgrounds, setLibraryBackgrounds] = useState<BackgroundLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState('All categories');
  const loadBackgroundLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setLibraryError('');
    try {
      setLibraryBackgrounds(await apiGetBackgrounds());
      setLibraryLoaded(true);
    } catch (error) {
      setLibraryError(error instanceof Error ? error.message : 'Could not load shared backgrounds.');
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const libraryCategories = useMemo(
    () => Array.from(new Set(libraryBackgrounds.map((background) => background.category))).sort((a, b) => a.localeCompare(b)),
    [libraryBackgrounds]
  );
  const visibleLibraryBackgrounds = libraryCategory === 'All categories'
    ? libraryBackgrounds
    : libraryBackgrounds.filter((background) => background.category === libraryCategory);
  const [justCarded, setJustCarded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [exportedFormat, setExportedFormat] = useState<CardExportFormat>('png');
  const [exportFormat, setExportFormat] = useState<CardExportFormat>('png');
  const [includeQrStamp, setIncludeQrStamp] = useState(false);
  const [copyingImage, setCopyingImage] = useState(false);
  const [copyImageSuccess, setCopyImageSuccess] = useState(false);
  const [exportQuality, setExportQuality] = useState(0.92);
  const [exportScale, setExportScale] = useState<1 | 2 | 3 | 4 | '4k'>(1);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'bg' | 'logo' | 'layer' | 'avatar' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [proPrompt, setProPrompt] = useState<string | null>(null);
  const [collectionTab, setCollectionTab] = useState<'all' | CardCollectionId>('all');
  const [qotdOffset, setQotdOffset] = useState(0);
  const [typographyOpen, setTypographyOpen] = useState(false);
  const [positioningOpen, setPositioningOpen] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [surfaceThemesOpen, setSurfaceThemesOpen] = useState(false);
  const [imagesOpen, setImagesOpen] = useState(false);

  // Publish to Marketplace inline dialog state
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('Community');
  const [tplDescription, setTplDescription] = useState('');
  const [publishingTpl, setPublishingTpl] = useState(false);
  const [publishedBanner, setPublishedBanner] = useState(false);

  // Studio productivity modals (#3 Carousel, #4 Draft Queue, #6 Link Import)
  const [carouselOpen, setCarouselOpen] = useState(false);
  const [carouselSeedText, setCarouselSeedText] = useState<string | undefined>(undefined);
  const [draftQueueOpen, setDraftQueueOpen] = useState(false);
  const [linkImportOpen, setLinkImportOpen] = useState(false);

  const [customFonts, setCustomFonts] = useState<CustomUploadedFont[]>(() =>
    getStoredCustomFonts()
  );

  useEffect(() => {
    void registerAllStoredCustomFonts();
  }, []);

  useEffect(() => {
    if (!isPro && exportScale !== 1) {
      setExportScale(1);
    }
  }, [isPro, exportScale]);

  useEffect(() => {
    if (!editingCardId && includeQrStamp) {
      setIncludeQrStamp(false);
    }
  }, [editingCardId, includeQrStamp]);

  const cardQrPath = editingCardId ? `/c/${encodeURIComponent(editingCardId)}` : undefined;

  const filteredThemes = useMemo(() => {
    if (collectionTab === 'all') return CARD_THEME_LIST;
    return CARD_THEME_LIST.filter((t) => t.collection === collectionTab);
  }, [collectionTab]);

  const activeResolution = isPro ? exportScale : 1;
  const activeScale: 1 | 2 | 3 | 4 = activeResolution === '4k' ? 1 : activeResolution;
  const activePreset = activeResolution === '4k' ? ('4k' as const) : ('standard' as const);
  const exportDims = getCardExportDimensions(card.aspectRatio, card.customDimensions, {
    scale: activeScale,
    resolutionPreset: activePreset,
  });
  const basePx = { width: exportDims.baseWidth, height: exportDims.baseHeight };
  const activeMode = card.mode || 'quote';

  const activeWatermarkText = isPro
    ? (brandKit?.watermarkText || customWatermark || '').trim()
    : '';
  const activeBrandName = isPro ? (brandKit?.brandName || '').trim() : '';
  const activeBrandAccent = isPro ? brandKit?.accentColor : undefined;
  const activeBrandLogo = isPro ? brandKit?.logoUrl : undefined;

  const updateLayout = (patch: Partial<typeof layout>) => {
    onChange({ layout: { ...layout, ...patch } });
  };

  const readability = useMemo(
    () =>
      analyzeCardReadability({
        quote: card.quote,
        theme: card.theme,
        aspectRatio: card.aspectRatio,
        layout: card.layout,
        hasBackgroundImage: Boolean(card.imageMedia?.backgroundImageUrl),
        overlayOpacity: card.imageMedia?.overlayOpacity,
      }),
    [
      card.quote,
      card.theme,
      card.aspectRatio,
      card.layout,
      card.imageMedia?.backgroundImageUrl,
      card.imageMedia?.overlayOpacity,
    ]
  );

  const handleApplyRebalancePreset = (presetId: string) => {
    const preset = REBALANCE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const patch = preset.apply({
      quote: card.quote,
      aspectRatio: card.aspectRatio,
      isPro,
    });
    updateLayout(patch);
  };

  const handleCardIt = () => {
    setPulseKey((k) => k + 1);
    setJustCarded(true);
    setTimeout(() => setJustCarded(false), 1200);
  };

  const handleExportImage = async () => {
    const outputWidth = exportDims.width;
    const outputHeight = exportDims.height;
    if (
      outputWidth > CARD_MAX_CANVAS_SIDE_PX ||
      outputHeight > CARD_MAX_CANVAS_SIDE_PX ||
      outputWidth * outputHeight > CARD_MAX_CANVAS_AREA_PX
    ) {
      setActionError('Reduce the card dimensions to export at this resolution.');
      return;
    }

    setIsExporting(true);
    setActionError(null);
    try {
      await exportCardToImage(card, {
        customWatermark: activeWatermarkText || undefined,
        brandName: activeBrandName || undefined,
        brandAccentColor: activeBrandAccent,
        brandLogoUrl: activeBrandLogo,
        ownerBadge,
        scale: activeScale,
        resolutionPreset: activePreset,
        quality: exportQuality,
        includeQr: includeQrStamp && Boolean(cardQrPath),
        qrUrl: cardQrPath,
        attributionUrl: '/',
      }, exportFormat);
      setExportedFormat(exportFormat);
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 2000);
      onPromptFeedback();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : `Unable to export ${exportFormat.toUpperCase()} in this browser.`
      );
      onPromptFeedback();
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyCardImage = async () => {
    setCopyingImage(true);
    setActionError(null);
    try {
      await copyCardImageToClipboard(card, {
        customWatermark: activeWatermarkText || undefined,
        brandName: activeBrandName || undefined,
        brandAccentColor: activeBrandAccent,
        brandLogoUrl: activeBrandLogo,
        ownerBadge,
        scale: activeScale,
        resolutionPreset: activePreset,
        includeQr: includeQrStamp && Boolean(cardQrPath),
        qrUrl: cardQrPath,
      });
      setCopyImageSuccess(true);
      setTimeout(() => setCopyImageSuccess(false), 2000);
      onPromptFeedback();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to copy image to clipboard.');
    } finally {
      setCopyingImage(false);
    }
  };

  const shortcutActionsRef = useRef({
    handleCardIt: () => {},
    handleExportPng: async () => {},
  });
  shortcutActionsRef.current = {
    handleCardIt,
    handleExportPng: handleExportImage,
  };

  useEffect(() => {
    if (!accessReady || !userLabel) return;
    const onStudioKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || showPublishModal) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        shortcutActionsRef.current.handleCardIt();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        void shortcutActionsRef.current.handleExportPng();
      }
    };
    window.addEventListener('keydown', onStudioKeyDown);
    return () => window.removeEventListener('keydown', onStudioKeyDown);
  }, [accessReady, userLabel, showPublishModal]);

  const handleSave = async (saveAsNew = false) => {
    if (!userLabel) {
      onNavigateSignIn();
      return;
    }
    if (isViewer) {
      setActionError(
        'You have Viewer access in this team workspace. Switch to Personal Workspace or ask a team owner for Editor access to save cards.'
      );
      return;
    }
    if (isSaving) return;
    const isCreatingNew = !editingCardId || saveAsNew;
    if (
      isCreatingNew &&
      isCreditBlocked
    ) {
      setActionError(
        `Insufficient credits (${creditBalance} available, ${createCardCost} needed to create a new card). Open Credits to redeem a code or receive credits. Editing existing cards and exporting PNGs remain free.`
      );
      return;
    }
    setIsSaving(true);
    setActionError(null);
    const idempotencyKey = isCreatingNew ? createIdempotencyKey('card') : undefined;
    try {
      await onSaveCard({ saveAsNew, idempotencyKey });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2200);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not save card and PNG.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleUploadCardImage = async (
    kind: 'bg' | 'logo' | 'avatar',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const token = await getMediaToken();
    if (!token) {
      onNavigateSignIn();
      return;
    }

    setUploadingAsset(kind);
    setActionError(null);
    try {
      const dataUrl = await readImageAsResizedDataUrl(
        file,
        kind === 'avatar' ? 256 : kind === 'logo' ? 400 : 1400
      );
      const uploaded = await apiUploadCardAsset(token, dataUrl);
      if (kind === 'bg') {
        onChange({
          imageMedia: {
            ...card.imageMedia,
            backgroundImageUrl: uploaded.assetUrl,
            overlayOpacity: card.imageMedia?.overlayOpacity ?? 55,
          },
        });
      } else if (kind === 'logo') {
        onChange({
          imageMedia: {
            ...card.imageMedia,
            logoImageUrl: uploaded.assetUrl,
          },
        });
      } else {
        onChange({
          modeMeta: {
            ...card.modeMeta,
            authorAvatarUrl: uploaded.assetUrl,
          },
        });
      }
      setPulseKey((k) => k + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleUploadImageLayer = async (file: File) => {
    if ((card.imageMedia?.imageLayers || []).length >= 12) return;
    const token = await getMediaToken();
    if (!token) {
      onNavigateSignIn();
      return;
    }
    setUploadingAsset('layer');
    setActionError(null);
    try {
      const dataUrl = await readImageAsResizedDataUrl(file, 1600);
      const uploaded = await apiUploadCardAsset(token, dataUrl);
      const layers = card.imageMedia?.imageLayers || [];
      const imageLayer: CardImageLayer = {
        id: `image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 48) || `Image ${layers.length + 1}`,
        imageUrl: uploaded.assetUrl,
        assetKey: uploaded.assetKey,
        x: 50,
        y: 50,
        width: 35,
        height: 35,
        fit: 'cover',
        rotation: 0,
        opacity: 1,
        effects: {
          blur: 0,
          brightness: 100,
          contrast: 100,
          saturation: 100,
          grayscale: 0,
          overlayOpacity: 0,
        },
      };
      onChange({
        imageMedia: {
          ...card.imageMedia,
          imageLayers: [...layers, imageLayer],
        },
      });
      setPulseKey((key) => key + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handlePublishTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverToken) {
      setActionError('Publishing templates requires an account session.');
      return;
    }
    setPublishingTpl(true);
    setActionError(null);
    try {
      await apiPublishTemplate(serverToken, {
        name: tplName,
        category: tplCategory,
        description: tplDescription,
        cardState: card,
      });
      setShowPublishModal(false);
      setTplName('');
      setTplDescription('');
      setPublishedBanner(true);
      setTimeout(() => setPublishedBanner(false), 3000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not publish template.');
    } finally {
      setPublishingTpl(false);
    }
  };

  const handleSelectMode = (nextMode: CardMode) => {
    if (nextMode === 'qotd') {
      const daily = getQuoteOfTheDay(0);
      setQotdOffset(0);
      onChange({
        mode: 'qotd',
        quote: daily.quote,
        author: userLabel || daily.author,
        theme: daily.theme,
        font: daily.font,
      });
      setPulseKey((k) => k + 1);
      return;
    }
    if (nextMode === 'greeting') {
      onChange({
        mode: 'greeting',
        modeMeta: {
          occasion: card.modeMeta?.occasion || 'Season Greetings',
          recipient: card.modeMeta?.recipient || '',
          sender: card.modeMeta?.sender || userLabel || '',
        },
      });
      return;
    }
    if (nextMode === 'announcement') {
      onChange({
        mode: 'announcement',
        modeMeta: {
          badge: card.modeMeta?.badge || 'New Release',
          ctaText: card.modeMeta?.ctaText || '',
        },
      });
      return;
    }
    onChange({ mode: 'quote' });
  };

  const handleCyclePreset = () => {
    if (card.mode === 'qotd') {
      const nextOff = (qotdOffset + 1) % 10;
      setQotdOffset(nextOff);
      const daily = getQuoteOfTheDay(nextOff);
      onChange({
        quote: daily.quote,
        author: userLabel || daily.author,
        theme: daily.theme,
        font: daily.font,
      });
      setPulseKey((k) => k + 1);
      return;
    }
    const currentIndex = SAMPLE_THOUGHTS.indexOf(card.quote.trim());
    const nextQuote = SAMPLE_THOUGHTS[(currentIndex + 1) % SAMPLE_THOUGHTS.length];
    onChange({ quote: nextQuote });
    setPulseKey((k) => k + 1);
  };

  const handleReset = () => {
    onCancelEdit?.();
    onChange({
      quote: SAMPLE_THOUGHTS[0],
      author: userLabel || '',
      theme: 'midnight-dark',
      font: 'sans',
      customFontFamily: '',
      aspectRatio: '1:1',
      customDimensions: undefined,
      mode: 'quote',
      modeMeta: undefined,
      imageMedia: undefined,
      textLayers: [],
      shapes: [],
      showWatermark: true,
      visibility: 'private',
      remixedFrom: undefined,
      layout: {
        textAlign: 'left',
        verticalAlign: 'center',
        paddingScale: 'balanced',
        fontScale: 1,
        accentStyle: 'bar',
        backdropStrength: 50,
        patternOverlay: 'auto',
      },
    });
    setProPrompt(null);
    setPulseKey((k) => k + 1);
  };

  const handleApplyTemplate = (tpl: CardTemplate) => {
    if (tpl.isPro && !isPro) {
      setProPrompt(`"${tpl.name}" is part of the Pro template library.`);
      return;
    }
    setProPrompt(null);
    onChange({
      quote: tpl.quote,
      author: tpl.id === 'daily-milestone' ? userLabel || '' : tpl.author,
      theme: tpl.theme,
      font: tpl.font,
      customFontFamily: '',
      aspectRatio: tpl.aspectRatio,
      mode: tpl.mode || 'quote',
      modeMeta: tpl.modeMeta,
      imageMedia: tpl.imageMedia,
      textLayers: tpl.textLayers || [],
      shapes: tpl.shapes || [],
      layout: tpl.layout,
    });
    setPulseKey((k) => k + 1);
  };

  const handleSelectTheme = (themeId: CardThemeId, themeIsPro?: boolean, name?: string) => {
    if (themeIsPro && !isPro) {
      setProPrompt(`"${name || 'This theme'}" belongs to the Pro design collection.`);
      return;
    }
    setProPrompt(null);
    onChange({ theme: themeId });
  };

  const handleSelectFont = (fontId: CardFontId, fontIsPro?: boolean, label?: string) => {
    if (fontIsPro && !isPro) {
      setProPrompt(`"${label || 'This font'}" is part of the Pro typography collection.`);
      return;
    }
    setProPrompt(null);
    onChange({ font: fontId, customFontFamily: '' });
  };

  const handleUploadFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isPro) {
      setProPrompt('Custom uploaded fonts (.woff2, .ttf, .otf) are available on Pro.');
      return;
    }
    try {
      setActionError(null);
      const uploaded = await uploadCustomFontFile(file);
      setCustomFonts(getStoredCustomFonts());
      onChange({ customFontFamily: uploaded.family });
      setPulseKey((k) => k + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load font file.');
    }
  };

  const handleApplyBrandKit = () => {
    if (!isPro) {
      setProPrompt('Custom brand kits are available with a Pro workspace.');
      return;
    }
    if (!brandKit) return;
    setProPrompt(null);
    onChange({
      theme: brandKit.defaultTheme,
      font: brandKit.defaultFont,
      customFontFamily: '',
    });
    setPulseKey((k) => k + 1);
  };

  if (!accessReady) {
    return (
      <section
        id="top"
        className="flex min-h-[55vh] items-center justify-center border-b border-zinc-200 px-4 py-16 dark:border-[#27272A]"
      >
        <p role="status" aria-live="polite" className="text-sm text-zinc-500 dark:text-zinc-400">
          Checking your sign-in status…
        </p>
      </section>
    );
  }

  if (!userLabel) {
    return (
      <section
        id="top"
        className="flex min-h-[55vh] items-center justify-center border-b border-zinc-200 px-4 py-12 dark:border-[#27272A] sm:py-16"
      >
        <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-[#27272A] dark:bg-[#121215] sm:p-10">
          <div
            aria-hidden="true"
            className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200"
          >
            <LockKeyhole className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
            Card Studio
          </p>
          <h1
            id="card-studio-access-title"
            className="mt-2 text-balance text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] sm:text-3xl"
          >
            Sign in to create and export cards.
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            The editor, Festive Season themes, PNG downloads, and saved cards are available to signed-in users. Explore, Marketplace, and guides remain public.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:ring-offset-2 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:focus-visible:ring-offset-[#121215] cursor-pointer whitespace-nowrap"
          >
            Sign in to continue
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="top"
      className="border-b border-zinc-200 dark:border-[#27272A] pt-5 pb-10 sm:pt-12 sm:pb-16 lg:pb-20"
    >
      <div className="mx-auto max-w-6xl px-3.5 sm:px-6">
        {/* Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4 mb-5 sm:mb-7">
          <div className="max-w-2xl">
            <p className="text-[11px] sm:text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Card Studio <span aria-hidden="true" className="mx-1.5 text-zinc-300 dark:text-zinc-700">·</span> Kontyra
            </p>
            <h1
              className="mt-1.5 sm:mt-2 font-display font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{
                fontSize: 'clamp(1.65rem, 3.6vw, 3rem)',
                lineHeight: 1.08,
                textWrap: 'balance',
              }}
            >
              Log it. Ship it. Card it.
            </h1>
            <p className="mt-2 text-xs sm:text-base leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
              Turn quotes, greetings, product announcements, and daily notes into crisp PNG cards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
            {teams.length > 0 && onChangeActiveTeam && (() => {
              const selectedTeam = activeTeamId
                ? teams.find((t) => t.id === activeTeamId) || null
                : null;
              return (
                <div className="inline-flex items-center gap-1.5">
                  <AppSelect
                    aria-label="Target workspace"
                    menuTitle="Target workspace"
                    value={activeTeamId || ''}
                    onChange={(e) => onChangeActiveTeam(e.target.value || null)}
                    className="min-h-[34px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-100 cursor-pointer"
                  >
                    <option value="">Personal Workspace</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        Team: {t.name}
                      </option>
                    ))}
                  </AppSelect>
                  {selectedTeam?.isVerified && (
                    <VerifiedBadge
                      variant="business"
                      size={18}
                      verifiedAtMs={selectedTeam.verifiedAtMs}
                      sinceLabel={selectedTeam.verifiedSinceLabel}
                    />
                  )}
                </div>
              );
            })()}
            <button
              type="button"
              onClick={handleCyclePreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0 font-medium text-zinc-700 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] sm:dark:bg-transparent dark:text-zinc-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {activeMode === 'qotd' ? 'Next Daily Quote' : 'Try sample'}
            </button>
            <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">·</span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] sm:dark:bg-transparent dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Special Creation Mode Switcher */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10 overflow-x-auto">
            {(
              [
                { id: 'quote', label: 'Quote', Icon: Quote },
                { id: 'greeting', label: 'Greeting Card', Icon: Gift },
                { id: 'announcement', label: 'Announcement', Icon: Megaphone },
                { id: 'qotd', label: 'Quote of the Day', Icon: Calendar },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectMode(id)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {onNavigateMarketplace && (
            <button
              type="button"
              onClick={onNavigateMarketplace}
              className="text-xs font-medium text-zinc-600 underline underline-offset-4 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer whitespace-nowrap"
            >
              Browse Marketplace Templates →
            </button>
          )}
        </div>

        {/* Starter & Pro Templates Strip */}
        <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0 mr-1">
            Templates:
          </span>
          {CARD_TEMPLATES.map((tpl) => {
            const locked = Boolean(tpl.isPro && !isPro);
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  locked
                    ? 'border-zinc-200/80 liquid-glass-bar text-zinc-500 hover:border-zinc-300 dark:border-white/10 dark:text-zinc-400'
                    : 'border-zinc-200/80 liquid-glass-subtle text-zinc-800 hover:border-zinc-400 dark:border-white/10 dark:text-zinc-200 dark:hover:border-white/25'
                }`}
              >
                {tpl.category === 'Festive' && !locked && (
                  <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                )}
                {locked && <Lock className="h-3 w-3 shrink-0" />}
                <span>{tpl.name}</span>
              </button>
            );
          })}
        </div>

        {isViewer && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-2 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300"
          >
            Team Viewer mode is active (read-only). You can preview and export PNGs locally; saving into this team workspace requires Editor or Owner access.
          </div>
        )}

        {editingCardId && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#18181D] dark:text-zinc-100">
            <span>
              Editing saved card · Saving updates this card and keeps the prior state in Version History.
            </span>
            <button
              type="button"
              onClick={onCancelEdit}
              className="font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Switch to New Card
            </button>
          </div>
        )}

        {publishedBanner && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-100">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" /> Template published to the Community Marketplace.
            </span>
            {onNavigateMarketplace && (
              <button
                type="button"
                onClick={onNavigateMarketplace}
                className="underline cursor-pointer"
              >
                View in Marketplace
              </button>
            )}
          </div>
        )}

        {proPrompt && (
          <div
            role="status"
            className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300/60 bg-amber-50/70 px-4 py-2.5 text-xs text-zinc-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100"
          >
            <span>
              {proPrompt} Free accounts include 12 Core &amp; Festive themes, 5 core fonts, creation modes, and up to 100 saved cards. Upgrade to Pro (₦15,000/mo) or Business (₦35,000/mo) for 0-credit saves and full studio tools.
            </span>
            <button
              type="button"
              onClick={onRequestPro}
              className="inline-flex min-h-[32px] items-center justify-center rounded-lg bg-zinc-950 px-3 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Upgrade to Pro
            </button>
          </div>
        )}

        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 lg:hidden dark:border-white/10" role="group" aria-label="Studio mobile workspace view">
          <button type="button" aria-pressed={mobileWorkspaceMode === 'edit'} onClick={() => setMobileWorkspaceMode('edit')} className={`min-h-10 rounded-lg px-3 text-sm font-medium transition-colors ${mobileWorkspaceMode === 'edit' ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white' : 'text-zinc-500'}`}>Edit card</button>
          <button type="button" aria-pressed={mobileWorkspaceMode === 'preview'} onClick={() => setMobileWorkspaceMode('preview')} className={`min-h-10 rounded-lg px-3 text-sm font-medium transition-colors ${mobileWorkspaceMode === 'preview' ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white' : 'text-zinc-500'}`}>Preview</button>
        </div>

        {/* Studio Workspace Surface */}
        <div className="overflow-hidden rounded-2xl border liquid-glass">
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:items-stretch divide-y lg:divide-y-0 lg:divide-x divide-zinc-200/80 dark:divide-white/10">
            {/* Primary Artboard Stage */}
            <div className={`lg:col-span-7 min-w-0 flex-col justify-between bg-zinc-50/45 dark:bg-black/25 ${mobileWorkspaceMode === 'edit' ? 'hidden lg:flex' : 'flex'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 dark:border-white/10 liquid-glass-subtle px-3.5 sm:px-6 py-2.5 sm:py-3">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 min-w-0 truncate">
                  <span className="hidden sm:inline font-medium text-zinc-900 dark:text-zinc-200">
                    Canvas
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
                    ·
                  </span>
                  <span className="font-mono tabular-nums truncate">
                    {exportDims.is4k ? '4K HD · ' : ''}
                    {exportDims.width} × {exportDims.height} px
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Export resolution"
                    className="inline-flex shrink-0 rounded-lg border border-zinc-200/80 liquid-glass-bar p-0.5 dark:border-white/10"
                  >
                    {([1, 2, 3, 4, '4k'] as const).map((scaleOpt) => {
                      const is4kOpt = scaleOpt === '4k';
                      const active = activeResolution === scaleOpt;
                      const locked = scaleOpt !== 1 && !isPro;
                      const dimsForOpt = getCardExportDimensions(
                        card.aspectRatio,
                        card.customDimensions,
                        is4kOpt
                          ? { resolutionPreset: '4k' }
                          : { scale: scaleOpt, resolutionPreset: 'standard' }
                      );
                      const exceedsCanvasLimit =
                        !is4kOpt &&
                        (dimsForOpt.width > CARD_MAX_CANVAS_SIDE_PX ||
                          dimsForOpt.height > CARD_MAX_CANVAS_SIDE_PX ||
                          dimsForOpt.width * dimsForOpt.height > CARD_MAX_CANVAS_AREA_PX);
                      return (
                        <button
                          key={String(scaleOpt)}
                          type="button"
                          disabled={exceedsCanvasLimit}
                          title={
                            exceedsCanvasLimit
                              ? 'This resolution is too large for a reliable browser export. Reduce the card dimensions.'
                              : is4kOpt
                                ? `True 4K HD export (${dimsForOpt.width} × ${dimsForOpt.height} px)`
                                : `${dimsForOpt.width} × ${dimsForOpt.height} px`
                          }
                          onClick={() => {
                            if (exceedsCanvasLimit) return;
                            if (locked) {
                              setProPrompt(
                                is4kOpt
                                  ? '4K HD card export requires Pro.'
                                  : `${scaleOpt}× high-resolution PNG export requires Pro.`
                              );
                              return;
                            }
                            setProPrompt(null);
                            setExportScale(scaleOpt);
                          }}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
                            active
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                          }`}
                        >
                          {locked && <Lock className="h-2.5 w-2.5" />}
                          {is4kOpt ? '4K HD' : `${scaleOpt}×`}
                        </button>
                      );
                    })}
                  </div>

                  {/* Expanded Aspect Ratios + Custom Dimensions */}
                  <div
                    role="group"
                    aria-label="Aspect ratio"
                    className="inline-flex shrink-0 rounded-lg border border-zinc-200/80 liquid-glass-bar p-0.5 dark:border-white/10"
                  >
                    {(['1:1', '16:9', '4:5', '9:16', 'custom'] as CardAspectRatio[]).map(
                      (ratio) => {
                        const active = card.aspectRatio === ratio;
                        return (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() =>
                              onChange({
                                aspectRatio: ratio,
                                customDimensions:
                                  ratio === 'custom'
                                    ? card.customDimensions || { width: 1200, height: 1200 }
                                    : card.customDimensions,
                              })
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                            }`}
                          >
                            {ratio === 'custom' ? 'Custom' : ratio}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {card.aspectRatio === 'custom' && (
                  <motion.div
                    key="custom-size-bar"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={MOTION_FAST}
                    className="flex flex-wrap items-center justify-end gap-2 border-b border-zinc-200 bg-zinc-100/70 px-4 py-2 text-xs dark:border-[#27272A] dark:bg-[#121215]/50"
                  >
                    <span className="text-zinc-500">Custom size (600–2400px):</span>
                    <label className="inline-flex items-center gap-1">
                      <span className="text-zinc-500">W</span>
                      <input
                        type="number"
                        min={600}
                        max={2400}
                        step={20}
                        value={basePx.width}
                        onChange={(e) =>
                          onChange({
                            customDimensions: {
                              width: Number(e.target.value) || 1200,
                              height: basePx.height,
                            },
                          })
                        }
                        className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      />
                    </label>
                    <span className="text-zinc-400">×</span>
                    <label className="inline-flex items-center gap-1">
                      <span className="text-zinc-500">H</span>
                      <input
                        type="number"
                        min={600}
                        max={2400}
                        step={20}
                        value={basePx.height}
                        onChange={(e) =>
                          onChange({
                            customDimensions: {
                              width: basePx.width,
                              height: Number(e.target.value) || 1200,
                            },
                          })
                        }
                        className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      />
                    </label>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Artboard Stage */}
              <div className="relative flex-1 flex items-center justify-center p-4 sm:p-10 lg:p-12 lg:min-h-[460px]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-30"
                  style={{
                    backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
                    backgroundSize: '18px 18px',
                    color: 'rgba(113, 113, 122, 0.28)',
                  }}
                />
                <div className="relative w-full min-w-0">
                  <CardPreview
                    card={card}
                    pulseKey={pulseKey}
                    customWatermark={activeWatermarkText || undefined}
                    brandName={activeBrandName || undefined}
                    brandAccentColor={activeBrandAccent}
                    brandLogoUrl={activeBrandLogo}
                    ownerBadge={ownerBadge}
                  />
                </div>
              </div>

              {/* Action Bar */}
              <div className="border-t border-zinc-200/80 dark:border-white/10 liquid-glass-subtle px-3.5 sm:px-6 py-3 sm:py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300">
                        Format
                        <AppSelect
                          aria-label="Export format"
                          menuTitle="Export format"
                          value={exportFormat}
                          onChange={(event) =>
                            setExportFormat(event.target.value as CardExportFormat)
                          }
                          disabled={isExporting}
                          className="min-w-0 bg-transparent font-semibold text-zinc-950 outline-none dark:text-white"
                        >
                          <option value="png">PNG</option>
                          <option value="jpg">JPG</option>
                          <option value="webp">WebP</option>
                          <option value="pdf">PDF (Clickable)</option>
                          <option value="svg">SVG (Clickable)</option>
                        </AppSelect>
                      </label>
                      {(exportFormat === 'jpg' || exportFormat === 'webp') && (
                        <label className="inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300">
                          Quality
                          <input
                            aria-label="Export quality"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={exportQuality}
                            onChange={(event) => setExportQuality(Number(event.target.value))}
                            disabled={isExporting}
                            className="w-20"
                          />
                          <span className="w-8 tabular-nums">{Math.round(exportQuality * 100)}%</span>
                        </label>
                      )}
                      <button
                        type="button"
                        aria-pressed={includeQrStamp && Boolean(cardQrPath)}
                        aria-disabled={!cardQrPath}
                        onClick={() => {
                          if (!cardQrPath) {
                            setActionError(
                              'Save this card first so the QR code links directly to this card.'
                            );
                            return;
                          }
                          setActionError(null);
                          setIncludeQrStamp((prev) => {
                            const next = !prev;
                            if (next && card.visibility !== 'public') {
                              setActionError(
                                'Tip: set visibility to Public so anyone scanning this card QR can open it.'
                              );
                            }
                            return next;
                          });
                        }}
                        title={
                          cardQrPath
                            ? "Stamp this card's scannable QR code onto your downloaded image or PDF"
                            : 'Save this card first to attach its card QR code'
                        }
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          includeQrStamp && cardQrPath
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : !cardQrPath
                              ? 'border-zinc-200 bg-white text-zinc-400 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-500'
                              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        QR Stamp
                      </button>
                    <button
                      type="button"
                        onClick={() => void handleExportImage()}
                      disabled={isExporting}
                      className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {exportSuccess ? (
                        <>
                          <Check className="h-4 w-4" />
                          {exportedFormat.toUpperCase()} Downloaded
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          {isExporting
                            ? 'Rendering...'
                            : activeResolution === '4k' &&
                                exportFormat !== 'pdf' &&
                                exportFormat !== 'svg'
                              ? `Export 4K HD ${exportFormat.toUpperCase()}`
                              : activeScale > 1 &&
                                  exportFormat !== 'pdf' &&
                                  exportFormat !== 'svg'
                                ? `Export ${activeScale}× ${exportFormat.toUpperCase()}`
                                : `Export ${exportFormat.toUpperCase()}`}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyCardImage()}
                      disabled={copyingImage}
                      title="Copy rendered PNG directly to clipboard"
                      className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {copyImageSuccess ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied PNG
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {copyingImage ? 'Copying...' : 'Copy PNG'}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleCardIt}
                      className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                    >
                      {justCarded ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Reframed
                        </>
                      ) : (
                        'Reframe'
                      )}
                    </button>

                    {serverToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setTplName('');
                          setShowPublishModal(true);
                        }}
                        className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        Publish Template
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(typeof creditBalance === 'number' || unlimitedCreditsEnabled) && (
                      <button
                        type="button"
                        onClick={onNavigateCredits}
                        title="View remaining credits, creator codes, transfers, and history"
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        Credits: {unlimitedCreditsEnabled ? '∞' : creditBalance}
                      </button>
                    )}
                    {editingCardId && (
                      <button
                        type="button"
                        onClick={() => void handleSave(true)}
                        disabled={
                          isSaving ||
                          isViewer ||
                          isCreditBlocked
                        }
                        title={
                          isViewer
                            ? 'Viewer access cannot save to this team workspace'
                            : isCreditBlocked
                              ? 'Not enough credits to save a new card'
                              : undefined
                        }
                        className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                      >
                        {unlimitedCreditsEnabled
                          ? 'Save as New (No credit cost)'
                          : createCardCost === 0
                            ? 'Save as New (0 cr)'
                            : `Save as New (${createCardCost} cr)`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSave(false)}
                      disabled={
                        isSaving ||
                        isViewer ||
                        (!editingCardId &&
                          isCreditBlocked)
                      }
                      title={
                        isViewer
                          ? 'Viewer access cannot save to this team workspace'
                          : !editingCardId &&
                              isCreditBlocked
                            ? 'Not enough credits to create a card'
                            : undefined
                      }
                      className="inline-flex min-h-[40px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                    >
                      {saveSuccess ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          {editingCardId ? 'Updated (Version Saved)' : 'Saved'}
                        </>
                      ) : (
                        <>
                          <UploadCloud className="h-3.5 w-3.5" />
                          {isSaving
                            ? 'Saving PNG...'
                            : editingCardId
                              ? 'Update Card (Free)'
                              : unlimitedCreditsEnabled
                                ? 'Save to Account (Unlimited)'
                                : createCardCost === 0
                                  ? `Save to Account (0 cr · ${plan === 'business' ? 'Business' : 'Pro'})`
                                  : `Save to Account (${createCardCost} cr)`}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isCreditBlocked && (
                  <p role="status" className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                    You need {createCardCost} credits to create a card.{' '}
                    <button
                      type="button"
                      onClick={onNavigateCredits}
                      className="font-medium underline underline-offset-2 cursor-pointer hover:text-zinc-950 dark:hover:text-white"
                    >
                      View Credits
                    </button>{' '}
                    Existing card edits and PNG exports stay free.
                  </p>
                )}

                {actionError && (
                  <p role="alert" className="mt-2 text-xs text-zinc-700 dark:text-zinc-300">
                    {actionError}
                  </p>
                )}
              </div>
            </div>

            {/* Right Inspector Column */}
            <div className={`lg:col-span-5 min-w-0 flex-col divide-y divide-zinc-200 dark:divide-[#27272A] bg-white dark:bg-[#121215] ${mobileWorkspaceMode === 'preview' ? 'hidden lg:flex' : 'flex'}`}>
              {/* 1. Content & Mode-Specific Inputs */}
              <div className="p-4 sm:p-5 space-y-3.5">
                {activeMode === 'greeting' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      maxLength={48}
                      value={card.modeMeta?.occasion || ''}
                      onChange={(e) =>
                        onChange({
                          modeMeta: { ...card.modeMeta, occasion: e.target.value },
                        })
                      }
                      placeholder="Occasion (Holiday)"
                      className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                    <input
                      type="text"
                      maxLength={48}
                      value={card.modeMeta?.recipient || ''}
                      onChange={(e) =>
                        onChange({
                          modeMeta: { ...card.modeMeta, recipient: e.target.value },
                        })
                      }
                      placeholder="To (Recipient)"
                      className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                    <input
                      type="text"
                      maxLength={48}
                      value={card.modeMeta?.sender || ''}
                      onChange={(e) =>
                        onChange({
                          modeMeta: { ...card.modeMeta, sender: e.target.value },
                        })
                      }
                      placeholder="From (Sender)"
                      className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                )}

                {activeMode === 'announcement' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        value={card.modeMeta?.badge || ''}
                        onChange={(e) =>
                          onChange({
                            modeMeta: { ...card.modeMeta, badge: e.target.value },
                          })
                        }
                        placeholder="Tag (e.g. v2.13 Launch)"
                        className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={card.modeMeta?.ctaText || ''}
                        onChange={(e) =>
                          onChange({
                            modeMeta: { ...card.modeMeta, ctaText: e.target.value },
                          })
                        }
                        placeholder="CTA (e.g. Create yours →)"
                        className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      />
                    </div>
                    <input
                      type="url"
                      maxLength={300}
                      value={card.modeMeta?.ctaUrl || ''}
                      onChange={(e) =>
                        onChange({
                          modeMeta: { ...card.modeMeta, ctaUrl: e.target.value },
                        })
                      }
                      placeholder="CTA Click Link (optional: https://... or /scratch)"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-2 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="card-headline-input"
                      className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]"
                    >
                      Title / Headline
                    </label>
                    <div className="flex items-center gap-2">
                      <div
                        role="group"
                        aria-label="Title alignment"
                        className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                      >
                        {(
                          [
                            { id: 'left', Icon: AlignLeft, label: 'Align title left' },
                            { id: 'center', Icon: AlignCenter, label: 'Align title center' },
                            { id: 'right', Icon: AlignRight, label: 'Align title right' },
                          ] as const
                        ).map(({ id, Icon, label }) => {
                          const active = (layout.headlineAlign || layout.textAlign) === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              aria-label={label}
                              aria-pressed={active}
                              title={label}
                              onClick={() => updateLayout({ headlineAlign: id as CardTextAlign })}
                              className={`flex h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                              }`}
                            >
                              <Icon className="h-3 w-3" />
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        aria-pressed={Boolean(layout.showHeadlineDivider)}
                        title="Toggle accent divider line between Title and Content"
                        onClick={() =>
                          updateLayout({
                            showHeadlineDivider: !layout.showHeadlineDivider,
                          })
                        }
                        className={`inline-flex h-7 items-center rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          layout.showHeadlineDivider
                            ? 'border-zinc-900 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-100 text-zinc-600 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-400 dark:hover:text-white'
                        }`}
                      >
                        Divider
                      </button>
                      <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                        {(card.modeMeta?.headline || '').length}/90
                      </span>
                    </div>
                  </div>
                  <input
                    id="card-headline-input"
                    type="text"
                    maxLength={90}
                    value={card.modeMeta?.headline || ''}
                    onChange={(e) =>
                      onChange({
                        modeMeta: { ...card.modeMeta, headline: e.target.value },
                      })
                    }
                    placeholder="e.g. ChangelogHunt Soft Launch 🚀"
                    className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="card-quote-input"
                        className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]"
                      >
                        {activeMode === 'greeting'
                          ? 'Greeting Message'
                          : activeMode === 'announcement'
                            ? 'Announcement Copy'
                            : 'Text'}
                      </label>
                      <div
                        role="group"
                        aria-label="Content alignment"
                        className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                      >
                        {(
                          [
                            { id: 'left', Icon: AlignLeft, label: 'Align content left' },
                            { id: 'center', Icon: AlignCenter, label: 'Align content center' },
                            { id: 'right', Icon: AlignRight, label: 'Align content right' },
                          ] as const
                        ).map(({ id, Icon, label }) => {
                          const active = (layout.bodyAlign || layout.textAlign) === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              aria-label={label}
                              aria-pressed={active}
                              title={label}
                              onClick={() => updateLayout({ bodyAlign: id as CardTextAlign })}
                              className={`flex h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                              }`}
                            >
                              <Icon className="h-3 w-3" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLinkImportOpen(true)}
                        className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <Link2 className="h-3 w-3" />
                        Link
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCarouselSeedText(undefined);
                          setCarouselOpen(true);
                        }}
                        className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <Layers className="h-3 w-3" />
                        Carousel
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftQueueOpen(true)}
                        className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <CalendarClock className="h-3 w-3" />
                        Queue
                      </button>
                      <span className="font-mono text-[11px] text-zinc-400 tabular-nums pl-1">
                        {card.quote.length}/260
                      </span>
                    </div>
                  </div>
                  <textarea
                    ref={inputRef}
                    id="card-quote-input"
                    rows={3}
                    maxLength={260}
                    value={card.quote}
                    onChange={(e) => onChange({ quote: e.target.value })}
                    placeholder="Type a raw thought, holiday greeting, or release highlight..."
                    className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                  />
                  {(readability.grade === 'Warning' || readability.crowding === 'crowded') && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{readability.hint}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleApplyRebalancePreset('auto-fit')}
                        className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer whitespace-nowrap"
                      >
                        Auto-Fit
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="card-author-input"
                        className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Author name (no @ needed)
                      </label>
                      <input
                        id="card-author-input"
                        type="text"
                        maxLength={48}
                        value={card.author}
                        onChange={(e) => onChange({ author: e.target.value.replace(/@/g, '') })}
                        placeholder={(userLabel || '').replace(/^@+/, '') || 'Your name'}
                        className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-author-handle-input"
                        className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Handle (optional)
                      </label>
                      <input
                        id="card-author-handle-input"
                        type="text"
                        maxLength={33}
                        value={card.modeMeta?.authorHandle ? `@${card.modeMeta.authorHandle.replace(/^@+/, '')}` : ''}
                        onChange={(e) =>
                          onChange({
                            modeMeta: {
                              ...card.modeMeta,
                              authorHandle: e.target.value
                                .replace(/^@+/, '')
                                .replace(/[^a-zA-Z0-9._-]/g, '')
                                .slice(0, 32),
                            },
                          })
                        }
                        placeholder="@onerinas"
                        className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={authorAvatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleUploadCardImage('avatar', e)}
                      className="hidden"
                    />
                    {card.modeMeta?.authorAvatarUrl && (
                      <img
                        src={card.modeMeta.authorAvatarUrl}
                        alt=""
                        className="h-7 w-7 rounded-full object-cover ring-1 ring-zinc-300 dark:ring-zinc-700 shrink-0"
                      />
                    )}
                    <button
                      type="button"
                      disabled={uploadingAsset !== null}
                      onClick={() => authorAvatarInputRef.current?.click()}
                      className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Upload className="h-3 w-3" />
                      {uploadingAsset === 'avatar'
                        ? 'Uploading...'
                        : card.modeMeta?.authorAvatarUrl
                          ? 'Change avatar'
                          : 'Author avatar (optional)'}
                    </button>
                    {card.modeMeta?.authorAvatarUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            modeMeta: { ...card.modeMeta, authorAvatarUrl: undefined },
                          })
                        }
                        className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <TextLayersPanel
                  layers={card.textLayers || []}
                  onChange={(textLayers) => onChange({ textLayers })}
                  isPro={isPro}
                  onRequestPro={() =>
                    setProPrompt('Premium text-layer fonts require Pro.')
                  }
                />
                <ShapeElementsPanel
                  shapes={card.shapes || []}
                  onChange={(shapes) => onChange({ shapes })}
                />

                {/* Image Uploads (Background Photo & Logo Badge) */}
                <div className="pt-1 space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-[#27272A]">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setImagesOpen((prev) => !prev)}
                      aria-expanded={imagesOpen}
                      className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer focus-visible:outline-none"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                          Card Images (R2 Upload)
                        </span>
                        {!imagesOpen && (
                          <span className="ml-1.5 text-[11px] font-normal text-zinc-500">
                            · {card.imageMedia?.backgroundImageUrl || card.imageMedia?.logoImageUrl ? 'Custom media set' : 'Collapsed'}
                          </span>
                        )}
                      </div>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 shrink-0 ${
                          imagesOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <input
                    ref={bgImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                    onChange={(e) => void handleUploadCardImage('bg', e)}
                    className="hidden"
                  />
                  <input
                    ref={logoImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                    onChange={(e) => void handleUploadCardImage('logo', e)}
                    className="hidden"
                  />

                  {imagesOpen && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={uploadingAsset !== null}
                          onClick={() => bgImageInputRef.current?.click()}
                          className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer whitespace-nowrap"
                        >
                          {uploadingAsset === 'bg' ? 'Uploading...' : '+ Backdrop'}
                        </button>
                        <button
                          type="button"
                          disabled={uploadingAsset !== null}
                          onClick={() => logoImageInputRef.current?.click()}
                          className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer whitespace-nowrap"
                        >
                          {uploadingAsset === 'logo' ? 'Uploading...' : '+ Logo'}
                        </button>
                      </div>

                      <div className="rounded-lg border border-zinc-200 p-2.5 dark:border-[#27272A]">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            aria-expanded={libraryPickerOpen}
                            onClick={() => {
                              const opening = !libraryPickerOpen;
                              setLibraryPickerOpen(opening);
                              if (opening && !libraryLoaded && !libraryLoading) void loadBackgroundLibrary();
                            }}
                            className="flex min-h-9 items-center gap-2 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Shared Background Library
                            {libraryLoading ? <span className="text-zinc-500">Loading…</span> : <span className="text-zinc-500">({libraryBackgrounds.length})</span>}
                            <ChevronDown className={`size-4 transition-transform ${libraryPickerOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {libraryPickerOpen && (
                            <button type="button" onClick={() => setLibraryPickerOpen(false)} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-[#09090B]">
                              <X className="size-3.5" /> Close picker
                            </button>
                          )}
                        </div>
                        {libraryError && (
                          <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 px-2.5 py-2 text-[11px] text-red-800 dark:border-red-900 dark:text-red-200">
                            <span>Shared backgrounds could not be loaded: {libraryError}</span>
                            <button type="button" onClick={() => void loadBackgroundLibrary()} disabled={libraryLoading} className="inline-flex min-h-8 items-center gap-1 rounded-md border border-red-300 px-2 font-medium disabled:opacity-50 dark:border-red-900">
                              <RefreshCw className={`size-3.5 ${libraryLoading ? 'animate-spin' : ''}`} /> Retry
                            </button>
                          </div>
                        )}
                        {libraryPickerOpen && !libraryLoading && !libraryError && (
                          libraryBackgrounds.length === 0 ? (
                            <p className="mt-2 text-[11px] text-zinc-500">No shared backgrounds are available yet.</p>
                          ) : (
                            <div className="mt-2">
                              <label className="mb-2 flex flex-col gap-1 text-[10px] font-medium text-zinc-600 dark:text-zinc-400">Category / folder
                                <AppSelect aria-label="Background category" menuTitle="Background category" value={libraryCategory} onChange={(event) => setLibraryCategory(event.target.value)} className="min-h-8 rounded-md border border-zinc-200 bg-white px-2 text-[11px] dark:border-[#27272A] dark:bg-[#09090B]">
                                  <option>All categories</option>
                                  {libraryCategories.map((category) => <option key={category}>{category}</option>)}
                                </AppSelect>
                              </label>
                              {visibleLibraryBackgrounds.length === 0 ? (
                                <p className="text-[11px] text-zinc-500">No backgrounds in this category.</p>
                              ) : (
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                  {visibleLibraryBackgrounds.map((background) => {
                                    const active = card.imageMedia?.backgroundImageUrl === background.imageUrl;
                                    return (
                                      <button
                                        key={background.id}
                                        type="button"
                                        aria-label={`Use background: ${background.title}`}
                                        aria-pressed={active}
                                        onClick={() => onChange({ imageMedia: {
                                          ...card.imageMedia,
                                          backgroundImageUrl: background.imageUrl,
                                          overlayOpacity: card.imageMedia?.overlayOpacity ?? 55,
                                        } })}
                                        className={`overflow-hidden rounded-md border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white ${active ? 'border-zinc-950 ring-1 ring-zinc-950 dark:border-white dark:ring-white' : 'border-zinc-200 dark:border-[#27272A]'}`}
                                      >
                                        <img src={background.imageUrl} alt="" className="aspect-[16/9] w-full object-cover" />
                                        <span className="block truncate px-2 py-1.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-300">{background.title}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )
                        )}
                        {libraryPickerOpen && libraryLoading && !libraryError && (
                          <p role="status" className="mt-2 text-[11px] text-zinc-500">Loading shared backgrounds…</p>
                        )}
                      </div>

                      {(card.imageMedia?.backgroundImageUrl || card.imageMedia?.logoImageUrl) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] dark:border-[#27272A] dark:bg-[#09090B]">
                          {card.imageMedia?.backgroundImageUrl && (
                            <div className="flex items-center gap-2">
                              <span className="text-zinc-500">Scrim</span>
                              <input
                                type="range"
                                min={0}
                                max={85}
                                value={card.imageMedia.overlayOpacity ?? 55}
                                onChange={(e) =>
                                  onChange({
                                    imageMedia: {
                                      ...card.imageMedia,
                                      overlayOpacity: Number(e.target.value),
                                    },
                                  })
                                }
                                className="w-20 accent-zinc-900 dark:accent-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  onChange({
                                    imageMedia: {
                                      ...card.imageMedia,
                                      backgroundImageUrl: undefined,
                                    },
                                  })
                                }
                                className="text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                              >
                                Remove bg
                              </button>
                            </div>
                          )}
                          {card.imageMedia?.logoImageUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                onChange({
                                  imageMedia: {
                                    ...card.imageMedia,
                                    logoImageUrl: undefined,
                                  },
                                })
                              }
                              className="text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                            >
                              Remove logo
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <CardImageLayersPanel
                  layers={card.imageMedia?.imageLayers || []}
                  uploading={uploadingAsset === 'layer'}
                  onUpload={(file) => void handleUploadImageLayer(file)}
                  onChange={(imageLayers) =>
                    onChange({
                      imageMedia: { ...card.imageMedia, imageLayers },
                    })
                  }
                />
              </div>

              {/* 2. Surface Themes */}
              <div className="p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => setSurfaceThemesOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                  aria-expanded={surfaceThemesOpen}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      Surface Themes
                    </span>
                    {!surfaceThemesOpen && (
                      <span className="text-[11px] text-zinc-500 truncate">
                        · {CARD_THEME_LIST.find((t) => t.id === card.theme)?.shortName || 'Theme'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      16 presets
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                        surfaceThemesOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {surfaceThemesOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B] overflow-x-auto">
                      {(
                        [
                          { id: 'all', label: 'All (16)' },
                          { id: 'core', label: 'Core (8)' },
                          { id: 'festive', label: 'Festive (4)' },
                          { id: 'premium', label: 'Pro (4)' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCollectionTab(tab.id)}
                          className={`flex-1 min-h-[30px] rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            collectionTab === tab.id
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 max-h-[190px] overflow-y-auto pr-0.5">
                      {filteredThemes.map((theme) => {
                        const active = card.theme === theme.id;
                        const locked = Boolean(theme.isPro && !isPro);
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() =>
                              handleSelectTheme(
                                theme.id as CardThemeId,
                                theme.isPro,
                                theme.name
                              )
                            }
                            className={`group flex items-center gap-2 min-w-0 min-h-[40px] rounded-xl border p-2 text-left transition-all duration-150 cursor-pointer ${
                              active
                                ? 'border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950 dark:border-white dark:bg-[#18181D] dark:ring-white'
                                : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:border-zinc-600'
                            }`}
                          >
                            <span
                              className={`relative h-6 w-6 shrink-0 rounded-md flex items-center justify-center ${theme.swatchClass}`}
                            >
                              <span
                                className="h-0.5 w-2.5 rounded-full"
                                style={{ backgroundColor: theme.accentBarColor }}
                              />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-zinc-950 dark:text-[#FAFAFA]">
                                {theme.shortName}
                              </span>
                            </span>
                            {locked && (
                              <Lock className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Typography & Custom Uploaded Fonts */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setTypographyOpen((prev) => !prev)}
                    className="flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md flex-1 min-w-0"
                    aria-expanded={typographyOpen}
                  >
                    <span className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      Typography
                    </span>
                    {!typographyOpen && (
                      <span className="text-[11px] text-zinc-500 truncate">
                        · {card.customFontFamily || CARD_FONTS.find((f) => f.id === card.font)?.label || 'Default'}
                      </span>
                    )}
                    <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ml-auto shrink-0 ${typographyOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <input
                    ref={fontInputRef}
                    type="file"
                    accept=".woff2,.woff,.ttf,.otf"
                    onChange={(e) => void handleUploadFont(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!isPro) {
                        setProPrompt('Uploading custom font files (.woff2, .ttf, .otf) requires Pro.');
                        return;
                      }
                      fontInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {!isPro && <Lock className="h-2.5 w-2.5" />}
                    <Upload className="h-3 w-3" />
                    Upload Font
                  </button>
                </div>

                {typographyOpen && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-3 gap-1.5">
                  {CARD_FONTS.map((font) => {
                    const active = !card.customFontFamily && card.font === font.id;
                    const locked = Boolean(font.isPro && !isPro);
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() =>
                          handleSelectFont(font.id as CardFontId, font.isPro, font.label)
                        }
                        className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg border py-1.5 px-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className="text-sm font-semibold leading-none"
                          style={{ fontFamily: font.cssFamily }}
                        >
                          Aa
                        </span>
                        <span className="mt-1 flex items-center gap-1 text-[10px] font-medium truncate max-w-full">
                          {locked && <Lock className="h-2.5 w-2.5 shrink-0" />}
                          <span className="truncate">{font.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {customFonts.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <Type className="h-3 w-3" /> Uploaded Fonts
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {customFonts.map((cf) => {
                        const active = card.customFontFamily === cf.family;
                        return (
                          <div
                            key={cf.id}
                            className={`inline-flex items-center rounded-lg border text-[11px] ${
                              active
                                ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onChange({ customFontFamily: cf.family })}
                              className="px-2.5 py-1 font-medium cursor-pointer"
                              style={{ fontFamily: `"${cf.family}", sans-serif` }}
                            >
                              {cf.name}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${cf.name}`}
                              onClick={() => {
                                removeCustomFont(cf.id);
                                setCustomFonts(getStoredCustomFonts());
                                if (card.customFontFamily === cf.family) {
                                  onChange({ customFontFamily: '' });
                                }
                              }}
                              className="pr-2 pl-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

              {/* 4. Positioning & Layering */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPositioningOpen((prev) => !prev)}
                    className="flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md flex-1 min-w-0"
                    aria-expanded={positioningOpen}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
                    <span className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      Positioning & Layering
                    </span>
                    {!positioningOpen && (
                      <span className="text-[11px] text-zinc-500 truncate">
                        · {layout.textAlign} · {Math.round(layout.fontScale * 100)}%
                      </span>
                    )}
                    <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ml-auto shrink-0 ${positioningOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {brandKit && (brandKit.brandName || brandKit.watermarkText) && (
                    <button
                      type="button"
                      onClick={handleApplyBrandKit}
                      className="text-[11px] font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Apply Brand Kit
                    </button>
                  )}
                </div>

                {positioningOpen && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                  <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                    {(
                      [
                        { id: 'left', Icon: AlignLeft, proOnly: false },
                        { id: 'center', Icon: AlignCenter, proOnly: false },
                        { id: 'right', Icon: AlignRight, proOnly: true },
                      ] as const
                    ).map(({ id, Icon, proOnly }) => {
                      const active = layout.textAlign === id;
                      const locked = proOnly && !isPro;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-label={`Align ${id}`}
                          onClick={() => {
                            if (locked) {
                              setProPrompt('Right alignment is part of Pro layout positioning.');
                              return;
                            }
                            updateLayout({
                              textAlign: id,
                              headlineAlign: undefined,
                              bodyAlign: undefined,
                            });
                          }}
                          className={`flex flex-1 min-h-[32px] items-center justify-center gap-0.5 rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {locked && <Lock className="h-2.5 w-2.5" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                    {(['top', 'center', 'bottom'] as CardVerticalAlign[]).map((v) => {
                      const active = layout.verticalAlign === v;
                      const locked = v !== 'center' && !isPro;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            if (locked) {
                              setProPrompt('Top and bottom vertical anchors require Pro.');
                              return;
                            }
                            updateLayout({ verticalAlign: v });
                          }}
                          className={`flex flex-1 min-h-[32px] items-center justify-center gap-0.5 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                          }`}
                        >
                          {locked && <Lock className="h-2.5 w-2.5" />}
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <AppSelect
                    aria-label="Padding scale"
                    menuTitle="Padding scale"
                    value={layout.paddingScale}
                    onChange={(e) => {
                      const val = e.target.value as CardPaddingScale;
                      if (val !== 'balanced' && !isPro) {
                        setProPrompt('Compact and Airy padding scales require Pro.');
                        return;
                      }
                      updateLayout({ paddingScale: val });
                    }}
                    className="min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                  >
                    <option value="balanced">Padding: Balanced</option>
                    <option value="compact">Padding: Compact {!isPro ? '(Pro)' : ''}</option>
                    <option value="airy">Padding: Airy {!isPro ? '(Pro)' : ''}</option>
                  </AppSelect>

                  <AppSelect
                    aria-label="Accent layer"
                    menuTitle="Accent layer"
                    value={layout.accentStyle}
                    onChange={(e) => {
                      const val = e.target.value as CardAccentStyle;
                      if ((val === 'quotes' || val === 'frame') && !isPro) {
                        setProPrompt('Editorial quote marks and inner frame layers require Pro.');
                        return;
                      }
                      updateLayout({ accentStyle: val });
                    }}
                    className="min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                  >
                    <option value="bar">Accent: Bar</option>
                    <option value="none">Accent: None</option>
                    <option value="quotes">Accent: Quote Mark {!isPro ? '(Pro)' : ''}</option>
                    <option value="frame">Accent: Inner Frame {!isPro ? '(Pro)' : ''}</option>
                  </AppSelect>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <AppSelect
                    aria-label="Background atmosphere pattern"
                    menuTitle="Background pattern"
                    value={layout.patternOverlay}
                    onChange={(e) =>
                      updateLayout({ patternOverlay: e.target.value as CardPatternOverlay })
                    }
                    className="min-h-[36px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                  >
                    <option value="auto">Pattern: Theme Auto</option>
                    <option value="snow">Pattern: Winter Snow</option>
                    <option value="sparkles">Pattern: Festive Sparkles</option>
                    <option value="grid">Pattern: Blueprint Grid</option>
                    <option value="none">Pattern: Clean None</option>
                  </AppSelect>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span className="whitespace-nowrap">Type scale</span>
                    <input
                      type="range"
                      min={0.85}
                      max={1.25}
                      step={0.05}
                      aria-label="Type scale"
                      value={layout.fontScale}
                      onChange={(e) => {
                        if (!isPro) {
                          setProPrompt('Fine type scaling requires a Pro workspace.');
                          return;
                        }
                        updateLayout({ fontScale: Number(e.target.value) });
                      }}
                      className="w-24 accent-zinc-900 dark:accent-white cursor-pointer"
                    />
                    <span className="font-mono tabular-nums w-9 text-right">
                      {Math.round(layout.fontScale * 100)}%
                    </span>
                  </div>
                </div>

                {/* Smart Auto-Layout & Readability Check (#5) */}
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                      <Wand2 className="h-3.5 w-3.5" />
                      Readability &amp; Rebalance
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        readability.grade === 'Warning'
                          ? 'text-amber-700 dark:text-amber-300 font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {readability.contrastRatio.toFixed(1)}:1 · {readability.grade} · {readability.crowding}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {readability.hint}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {REBALANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyRebalancePreset(preset.id)}
                        className="min-h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-800 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:border-zinc-600 cursor-pointer whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                  </div>
                )}
              </div>

              {/* 5. Visibility & Permanent Attribution */}
              <div className="p-4 sm:p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setVisibilityOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md"
                  aria-expanded={visibilityOpen}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Eye className="h-3.5 w-3.5 text-zinc-500" />
                    <span className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      Visibility &amp; Attribution
                    </span>
                    {!visibilityOpen && (
                      <span className="text-[11px] text-zinc-500">
                        ·{' '}
                        {card.visibility === 'public'
                          ? 'Public'
                          : card.visibility === 'close_friends'
                            ? 'Close Friends'
                            : card.visibility === 'early_access'
                              ? 'Early Access'
                              : 'Private'}
                      </span>
                    )}
                  </div>
                  <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 shrink-0 ${visibilityOpen ? 'rotate-180' : ''}`} />
                </button>

                {visibilityOpen && (
                  <div className="space-y-4 pt-1">
                    <fieldset>
                      <legend className="sr-only">
                        Visibility
                      </legend>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        {([
                          { value: 'private', label: 'Private', Icon: EyeOff, personalOnly: false },
                          { value: 'public', label: 'Public', Icon: Eye, personalOnly: false },
                          { value: 'close_friends', label: 'Close Friends', Icon: Users, personalOnly: true },
                          { value: 'early_access', label: 'Early Access', Icon: Sparkles, personalOnly: true },
                        ] as const).map(({ value, label, Icon, personalOnly }) => {
                          const active = (card.visibility || 'private') === value;
                          const isTeamCard = Boolean(activeTeamId || card.teamId);
                          const disabled = personalOnly && (!serverToken || isTeamCard);
                          return (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={active}
                              disabled={disabled}
                              title={
                                disabled
                                  ? isTeamCard
                                    ? 'Close Friends sharing is available for personal cards only.'
                                    : 'Sign in to share with your Close Friends.'
                                  : undefined
                              }
                              onClick={() => onChange({ visibility: value })}
                              className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                active
                                  ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {card.visibility === 'public'
                          ? 'Public cards appear in Explore & on your Creator Profile.'
                          : card.visibility === 'close_friends'
                            ? 'Close Friends cards are shared exclusively with your accepted Close Friends.'
                            : card.visibility === 'early_access'
                              ? 'Early Access cards appear in your Close Friends feed before public release.'
                              : 'Private cards stay exclusively in your dashboard.'}
                        {Boolean(activeTeamId || card.teamId) && (
                          <span className="block text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                            Close Friends &amp; Early Access are available for personal cards only.
                          </span>
                        )}
                      </p>
                    </fieldset>

                    <div className="pt-3 border-t border-zinc-200 dark:border-[#27272A] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          Permanent attribution mark
                        </div>
                        <div className="truncate font-mono text-[11px] text-zinc-500">
                          LogToCard · Kontyra
                        </div>
                      </div>
                      {activeWatermarkText || activeBrandName ? (
                        <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300 truncate max-w-[140px]">
                          + {activeBrandName || activeWatermarkText}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={onNavigateAccount}
                          className="text-[11px] font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {isPro ? 'Edit Brand Kit' : 'Add Brand Kit (Pro)'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Publish Template Modal */}
        <AnimatePresence>
          {showPublishModal && (
            <motion.div
              key="publish-template-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MOTION_FAST}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            >
              <motion.form
                key="publish-template-form"
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={MOTION_BASE}
                onSubmit={(e) => void handlePublishTemplate(e)}
                className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-[#27272A] dark:bg-[#121215] space-y-4"
              >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                  Publish to Template Marketplace
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  className="rounded-lg p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Weekly Engineering Ship"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Category
                </label>
                <AppSelect
                  aria-label="Template category"
                  menuTitle="Template category"
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                >
                  <option value="Community">Community</option>
                  <option value="Announcement">Announcement</option>
                  <option value="Greeting">Greeting</option>
                  <option value="Editorial">Editorial</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Product">Product</option>
                  <option value="Milestone">Milestone</option>
                  <option value="Social">Social</option>
                  <option value="Education">Education</option>
                  <option value="Quote">Quote</option>
                  <option value="Event">Event</option>
                  <option value="Minimal">Minimal</option>
                  <option value="Bold">Bold</option>
                  <option value="Typography">Typography</option>
                  <option value="Photographic">Photographic</option>
                  <option value="Editorial Style">Editorial Style</option>
                  <option value="Geometric">Geometric</option>
                </AppSelect>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={140}
                  value={tplDescription}
                  onChange={(e) => setTplDescription(e.target.value)}
                  placeholder="Crisp layout for weekly product updates..."
                  className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={publishingTpl || tplName.trim().length < 2}
                  className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 disabled:opacity-50 cursor-pointer"
                >
                  {publishingTpl ? 'Publishing...' : 'Publish Template'}
                </button>
              </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>

        <CarouselBuilderModal
          open={carouselOpen}
          onClose={() => setCarouselOpen(false)}
          baseCard={card}
          initialRawText={carouselSeedText}
          customWatermark={activeWatermarkText || undefined}
          brandName={activeBrandName || undefined}
          brandAccentColor={activeBrandAccent}
          brandLogoUrl={activeBrandLogo}
          ownerBadge={ownerBadge}
        />

        <DraftQueueModal
          open={draftQueueOpen}
          onClose={() => setDraftQueueOpen(false)}
          currentCard={card}
          onLoadCardIntoStudio={(loaded) => onChange(loaded)}
          customWatermark={activeWatermarkText || undefined}
          brandName={activeBrandName || undefined}
          brandAccentColor={activeBrandAccent}
          brandLogoUrl={activeBrandLogo}
          ownerBadge={ownerBadge}
        />

        <LinkImportModal
          open={linkImportOpen}
          onClose={() => setLinkImportOpen(false)}
          serverToken={serverToken ?? null}
          onApplyToCard={({ headline, quote, author, ctaUrl }) =>
            onChange({
              quote: quote.slice(0, 260),
              author: author.slice(0, 48),
              mode: 'announcement',
              modeMeta: {
                ...(card.modeMeta || {}),
                headline:
                  headline !== undefined ? headline.slice(0, 90) : card.modeMeta?.headline,
                badge: 'From Link',
                ctaText: 'Read more →',
                ctaUrl,
              },
            })
          }
          onSendToCarousel={(rawText) => {
            setCarouselSeedText(rawText);
            setCarouselOpen(true);
          }}
          onNavigateSignIn={onNavigateSignIn}
        />
      </div>
    </section>
  );
};
