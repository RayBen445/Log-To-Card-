import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Paintbrush,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AppSelect } from './AppSelect';
import {
  applyCardTextRangeStyle,
  CARD_FONTS,
  CardTextLayer,
  normalizeCardTextLayers,
  normalizeCardTextRangeStyles,
  remapCardTextRangeStyles,
} from '../types/card';

interface TextLayersPanelProps {
  layers: CardTextLayer[];
  onChange: (layers: CardTextLayer[]) => void;
  isPro: boolean;
  onRequestPro: () => void;
}

function createTextLayer(): CardTextLayer {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `layer-${Date.now()}`;
  const index = Date.now() % 1000;
  return {
    id,
    name: `Text ${index}`,
    text: 'Add your text',
    font: 'sans',
    fontSize: 5,
    color: '#FFFFFF',
    x: 50,
    y: 50,
    rotation: 0,
    opacity: 1,
    align: 'center',
    bold: true,
    italic: false,
    letterSpacing: 0,
    lineHeight: 1.2,
    visible: true,
    locked: false,
  };
}

const fieldClass =
  'min-h-9 min-w-0 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white';
const labelClass = 'grid min-w-0 gap-1 text-[11px] text-zinc-500';
const COLOR_PALETTE = [
  '#FFFFFF',
  '#09090B',
  '#F87171',
  '#FB923C',
  '#FACC15',
  '#4ADE80',
  '#22D3EE',
  '#60A5FA',
  '#A78BFA',
  '#F472B6',
];
const TYPOGRAPHY_PRESETS_KEY = 'logtocard-text-typography-presets-v1';
type TypographyStyle = Pick<
  CardTextLayer,
  | 'font'
  | 'customFontFamily'
  | 'fontSize'
  | 'fontWeight'
  | 'color'
  | 'gradient'
  | 'opacity'
  | 'align'
  | 'bold'
  | 'italic'
  | 'letterSpacing'
  | 'lineHeight'
  | 'shadow'
  | 'outline'
>;
interface TypographyPreset {
  id: string;
  name: string;
  style: TypographyStyle;
}

function getTypographyStyle(layer: CardTextLayer): TypographyStyle {
  return {
    font: layer.font,
    customFontFamily: layer.customFontFamily,
    fontSize: layer.fontSize,
    fontWeight: layer.fontWeight,
    color: layer.color,
    gradient: layer.gradient ? { ...layer.gradient } : undefined,
    opacity: layer.opacity,
    align: layer.align,
    bold: layer.bold,
    italic: layer.italic,
    letterSpacing: layer.letterSpacing,
    lineHeight: layer.lineHeight,
    shadow: layer.shadow ? { ...layer.shadow } : undefined,
    outline: layer.outline ? { ...layer.outline } : undefined,
  };
}

function colorToRgb(color: string): [number, number, number] {
  const match = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  return match
    ? [
        parseInt(match[1], 16),
        parseInt(match[2], 16),
        parseInt(match[3], 16),
      ]
    : [255, 255, 255];
}

