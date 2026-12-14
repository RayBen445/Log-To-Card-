export type CardThemeId =
  | 'midnight-dark'
  | 'warm-paper'
  | 'glass-gradient'
  | 'bold-monochrome';

export type CardFontId = 'sans' | 'serif' | 'mono';

export type CardAspectRatio = '1:1' | '16:9';

export type CardVisibility = 'private' | 'public';

export interface CardThemeConfig {
  id: CardThemeId;
  name: string;
  shortName: string;
  description: string;
  swatchClass: string;
  previewBgClass: string;
  previewBorderClass: string;
  quoteTextClass: string;
  metaTextClass: string;
  dividerClass: string;
  accentBarColor: string;
}

export interface CardState {
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  showWatermark: boolean;
  visibility?: CardVisibility;
}

export const CARD_THEMES: Record<CardThemeId, CardThemeConfig> = {
  'midnight-dark': {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    shortName: 'Midnight',
    description: 'Deep obsidian surface with crisp white typography and subtle hairline framing.',
    swatchClass: 'bg-[#09090B] ring-1 ring-zinc-400/50',
    previewBgClass: 'bg-[#09090B]',
    previewBorderClass: 'border-[#27272A]',
    quoteTextClass: 'text-[#FAFAFA]',
    metaTextClass: 'text-zinc-400',
    dividerClass: 'border-white/12',
    accentBarColor: '#FAFAFA',
  },
  'warm-paper': {
    id: 'warm-paper',
    name: 'Warm Editorial Paper',
    shortName: 'Paper',
    description: 'Tactile archival stock with deep charcoal ink for essays and book highlights.',
    swatchClass: 'bg-[#F5F1E8] ring-1 ring-black/20',
    previewBgClass: 'bg-[#F5F1E8]',
    previewBorderClass: 'border-[#DDD4C2]',
    quoteTextClass: 'text-[#181613]',
    metaTextClass: 'text-[#6A6358]',
    dividerClass: 'border-[#181613]/15',
    accentBarColor: '#3F3A34',
  },
  'glass-gradient': {
    id: 'glass-gradient',
    name: 'Sleek Glass Gradient',
    shortName: 'Glass',
    description: 'Layered monochrome graphite wash with frosted specular glass framing.',
    swatchClass: 'bg-gradient-to-br from-[#3F3F46] via-[#18181B] to-[#09090B] ring-1 ring-white/30',
    previewBgClass: 'bg-gradient-to-br from-[#27272A] via-[#121215] to-[#09090B]',
    previewBorderClass: 'border-white/20',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-zinc-300',
    dividerClass: 'border-white/15',
    accentBarColor: '#E4E4E7',
  },
  'bold-monochrome': {
    id: 'bold-monochrome',
    name: 'Bold Monochrome',
    shortName: 'Mono',
    description: 'Stark high-contrast Swiss print layout built for sharp technical statements.',
    swatchClass: 'bg-white ring-1 ring-zinc-900/40',
    previewBgClass: 'bg-white',
    previewBorderClass: 'border-zinc-950',
    quoteTextClass: 'text-zinc-950',
    metaTextClass: 'text-zinc-600',
    dividerClass: 'border-zinc-950/20',
    accentBarColor: '#09090B',
  },
};

export const CARD_THEME_LIST: CardThemeConfig[] = [
  CARD_THEMES['midnight-dark'],
  CARD_THEMES['warm-paper'],
  CARD_THEMES['glass-gradient'],
  CARD_THEMES['bold-monochrome'],
];

export const CARD_FONTS: { id: CardFontId; label: string; cssFamily: string }[] = [
  { id: 'sans', label: 'Geometric', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'serif', label: 'Editorial', cssFamily: '"Playfair Display", Georgia, serif' },
  { id: 'mono', label: 'Monospace', cssFamily: '"JetBrains Mono", monospace' },
];
