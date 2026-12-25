import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, Plus, Trash2 } from 'lucide-react';
import { AppSelect } from './AppSelect';
import { CardShapeElement, CardShapeType, normalizeCardShapes } from '../types/card';

interface ShapeElementsPanelProps {
  shapes: CardShapeElement[];
  onChange: (shapes: CardShapeElement[]) => void;
}

const SHAPE_OPTIONS: Array<{ type: CardShapeType; label: string }> = [
  { type: 'circle', label: 'Circle' },
  { type: 'rectangle', label: 'Rectangle' },
  { type: 'rounded-rectangle', label: 'Rounded rectangle' },
  { type: 'line', label: 'Line' },
  { type: 'star', label: 'Star' },
  { type: 'heart', label: 'Heart' },
  { type: 'sparkle', label: 'Sparkle' },
  { type: 'triangle', label: 'Triangle' },
];

const fieldClass =
  'min-h-9 min-w-0 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white';
const labelClass = 'grid min-w-0 gap-1 text-[11px] text-zinc-500';

function createShape(type: CardShapeType, index: number): CardShapeElement {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `shape-${Date.now()}`;
  return {
    id,
    name: `${SHAPE_OPTIONS.find((option) => option.type === type)?.label || 'Shape'} ${index + 1}`,
    type,
    x: 50,
    y: 50,
    width: type === 'line' ? 28 : 20,
    height: type === 'line' ? 0.6 : 20,
    rotation: 0,
    fillColor: '#60A5FA',
    opacity: 1,
    borderColor: '#FFFFFF',
    borderWidth: 0,
    borderStyle: 'solid',
    visible: true,
    locked: false,
  };
}

export const ShapeElementsPanel: React.FC<ShapeElementsPanelProps> = ({ shapes, onChange }) => {
  const [open, setOpen] = useState(false);

  const update = (index: number, patch: Partial<CardShapeElement>) =>
    onChange(normalizeCardShapes(
      shapes.map((shape, itemIndex) => itemIndex === index ? { ...shape, ...patch } : shape)
    ));
  const move = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= shapes.length) return;
    const next = [...shapes];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(normalizeCardShapes(next));
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 bg-white/70 p-3 dark:border-[#27272A] dark:bg-[#121215]/70">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none flex-1 min-w-0"
          aria-expanded={open}
        >
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">Shapes & decorations</h3>
            <p className="text-[11px] text-zinc-500 truncate">
              {open
                ? 'Add and arrange editable card elements.'
                : shapes.length > 0
                  ? `${shapes.length} active shape${shapes.length === 1 ? '' : 's'}`
                  : 'Collapsed · 0 shapes'}
            </p>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ml-auto mr-1 shrink-0 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
        {open && (
          <AppSelect
            aria-label="Add shape"
            menuTitle="Add shape"
            value=""
            onChange={(event) => {
              if (!event.target.value) return;
              const shape = createShape(event.target.value as CardShapeType, shapes.length);
              onChange(normalizeCardShapes([...shapes, shape]));
            }}
            className={`${fieldClass} max-w-[140px] cursor-pointer`}
          >
            <option value="">+ Add shape…</option>
            {SHAPE_OPTIONS.map((option) => <option key={option.type} value={option.type}>{option.label}</option>)}
          </AppSelect>
        )}
      </div>

      {open && (
        <>
          {shapes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-zinc-500 dark:border-zinc-700">
              Add a shape, line, or decorative icon to get started.
            </p>
          ) : (
            <div className="space-y-2">
              {shapes.map((shape, index) => (
                <article key={shape.id} className="space-y-2 rounded-lg border border-zinc-200 p-2.5 dark:border-[#27272A]">
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">{shape.name}</span>
                    <button type="button" aria-label={`Move ${shape.name} up`} title="Move up" disabled={index === 0} onClick={() => move(index, -1)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`Move ${shape.name} down`} title="Move down" disabled={index === shapes.length - 1} onClick={() => move(index, 1)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`Duplicate ${shape.name}`} title="Duplicate" onClick={() => {
                      const duplicate = { ...shape, id: createShape(shape.type, shapes.length).id, name: `${shape.name} copy`, x: Math.min(100, shape.x + 3), y: Math.min(100, shape.y + 3) };
                      onChange(normalizeCardShapes([...shapes, duplicate]));
                    }} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Copy className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`Delete ${shape.name}`} title="Delete" onClick={() => onChange(normalizeCardShapes(shapes.filter((_, itemIndex) => itemIndex !== index)))} className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className={labelClass}>Shape
                      <AppSelect aria-label="Shape type" menuTitle="Shape type" value={shape.type} onChange={(event) => update(index, { type: event.target.value as CardShapeType })} className={fieldClass}>
                        {SHAPE_OPTIONS.map((option) => <option key={option.type} value={option.type}>{option.label}</option>)}
                      </AppSelect>
                    </label>
                    {([
                      ['X position (%)', 'x', 0, 100],
                      ['Y position (%)', 'y', 0, 100],
                      ['Width (%)', 'width', 1, 100],
                      ['Height (%)', 'height', 0.6, 100],
                      ['Rotation (°)', 'rotation', -180, 180],
                    ] as const).map(([label, key, min, max]) => (
                      <label key={key} className={labelClass}>{label}
                        <input type="number" min={min} max={max} step="1" value={shape[key]} onChange={(event) => update(index, { [key]: Number(event.target.value) })} className={fieldClass} />
                      </label>
                    ))}
                    <label className={labelClass}>Fill color
                      <input type="color" value={shape.fillColor} onChange={(event) => update(index, { fillColor: event.target.value })} className={`${fieldClass} h-9 p-1`} />
                    </label>
                    <label className={labelClass}>Opacity ({Math.round(shape.opacity * 100)}%)
                      <input type="range" min="0" max="1" step="0.05" value={shape.opacity} onChange={(event) => update(index, { opacity: Number(event.target.value) })} className="h-9 w-full accent-blue-500" />
                    </label>
                    <label className={labelClass}>Border color
                      <input type="color" value={shape.borderColor} onChange={(event) => update(index, { borderColor: event.target.value })} className={`${fieldClass} h-9 p-1`} />
                    </label>
                    <label className={labelClass}>Border width
                      <input type="number" min="0" max="20" value={shape.borderWidth} onChange={(event) => update(index, { borderWidth: Number(event.target.value) })} className={fieldClass} />
                    </label>
                    <label className={labelClass}>Border style
                      <AppSelect aria-label="Border style" menuTitle="Border style" value={shape.borderStyle} onChange={(event) => update(index, { borderStyle: event.target.value as CardShapeElement['borderStyle'] })} className={fieldClass}>
                        <option value="solid">Solid</option><option value="dashed">Dashed</option>
                      </AppSelect>
                    </label>
                  </div>
                </article>
              ))}
            </div>
          )}
          <button type="button" onClick={() => onChange(normalizeCardShapes([...shapes, createShape('star', shapes.length)]))} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Add decorative star
          </button>
        </>
      )}
    </section>
  );
};

