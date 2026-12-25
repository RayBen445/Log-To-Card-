import React, { useRef, useState } from 'react';
import { ChevronDown, ImagePlus, Trash2 } from 'lucide-react';
import { AppSelect } from './AppSelect';
import { CardImageLayer } from '../types/card';

interface CardImageLayersPanelProps {
  layers: CardImageLayer[];
  uploading: boolean;
  onUpload: (file: File) => void;
  onChange: (layers: CardImageLayer[]) => void;
}

export const CardImageLayersPanel: React.FC<CardImageLayersPanelProps> = ({
  layers,
  uploading,
  onUpload,
  onChange,
}) => {
  const [panelOpen, setPanelOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const patchLayer = (id: string, patch: Partial<CardImageLayer>) =>
    onChange(layers.map((layer) => layer.id === id ? { ...layer, ...patch } : layer));
  const patchEffect = (id: string, patch: Partial<CardImageLayer['effects']>) =>
    onChange(layers.map((layer) =>
      layer.id === id ? { ...layer, effects: { ...layer.effects, ...patch } } : layer
    ));
  const range = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    change: (value: number) => void,
    suffix = ''
  ) => (
    <label className="flex items-center gap-2 text-[10px] text-zinc-600 dark:text-zinc-400">
      <span className="w-[82px] shrink-0">{label}</span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => change(Number(event.target.value))}
        className="min-w-0 flex-1 accent-zinc-900 dark:accent-white"
      />
      <span className="w-10 text-right tabular-nums">{value}{suffix}</span>
    </label>
  );

  return (
    <section className="space-y-2 rounded-lg border border-zinc-200 p-2.5 dark:border-[#27272A]">
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            setPanelOpen(true);
            onUpload(file);
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPanelOpen((prev) => !prev)}
          aria-expanded={panelOpen}
          className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer focus-visible:outline-none"
        >
          <div className="min-w-0">
            <h3 className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">Image layers</h3>
            <p className="text-[10px] text-zinc-500 truncate">
              {panelOpen
                ? 'Independent uploads; effects never alter the source.'
                : layers.length > 0
                  ? `${layers.length} image layer${layers.length === 1 ? '' : 's'}`
                  : 'Collapsed · 0 image layers'}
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
            disabled={uploading || layers.length >= 12}
            onClick={() => fileInput.current?.click()}
            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-zinc-200 px-2 text-[10px] font-medium disabled:opacity-50 dark:border-[#27272A] cursor-pointer"
          >
            <ImagePlus className="size-3.5" /> {uploading ? 'Uploading…' : 'Add image'}
          </button>
        )}
      </div>
      {panelOpen && (layers.length === 0 ? (
        <p className="text-[10px] text-zinc-500">Add a user-uploaded image to position and style it on the card.</p>
      ) : layers.map((layer, index) => (
        <details key={layer.id} open={index === 0} className="rounded-md border border-zinc-200 dark:border-[#27272A]">
          <summary className="flex cursor-pointer list-none items-center gap-2 p-2">
            <img src={layer.imageUrl} alt="" className="size-8 rounded object-cover" />
            <span className="min-w-0 flex-1 truncate text-[10px] font-medium">{layer.name || `Image ${index + 1}`}</span>
            <button
              type="button"
              aria-label={`Remove ${layer.name || `image ${index + 1}`}`}
              onClick={(event) => {
                event.preventDefault();
                onChange(layers.filter((item) => item.id !== layer.id));
              }}
              className="rounded p-1 text-zinc-500 hover:text-red-600"
            >
              <Trash2 className="size-3.5" />
            </button>
          </summary>
          <div className="space-y-2 border-t border-zinc-200 p-2 dark:border-[#27272A]">
            <label className="flex items-center gap-2 text-[10px]">
              <span className="w-[82px] shrink-0 text-zinc-600 dark:text-zinc-400">Name</span>
              <input value={layer.name} maxLength={48} onChange={(e) => patchLayer(layer.id, { name: e.target.value })} className="min-w-0 flex-1 rounded border border-zinc-200 bg-transparent px-2 py-1 dark:border-[#27272A]" />
            </label>
            <label className="flex items-center gap-2 text-[10px]">
              <span className="w-[82px] shrink-0 text-zinc-600 dark:text-zinc-400">Crop / fit</span>
              <AppSelect aria-label="Crop / fit" menuTitle="Crop / fit" value={layer.fit} onChange={(e) => patchLayer(layer.id, { fit: e.target.value as CardImageLayer['fit'] })} className="flex-1 rounded border border-zinc-200 bg-transparent px-2 py-1 dark:border-[#27272A]">
                <option value="cover">Cover / crop</option><option value="contain">Contain</option><option value="fill">Stretch</option>
              </AppSelect>
            </label>
            {range('Horizontal', layer.x, 0, 100, 1, (x) => patchLayer(layer.id, { x }), '%')}
            {range('Vertical', layer.y, 0, 100, 1, (y) => patchLayer(layer.id, { y }), '%')}
            {range('Width', layer.width, 1, 200, 1, (width) => patchLayer(layer.id, { width }), '%')}
            {range('Height', layer.height, 1, 200, 1, (height) => patchLayer(layer.id, { height }), '%')}
            {range('Rotation', layer.rotation, -180, 180, 1, (rotation) => patchLayer(layer.id, { rotation }), '°')}
            {range('Opacity', layer.opacity, 0, 1, 0.01, (opacity) => patchLayer(layer.id, { opacity }))}
            <div className="border-t border-zinc-100 pt-2 dark:border-[#27272A]">
              <p className="mb-1 text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">Non-destructive effects</p>
              {range('Blur', layer.effects.blur, 0, 24, 1, (blur) => patchEffect(layer.id, { blur }))}
              {range('Brightness', layer.effects.brightness, 0, 200, 1, (brightness) => patchEffect(layer.id, { brightness }), '%')}
              {range('Contrast', layer.effects.contrast, 0, 200, 1, (contrast) => patchEffect(layer.id, { contrast }), '%')}
              {range('Saturation', layer.effects.saturation, 0, 200, 1, (saturation) => patchEffect(layer.id, { saturation }), '%')}
              {range('Grayscale', layer.effects.grayscale, 0, 100, 1, (grayscale) => patchEffect(layer.id, { grayscale }), '%')}
              <div className="mt-1 flex items-center gap-2 text-[10px]">
                <span className="w-[82px] shrink-0 text-zinc-600 dark:text-zinc-400">Overlay</span>
                <input aria-label="Overlay color" type="color" value={layer.effects.overlayColor || '#ffffff'} onChange={(e) => patchEffect(layer.id, { overlayColor: e.target.value })} className="h-7 w-9 rounded border border-zinc-200 bg-transparent dark:border-[#27272A]" />
                <input aria-label="Overlay opacity" type="range" min={0} max={1} step={0.01} value={layer.effects.overlayOpacity} onChange={(e) => patchEffect(layer.id, { overlayOpacity: Number(e.target.value) })} className="min-w-0 flex-1 accent-zinc-900 dark:accent-white" />
                <span className="w-10 text-right tabular-nums">{Math.round(layer.effects.overlayOpacity * 100)}%</span>
              </div>
            </div>
          </div>
        </details>
      )))}
    </section>
  );
};