function rgbToColor(red: number, green: number, blue: number): string {
  return `#${[red, green, blue]
    .map((channel) => Math.min(255, Math.max(0, Math.round(channel))).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

export const TextLayersPanel: React.FC<TextLayersPanelProps> = ({
  layers,
  onChange,
  isPro,
  onRequestPro,
}) => {
  const [panelOpen, setPanelOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(layers[0]?.id || '');
  const [textSelection, setTextSelection] = useState({ start: 0, end: 0 });
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [rangeColor, setRangeColor] = useState('#FFFFFF');
  const [presetName, setPresetName] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [presets, setPresets] = useState<TypographyPreset[]>([]);
  const [presetsLoaded, setPresetsLoaded] = useState(false);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<
    Partial<
      Pick<
        CardTextLayer,
        | 'font'
        | 'customFontFamily'
        | 'fontSize'
        | 'fontWeight'
        | 'color'
        | 'gradient'
        | 'opacity'
        | 'align'
        | 'bold'
        | 'italic'
        | 'letterSpacing'
        | 'lineHeight'
        | 'shadow'
        | 'outline'
      >
    > | null
  >(null);
  const selected = useMemo(
    () => layers.find((layer) => layer.id === selectedId) || layers[0],
    [layers, selectedId]
  );

  useEffect(() => {
    if (!layers.some((layer) => layer.id === selectedId)) {
      setSelectedId(layers[0]?.id || '');
    }
  }, [layers, selectedId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(TYPOGRAPHY_PRESETS_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setPresets(
            parsed.slice(0, 30).flatMap((item): TypographyPreset[] => {
              if (!item || typeof item !== 'object') return [];
              const value = item as Record<string, unknown>;
              if (
                typeof value['id'] !== 'string' ||
                typeof value['name'] !== 'string' ||
                !value['style'] ||
                typeof value['style'] !== 'object'
              ) {
                return [];
              }
              const normalized = normalizeCardTextLayers([
                { id: 'preset', text: 'preset', ...(value['style'] as object) },
              ])[0];
              if (!normalized) return [];
              return [{
                id: value['id'].slice(0, 64),
                name: value['name'].trim().slice(0, 40),
                style: getTypographyStyle(normalized),
              }];
            })
          );
        }
      }
    } catch (error) {
      console.warn('Unable to load saved typography presets.', error);
    } finally {
      setPresetsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!presetsLoaded) return;
    try {
      localStorage.setItem(TYPOGRAPHY_PRESETS_KEY, JSON.stringify(presets));
    } catch (error) {
      console.error('Unable to save typography presets.', error);
    }
  }, [presets, presetsLoaded]);

  const updateSelected = (patch: Partial<CardTextLayer>) => {
    if (!selected || selected.locked) return;
    onChange(layers.map((layer) => (layer.id === selected.id ? { ...layer, ...patch } : layer)));
  };

  const updateText = (text: string) => {
    if (!selected || selected.locked) return;
    updateSelected({
      text,
      textStyles: remapCardTextRangeStyles(
        selected.textStyles,
        selected.text,
        text
      ),
    });
  };

  const applyRangeStyle = (
    patch: {
      color?: string;
      opacity?: number;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      highlightColor?: string;
    }
  ) => {
    if (!selected || selected.locked || textSelection.start === textSelection.end) return;
    if (patch.color) setRangeColor(patch.color.toUpperCase());
    updateSelected({
      textStyles: applyCardTextRangeStyle(
        selected.textStyles,
        selected.text.length,
        textSelection.start,
        textSelection.end,
        patch
      ),
    });
  };

  const toggleRangeStyle = (key: 'bold' | 'italic' | 'underline') => {
    if (!selected || textSelection.start === textSelection.end) return;
    const styles = normalizeCardTextRangeStyles(
      selected.textStyles,
      selected.text.length
    );
    const everySelectedCharHasStyle = Array.from(
      { length: textSelection.end - textSelection.start },
      (_, index) => textSelection.start + index
    ).every((index) =>
      styles.some(
        (style) =>
          style.start <= index &&
          style.end > index &&
          style[key] === true
      )
    );
    applyRangeStyle({ [key]: !everySelectedCharHasStyle });
  };

  const rememberColor = (color: string) => {
    setRecentColors((colors) =>
      [color.toUpperCase(), ...colors.filter((item) => item !== color.toUpperCase())].slice(0, 6)
    );
  };

  const updateRgbChannel = (channelIndex: number, value: number) => {
    const rgb = colorToRgb(rangeColor);
    rgb[channelIndex] = Math.min(255, Math.max(0, value));
    const color = rgbToColor(...rgb);
    setRangeColor(color);
    applyRangeStyle({ color });
    rememberColor(color);
  };

  const saveTypographyPreset = () => {
    if (!selected || !presetName.trim()) return;
    const preset: TypographyPreset = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `preset-${Date.now()}`,
      name: presetName.trim().slice(0, 40),
      style: getTypographyStyle(selected),
    };
    setPresets((current) => [preset, ...current].slice(0, 30));
    setPresetName('');
  };

  const applyTypographyPreset = (preset: TypographyPreset) => {
    const presetFont = CARD_FONTS.find((font) => font.id === preset.style.font);
    if (presetFont?.isPro && !isPro) {
      onRequestPro();
      return;
    }
    updateSelected(preset.style);
  };

  const updateGradientStops = (
    stops: Array<{ color: string; position: number }>
  ) => {
    if (!selected?.gradient || stops.length < 2) return;
    updateSelected({
      gradient: {
        ...selected.gradient,
        from: stops[0].color,
        to: stops[stops.length - 1].color,
        stops,
      },
    });
  };

  const copySelectedStyle = () => {
    if (!selected) return;
    setCopiedStyle({
      font: selected.font,
      customFontFamily: selected.customFontFamily,
      fontSize: selected.fontSize,
      fontWeight: selected.fontWeight,
      color: selected.color,
      gradient: selected.gradient ? { ...selected.gradient } : undefined,
      opacity: selected.opacity,
      align: selected.align,
      bold: selected.bold,
      italic: selected.italic,
      letterSpacing: selected.letterSpacing,
      lineHeight: selected.lineHeight,
      shadow: selected.shadow ? { ...selected.shadow } : undefined,
      outline: selected.outline ? { ...selected.outline } : undefined,
    });
  };

  const addLayer = () => {
    const layer = createTextLayer();
    onChange([...layers, layer]);
    setSelectedId(layer.id);
    setPanelOpen(true);
  };

  const duplicateLayer = () => {
    if (!selected || layers.length >= 20) return;
    const duplicate = {
      ...selected,
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `layer-${Date.now()}`,
      name: `${selected.name} copy`.slice(0, 48),
      x: Math.min(95, selected.x + 3),
      y: Math.min(95, selected.y + 3),
      locked: false,
    };
    const index = layers.findIndex((layer) => layer.id === selected.id);
    const next = [...layers];
    next.splice(index + 1, 0, duplicate);
    onChange(next);
    setSelectedId(duplicate.id);
  };

  const moveLayer = (offset: -1 | 1) => {
    if (!selected) return;
    const index = layers.findIndex((layer) => layer.id === selected.id);
    const target = index + offset;
    if (target < 0 || target >= layers.length) return;
    const next = [...layers];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const removeLayer = () => {
    if (!selected || selected.locked) return;
    const index = layers.findIndex((layer) => layer.id === selected.id);
    const next = layers.filter((layer) => layer.id !== selected.id);
    onChange(next);
    setSelectedId(next[Math.max(0, index - 1)]?.id || next[0]?.id || '');
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-[#27272A]">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPanelOpen((prev) => !prev)}
          aria-expanded={panelOpen}
          className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer focus-visible:outline-none"
        >
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">Text layers</h3>
            <p className="mt-0.5 text-[11px] text-zinc-500 truncate">
              {panelOpen
                ? 'Add and arrange up to 20 independent text elements.'
                : layers.length > 0
                  ? `${layers.length} active text layer${layers.length === 1 ? '' : 's'}`
                  : 'Collapsed · 0 text layers'}
            </p>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ml-auto mr-1 shrink-0 ${
              panelOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {panelOpen && (
          <button
            type="button"
            disabled={layers.length >= 20}
            onClick={addLayer}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
          >
            <Plus className="size-3.5" /> Add text
          </button>
        )}
      </header>

      {panelOpen && layers.length === 0 && (
        <div className="flex items-center justify-between rounded-lg border border-dashed border-zinc-300 px-3 py-3 text-xs text-zinc-500 dark:border-zinc-700">
          <span>No custom text layers added yet.</span>
          <button
            type="button"
            onClick={addLayer}
            className="inline-flex items-center gap-1 font-semibold text-zinc-950 dark:text-white cursor-pointer"
          >
            <Plus className="size-3.5" /> Add first layer
          </button>
        </div>
      )}

      {panelOpen && layers.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5" aria-label="Text layer list">
            {layers.map((layer, index) => (
              <button
                key={layer.id}
                type="button"
                aria-pressed={selected?.id === layer.id}
                onClick={() => setSelectedId(layer.id)}
                className={`inline-flex min-h-8 max-w-full items-center gap-1 rounded-lg border px-2 text-[11px] ${
                  selected?.id === layer.id
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                    : 'border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-300'
                }`}
              >
                {layer.visible ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                <span className="max-w-28 truncate">{layer.name || `Text ${index + 1}`}</span>
                {layer.locked && <Lock className="size-3" />}
              </button>
            ))}
          </div>

          {selected && (
            <div className="space-y-3 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Selected layer
                </span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => moveLayer(-1)} disabled={layers[0]?.id === selected.id} aria-label="Move layer backward" className="rounded-md border border-zinc-200 p-1.5 disabled:opacity-40 dark:border-[#27272A]"><ArrowUp className="size-3.5" /></button>
                  <button type="button" onClick={() => moveLayer(1)} disabled={layers[layers.length - 1]?.id === selected.id} aria-label="Move layer forward" className="rounded-md border border-zinc-200 p-1.5 disabled:opacity-40 dark:border-[#27272A]"><ArrowDown className="size-3.5" /></button>
                  <button type="button" onClick={() => updateSelected({ visible: !selected.visible })} aria-label={selected.visible ? 'Hide layer' : 'Show layer'} className="rounded-md border border-zinc-200 p-1.5 dark:border-[#27272A]">{selected.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}</button>
                  <button type="button" onClick={() => selected.locked ? onChange(layers.map((layer) => layer.id === selected.id ? { ...layer, locked: false } : layer)) : updateSelected({ locked: true })} aria-label={selected.locked ? 'Unlock layer' : 'Lock layer'} className="rounded-md border border-zinc-200 p-1.5 dark:border-[#27272A]">{selected.locked ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />}</button>
                  <button type="button" onClick={duplicateLayer} disabled={layers.length >= 20} aria-label="Duplicate layer" className="rounded-md border border-zinc-200 p-1.5 disabled:opacity-40 dark:border-[#27272A]"><Copy className="size-3.5" /></button>
                  <button type="button" onClick={copySelectedStyle} aria-label="Copy layer style" title="Copy style" className="rounded-md border border-zinc-200 p-1.5 dark:border-[#27272A]"><Paintbrush className="size-3.5" /></button>
                  <button type="button" onClick={() => copiedStyle && updateSelected(copiedStyle)} disabled={!copiedStyle || selected.locked} aria-label="Paste layer style" title="Paste style" className="rounded-md border border-zinc-200 p-1.5 disabled:opacity-40 dark:border-[#27272A]"><Paintbrush className="size-3.5 rotate-180" /></button>
                  <button type="button" onClick={removeLayer} disabled={selected.locked} aria-label="Delete layer" className="rounded-md border border-red-200 p-1.5 text-red-700 disabled:opacity-40 dark:border-red-900 dark:text-red-300"><Trash2 className="size-3.5" /></button>
                </div>
              </div>

              <fieldset disabled={selected.locked} className="grid gap-2 sm:grid-cols-2 disabled:opacity-60">
                <div className="grid gap-2 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <label className={labelClass}>
                    Typography preset
                    <AppSelect
                      aria-label="Typography preset"
                      menuTitle="Typography preset"
                      className={fieldClass}
                      value={selectedPresetId}
                      onChange={(event) => {
                        setSelectedPresetId(event.target.value);
                        const preset = presets.find((item) => item.id === event.target.value);
                        if (preset) applyTypographyPreset(preset);
                      }}
                    >
                      <option value="">Apply saved preset…</option>
                      {presets.map((preset) => (
                        <option key={preset.id} value={preset.id}>{preset.name}</option>
                      ))}
                    </AppSelect>
                  </label>
                  <label className={labelClass}>
                    Save current styling
                    <input
                      className={fieldClass}
                      maxLength={40}
                      value={presetName}
                      onChange={(event) => setPresetName(event.target.value)}
                      placeholder="Preset name"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={
                      (!presetName.trim() || presets.length >= 30) &&
                      !selectedPresetId
                    }
                    onClick={() => {
                      if (selectedPresetId && !presetName.trim()) {
                        setPresets((current) =>
                          current.filter((preset) => preset.id !== selectedPresetId)
                        );
                        setSelectedPresetId('');
                      } else {
                        saveTypographyPreset();
                      }
                    }}
                    className="min-h-9 self-end rounded-lg border border-zinc-200 px-3 text-xs font-medium disabled:opacity-40 dark:border-[#27272A]"
                  >
                    {selectedPresetId && !presetName.trim() ? 'Remove preset' : 'Save preset'}
                  </button>
                </div>
                <label className={labelClass}>
                  Layer name
                  <input className={fieldClass} maxLength={48} value={selected.name} onChange={(event) => updateSelected({ name: event.target.value })} />
                </label>
                <label className={labelClass}>
                  Font
                  <AppSelect aria-label="Layer font" menuTitle="Layer font" className={fieldClass} value={selected.font} onChange={(event) => {
                    const font = CARD_FONTS.find((item) => item.id === event.target.value);
                    if (font?.isPro && !isPro) {
                      onRequestPro();
                      return;
                    }
                    updateSelected({ font: event.target.value as CardTextLayer['font'] });
                  }}>
                    {CARD_FONTS.map((font) => <option key={font.id} value={font.id}>{font.label}{font.isPro ? ' · Pro' : ''}</option>)}
                  </AppSelect>
                </label>
                <label className={`${labelClass} sm:col-span-2`}>
                  Text
                  <textarea
                    ref={textInputRef}
                    className={`${fieldClass} min-h-20 resize-y py-2`}
                    maxLength={1000}
                    value={selected.text}
                    onSelect={(event) =>
                      setTextSelection({
                        start: event.currentTarget.selectionStart,
                        end: event.currentTarget.selectionEnd,
                      })
                    }
                    onChange={(event) => {
                      updateText(event.currentTarget.value);
                      setTextSelection({
                        start: event.currentTarget.selectionStart,
                        end: event.currentTarget.selectionEnd,
                      });
                    }}
                  />
                  <span className="text-[10px] text-zinc-500">
                    Select a word or characters, then apply formatting.
                    {textSelection.end > textSelection.start
                      ? ` ${textSelection.end - textSelection.start} selected.`
                      : ' No text selected.'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      aria-label="Selected text colour"
                      type="color"
                      value={rangeColor}
                      onChange={(event) => {
                        applyRangeStyle({ color: event.target.value });
                        rememberColor(event.target.value);
                      }}
                      className="size-8 rounded border border-zinc-200 bg-white p-1 dark:border-[#27272A] dark:bg-[#09090B]"
                    />
                    <input
                      aria-label="Selected text HEX colour"
                      type="text"
                      inputMode="text"
                      maxLength={7}
                      value={rangeColor}
                      onChange={(event) => {
                        const value = event.target.value.toUpperCase();
                        setRangeColor(value);
                        if (/^#[\da-f]{6}$/i.test(value)) {
                          applyRangeStyle({ color: value });
                          rememberColor(value);
                        }
                      }}
                      className={`${fieldClass} w-24`}
                    />
                    <div className="inline-flex items-center gap-1">
                      {(['R', 'G', 'B'] as const).map((channel, index) => (
                        <label key={channel} className="grid gap-0.5 text-center text-[9px] text-zinc-500">
                          {channel}
                          <input
                            aria-label={`Selected text ${channel} value`}
                            type="number"
                            min={0}
                            max={255}
                            value={colorToRgb(rangeColor)[index]}
                            onChange={(event) =>
                              updateRgbChannel(index, Number(event.target.value))
                            }
                            className={`${fieldClass} w-12 px-1 text-center`}
                          />
                        </label>
                      ))}
                    </div>
                    {COLOR_PALETTE.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Apply ${color} text colour`}
                        title={color}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setRangeColor(color);
                          applyRangeStyle({ color });
                          rememberColor(color);
                        }}
                        className="size-6 rounded-full border border-zinc-300 dark:border-zinc-600"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                    {recentColors.map((color) => (
                      <button
                        key={`recent-${color}`}
                        type="button"
                        aria-label={`Apply recent ${color} text colour`}
                        title={`Recent ${color}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setRangeColor(color);
                          applyRangeStyle({ color });
                        }}
                        className="size-6 rounded-full border-2 border-sky-500"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => toggleRangeStyle('bold')}
                      disabled={textSelection.start === textSelection.end}
                      aria-label="Bold selected text"
                      className="min-h-8 rounded border border-zinc-200 px-2 text-xs font-bold disabled:opacity-40 dark:border-[#27272A]"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => toggleRangeStyle('italic')}
                      disabled={textSelection.start === textSelection.end}
                      aria-label="Italicize selected text"
                      className="min-h-8 rounded border border-zinc-200 px-2 text-xs italic disabled:opacity-40 dark:border-[#27272A]"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => toggleRangeStyle('underline')}
                      disabled={textSelection.start === textSelection.end}
                      aria-label="Underline selected text"
                      className="min-h-8 rounded border border-zinc-200 px-2 text-xs underline disabled:opacity-40 dark:border-[#27272A]"
                    >
                      U
                    </button>
                    <label className="inline-flex items-center gap-1 text-[10px] text-zinc-500">
                      Highlight
                      <input
                        aria-label="Selected text highlight colour"
                        type="color"
                        onChange={(event) =>
                          applyRangeStyle({ highlightColor: event.target.value })
                        }
                        className="size-7 rounded border border-zinc-200 bg-white p-1 dark:border-[#27272A] dark:bg-[#09090B]"
                      />
                    </label>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() =>
                        applyRangeStyle({
                          color: undefined,
                          opacity: undefined,
                          bold: undefined,
                          italic: undefined,
                          underline: undefined,
                          highlightColor: undefined,
                        })
                      }
                      disabled={textSelection.start === textSelection.end}
                      className="min-h-8 rounded border border-zinc-200 px-2 text-[10px] disabled:opacity-40 dark:border-[#27272A]"
                    >
                      Clear formatting
                    </button>
                  </div>
                  {textSelection.end > textSelection.start && (
                    <label className="grid max-w-xs gap-1 text-[10px] text-zinc-500">
                      Selection opacity
                      <input
                        aria-label="Selected text opacity"
                        type="range"
                        min={0}
                        max={100}
                        value={(() => {
                          const covering = normalizeCardTextRangeStyles(
                            selected.textStyles,
                            selected.text.length
                          ).find(
                            (style) =>
                              style.start <= textSelection.start &&
                              style.end >= textSelection.end
                          );
                          return Math.round((covering?.opacity ?? 1) * 100);
                        })()}
                        onChange={(event) =>
                          applyRangeStyle({ opacity: Number(event.target.value) / 100 })
                        }
                      />
                    </label>
                  )}
                </label>
                <label className={labelClass}>
                  Text colour
                  <span className="flex items-center gap-2">
                    <input type="color" value={selected.color} onChange={(event) => updateSelected({ color: event.target.value, gradient: undefined })} className="size-9 rounded border border-zinc-200 bg-white p-1 dark:border-[#27272A] dark:bg-[#09090B]" />
                    <input className={fieldClass} value={selected.color} maxLength={7} onChange={(event) => updateSelected({ color: event.target.value.toUpperCase(), gradient: undefined })} />
                  </span>
                </label>
                <label className={labelClass}>
                  Font size ({selected.fontSize.toFixed(1)}% of card width)
                  <input type="range" min={1} max={24} step={0.5} value={selected.fontSize} onChange={(event) => updateSelected({ fontSize: Number(event.target.value) })} />
                </label>
                <label className={labelClass}>
                  Font weight ({selected.fontWeight || (selected.bold ? 700 : 400)})
                  <input
                    type="range"
                    min={100}
                    max={900}
                    step={100}
                    value={selected.fontWeight || (selected.bold ? 700 : 400)}
                    onChange={(event) =>
                      updateSelected({ fontWeight: Number(event.target.value) })
                    }
                  />
                </label>
                <label className={labelClass}>
                  X position ({Math.round(selected.x)}%)
                  <input type="range" min={0} max={100} value={selected.x} onChange={(event) => updateSelected({ x: Number(event.target.value) })} />
                </label>
                <label className={labelClass}>
                  Y position ({Math.round(selected.y)}%)
                  <input type="range" min={0} max={100} value={selected.y} onChange={(event) => updateSelected({ y: Number(event.target.value) })} />
                </label>
                <label className={labelClass}>
                  Rotation ({Math.round(selected.rotation)}°)
                  <input type="range" min={-180} max={180} value={selected.rotation} onChange={(event) => updateSelected({ rotation: Number(event.target.value) })} />
                </label>
                <label className={labelClass}>
                  Opacity ({Math.round(selected.opacity * 100)}%)
                  <input type="range" min={0} max={100} value={selected.opacity * 100} onChange={(event) => updateSelected({ opacity: Number(event.target.value) / 100 })} />
                </label>
                <label className={labelClass}>
                  Alignment
                  <AppSelect aria-label="Text alignment" menuTitle="Alignment" className={fieldClass} value={selected.align} onChange={(event) => updateSelected({ align: event.target.value as CardTextLayer['align'] })}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </AppSelect>
                </label>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={selected.bold} onChange={(event) => updateSelected({ bold: event.target.checked, fontWeight: event.target.checked ? 700 : 400 })} /> Bold</label>
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={selected.italic} onChange={(event) => updateSelected({ italic: event.target.checked })} /> Italic</label>
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(selected.gradient)} onChange={(event) => updateSelected({ gradient: event.target.checked ? { type: 'linear', from: selected.color, to: '#FBBF24', angle: 0, stops: [{ color: selected.color, position: 0 }, { color: '#FBBF24', position: 100 }] } : undefined })} /> Gradient</label>
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(selected.shadow)} onChange={(event) => updateSelected({ shadow: event.target.checked ? { color: '#000000', blur: 8, offsetX: 2, offsetY: 2 } : undefined })} /> Shadow</label>
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(selected.outline)} onChange={(event) => updateSelected({ outline: event.target.checked ? { color: '#000000', width: 1 } : undefined })} /> Outline</label>
                </div>
                {selected.gradient && (
                  <>
                    <label className={labelClass}>
                      Gradient type
                      <AppSelect
                        aria-label="Gradient type"
                        menuTitle="Gradient type"
                        className={fieldClass}
                        value={selected.gradient.type || 'linear'}
                        onChange={(event) =>
                          updateSelected({
                            gradient: {
                              ...selected.gradient!,
                              type: event.target.value as 'linear' | 'radial',
                            },
                          })
                        }
                      >
                        <option value="linear">Linear</option>
                        <option value="radial">Radial</option>
                      </AppSelect>
                    </label>
                    <label className={labelClass}>
                      Gradient opacity ({Math.round((selected.gradient.opacity ?? 1) * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((selected.gradient.opacity ?? 1) * 100)}
                        onChange={(event) =>
                          updateSelected({
                            gradient: {
                              ...selected.gradient!,
                              opacity: Number(event.target.value) / 100,
                            },
                          })
                        }
                      />
                    </label>
                    {selected.gradient.type !== 'radial' && (
                      <label className={labelClass}>
                        Gradient angle ({selected.gradient.angle}°)
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={selected.gradient.angle}
                          onChange={(event) =>
                            updateSelected({
                              gradient: {
                                ...selected.gradient!,
                                angle: Number(event.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    )}
                    <div className="space-y-2 sm:col-span-2">
                      {(selected.gradient.stops || [
                        { color: selected.gradient.from, position: 0 },
                        { color: selected.gradient.to, position: 100 },
                      ]).map((stop, index, stops) => (
                        <div
                          key={`gradient-stop-${index}`}
                          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2"
                        >
                          <label className={labelClass}>
                            Stop {index + 1}
                            <input
                              type="color"
                              value={stop.color}
                              onChange={(event) =>
                                updateGradientStops(
                                  stops.map((item, stopIndex) =>
                                    stopIndex === index
                                      ? { ...item, color: event.target.value }
                                      : item
                                  )
                                )
                              }
                              className="h-9 w-12 rounded border border-zinc-200 p-1 dark:border-[#27272A]"
                            />
                          </label>
                          <label className={labelClass}>
                            Position ({Math.round(stop.position)}%)
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={stop.position}
                              onChange={(event) =>
                                updateGradientStops(
                                  stops.map((item, stopIndex) =>
                                    stopIndex === index
                                      ? { ...item, position: Number(event.target.value) }
                                      : item
                                  )
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            aria-label={`Remove gradient stop ${index + 1}`}
                            disabled={stops.length <= 2}
                            onClick={() =>
                              updateGradientStops(
                                stops.filter((_, stopIndex) => stopIndex !== index)
                              )
                            }
                            className="min-h-9 rounded border border-zinc-200 px-2 text-xs disabled:opacity-40 dark:border-[#27272A]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        disabled={(selected.gradient.stops?.length || 2) >= 8}
                        onClick={() => {
                          const stops = selected.gradient!.stops || [
                            { color: selected.gradient!.from, position: 0 },
                            { color: selected.gradient!.to, position: 100 },
                          ];
                          updateGradientStops([
                            ...stops.slice(0, -1),
                            {
                              color: '#FFFFFF',
                              position: Math.round(
                                (stops[stops.length - 1].position +
                                  stops[stops.length - 2].position) /
                                  2
                              ),
                            },
                            stops[stops.length - 1],
                          ]);
                        }}
                        className="min-h-8 rounded border border-zinc-200 px-2 text-[10px] disabled:opacity-40 dark:border-[#27272A]"
                      >
                        Add colour stop
                      </button>
                    </div>
                  </>
                )}
                {selected.shadow && (
                  <>
                    <label className={labelClass}>Shadow colour<input type="color" value={selected.shadow.color} onChange={(event) => updateSelected({ shadow: { ...selected.shadow!, color: event.target.value } })} className="h-9 w-full rounded border border-zinc-200 p-1 dark:border-[#27272A]" /></label>
                    <label className={labelClass}>Shadow blur ({selected.shadow.blur}px)<input type="range" min={0} max={40} value={selected.shadow.blur} onChange={(event) => updateSelected({ shadow: { ...selected.shadow!, blur: Number(event.target.value) } })} /></label>
                    <label className={labelClass}>Shadow X offset ({selected.shadow.offsetX}px)<input type="range" min={-40} max={40} value={selected.shadow.offsetX} onChange={(event) => updateSelected({ shadow: { ...selected.shadow!, offsetX: Number(event.target.value) } })} /></label>
                    <label className={labelClass}>Shadow Y offset ({selected.shadow.offsetY}px)<input type="range" min={-40} max={40} value={selected.shadow.offsetY} onChange={(event) => updateSelected({ shadow: { ...selected.shadow!, offsetY: Number(event.target.value) } })} /></label>
                  </>
                )}
                {selected.outline && (
                  <>
                    <label className={labelClass}>Outline colour<input type="color" value={selected.outline.color} onChange={(event) => updateSelected({ outline: { ...selected.outline!, color: event.target.value } })} className="h-9 w-full rounded border border-zinc-200 p-1 dark:border-[#27272A]" /></label>
                    <label className={labelClass}>Outline width ({selected.outline.width}px)<input type="range" min={0} max={8} step={0.5} value={selected.outline.width} onChange={(event) => updateSelected({ outline: { ...selected.outline!, width: Number(event.target.value) } })} /></label>
                  </>
                )}
                <label className={labelClass}>Letter spacing ({selected.letterSpacing})<input type="range" min={-4} max={20} step={0.5} value={selected.letterSpacing} onChange={(event) => updateSelected({ letterSpacing: Number(event.target.value) })} /></label>
                <label className={labelClass}>Line spacing ({selected.lineHeight.toFixed(1)})<input type="range" min={0.8} max={2.5} step={0.1} value={selected.lineHeight} onChange={(event) => updateSelected({ lineHeight: Number(event.target.value) })} /></label>
              </fieldset>
            </div>
          )}
        </>
      )}
    </section>
  );
};
