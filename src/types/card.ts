export type CardThemeId =
  | 'midnight-dark'
  | 'warm-paper'
  | 'glass-gradient'
  | 'bold-monochrome'
  | 'ocean-dusk'
  | 'citrus-pop'
  | 'blueprint'
  | 'rose-clay';

export type CardFontId = 'sans' | 'serif' | 'mono' | 'book' | 'condensed';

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
  'ocean-dusk': {
    id: 'ocean-dusk',
    name: 'Ocean Dusk',
    shortName: 'Ocean',
    description: 'Deep teal and blue gradient with a cool, cinematic contrast.',
    swatchClass: 'bg-gradient-to-br from-[#164E63] to-[#082F49] ring-1 ring-cyan-200/30',
    previewBgClass: 'bg-gradient-to-br from-[#164E63] via-[#0F3B4B] to-[#082F49]',
    previewBorderClass: 'border-cyan-100/25',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-cyan-100/75',
    dividerClass: 'border-cyan-100/20',
    accentBarColor: '#67E8F9',
  },
  'citrus-pop': {
    id: 'citrus-pop',
    name: 'Citrus Pop',
    shortName: 'Citrus',
    description: 'A bright sunlit yellow-green wash with crisp ink contrast.',
    swatchClass: 'bg-gradient-to-br from-[#FDE68A] to-[#A3C76A] ring-1 ring-lime-900/20',
    previewBgClass: 'bg-gradient-to-br from-[#FDE68A] via-[#E8D987] to-[#A3C76A]',
    previewBorderClass: 'border-lime-950/20',
    quoteTextClass: 'text-[#1E2712]',
    metaTextClass: 'text-[#465337]',
    dividerClass: 'border-[#26351C]/20',
    accentBarColor: '#506B2A',
  },
  blueprint: {
    id: 'blueprint',
    name: 'Blue Print',
    shortName: 'Blueprint',
    description: 'Technical midnight blue with bright drafting-line accents.',
    swatchClass: 'bg-[#183B68] ring-1 ring-sky-200/35',
    previewBgClass: 'bg-[#183B68]',
    previewBorderClass: 'border-sky-100/30',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-sky-100/75',
    dividerClass: 'border-sky-100/25',
    accentBarColor: '#7DD3FC',
  },
  'rose-clay': {
    id: 'rose-clay',
    name: 'Rose Clay',
    shortName: 'Rose',
    description: 'Soft clay and blush gradient for warm editorial notes.',
    swatchClass: 'bg-gradient-to-br from-[#F6D8CE] to-[#D99A89] ring-1 ring-rose-950/20',
    previewBgClass: 'bg-gradient-to-br from-[#F6D8CE] via-[#EAC2B0] to-[#D99A89]',
    previewBorderClass: 'border-rose-950/20',
    quoteTextClass: 'text-[#34201E]',
    metaTextClass: 'text-[#65443D]',
    dividerClass: 'border-[#51332D]/20',
    accentBarColor: '#8D5145',
  },
};

export const CARD_THEME_LIST: CardThemeConfig[] = [
  CARD_THEMES['midnight-dark'],
  CARD_THEMES['warm-paper'],
  CARD_THEMES['glass-gradient'],
  CARD_THEMES['bold-monochrome'],
  CARD_THEMES['ocean-dusk'],
  CARD_THEMES['citrus-pop'],
  CARD_THEMES.blueprint,
  CARD_THEMES['rose-clay'],
];

export const CARD_FONTS: { id: CardFontId; label: string; cssFamily: string }[] = [
  { id: 'sans', label: 'Geometric', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'serif', label: 'Editorial', cssFamily: '"Playfair Display", Georgia, serif' },
  { id: 'mono', label: 'Monospace', cssFamily: '"JetBrains Mono", monospace' },
  { id: 'book', label: 'Book Serif', cssFamily: 'Georgia, "Times New Roman", serif' },
  { id: 'condensed', label: 'Condensed', cssFamily: '"Arial Narrow", Arial, sans-serif' },
];
