import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export interface AppSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface AppSelectChangeEvent {
  target: { value: string; name?: string; id?: string };
  currentTarget: { value: string; name?: string; id?: string };
}

export interface AppSelectProps {
  id?: string;
  name?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  onChange?: (event: AppSelectChangeEvent) => void;
  children?: React.ReactNode;
  options?: AppSelectOption[];
  className?: string;
  disabled?: boolean;
  required?: boolean;
  title?: string;
  placeholder?: string;
  menuTitle?: string;
  align?: 'left' | 'right';
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

function extractNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join('');
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function parseSelectChildren(children: React.ReactNode, currentGroup?: string): AppSelectOption[] {
  const result: AppSelectOption[] = [];

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) {
      return;
    }

    if (child.type === React.Fragment) {
      const fragmentProps = child.props as { children?: React.ReactNode };
      result.push(...parseSelectChildren(fragmentProps.children, currentGroup));
      return;
    }

    if (child.type === 'optgroup') {
      const groupProps = child.props as { label?: string; disabled?: boolean; children?: React.ReactNode };
      const groupLabel = groupProps.label || currentGroup;
      const groupItems = parseSelectChildren(groupProps.children, groupLabel);
      for (const item of groupItems) {
        result.push({
          ...item,
          disabled: Boolean(item.disabled || groupProps.disabled),
        });
      }
      return;
    }

    if (child.type === 'option') {
      const optionProps = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const label = extractNodeText(optionProps.children).trim();
      const value =
        optionProps.value !== undefined && optionProps.value !== null
          ? String(optionProps.value)
          : label;
      result.push({
        value,
        label: label || value,
        disabled: Boolean(optionProps.disabled),
        group: currentGroup,
      });
    }
  });

  return result;
}

function cleanTriggerClassName(raw?: string): string {
  if (!raw) {
    return 'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';
  }
  return raw
    .split(/\s+/)
    .filter((token) => token && token !== 'appearance-none' && token !== 'block')
    .join(' ');
}

export const AppSelect: React.FC<AppSelectProps> = ({
  id,
  name,
  value,
  defaultValue,
  onChange,
  children,
  options: explicitOptions,
  className,
  disabled = false,
  title,
  placeholder,
  menuTitle,
  align = 'left',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}) => {
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : ''
  );
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
  }>({ top: 0, left: 0, minWidth: 180, maxWidth: 360, maxHeight: 280 });

  const options = useMemo(
    () => (explicitOptions ? explicitOptions : parseSelectChildren(children)),
    [explicitOptions, children]
  );

  const isControlled = value !== undefined;
  const resolvedValue = isControlled
    ? Array.isArray(value)
      ? String(value[0] ?? '')
      : String(value ?? '')
    : internalValue;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === resolvedValue) ?? options[0],
    [options, resolvedValue]
  );

  const displayLabel = selectedOption?.label || placeholder || 'Select option';
  const headingLabel = menuTitle || ariaLabel || title || placeholder || 'Select option';

  const updatePosition = () => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile || !triggerRef.current) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const minWidth = Math.max(rect.width, 190);
    const maxWidth = Math.min(Math.max(rect.width, 320), viewportW - margin * 2);

    const openAbove = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(300, openAbove ? spaceAbove - 6 : spaceBelow - 6));

    let left = align === 'right' ? rect.right - minWidth : rect.left;
    if (left + minWidth > viewportW - margin) {
      left = Math.max(margin, viewportW - margin - minWidth);
    }
    if (left < margin) {
      left = margin;
    }

    setCoords({
      top: openAbove ? undefined : rect.bottom + 6,
      bottom: openAbove ? viewportH - rect.top + 6 : undefined,
      left,
      minWidth,
      maxWidth,
      maxHeight,
    });
  };

  useEffect(() => {
    if (!open) return;

    updatePosition();
    const activeIdx = options.findIndex((o) => o.value === resolvedValue && !o.disabled);
    if (activeIdx >= 0) {
      setHighlightedIndex(activeIdx);
    } else {
      setHighlightedIndex(options.findIndex((o) => !o.disabled));
    }

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const enabledIndices = options
          .map((opt, idx) => (!opt.disabled ? idx : -1))
          .filter((idx) => idx >= 0);
        if (enabledIndices.length === 0) return;

        const currentPos = enabledIndices.indexOf(highlightedIndex);
        if (e.key === 'ArrowDown') {
          const nextPos = currentPos >= 0 ? (currentPos + 1) % enabledIndices.length : 0;
          setHighlightedIndex(enabledIndices[nextPos]);
        } else {
          const prevPos =
            currentPos >= 0
              ? (currentPos - 1 + enabledIndices.length) % enabledIndices.length
              : enabledIndices.length - 1;
          setHighlightedIndex(enabledIndices[prevPos]);
        }
        return;
      }

      if (e.key === 'Home') {
        e.preventDefault();
        setHighlightedIndex(options.findIndex((o) => !o.disabled));
        return;
      }

      if (e.key === 'End') {
        e.preventDefault();
        for (let i = options.length - 1; i >= 0; i -= 1) {
          if (!options[i].disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        const chosen = options[highlightedIndex];
        if (chosen && !chosen.disabled) {
          e.preventDefault();
          commitValue(chosen.value);
        }
      }
    };

    const handleResize = () => updatePosition();
    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      if (!isMobile) {
        setOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, highlightedIndex, options, resolvedValue, isMobile]);

  const commitValue = (nextValue: string) => {
    if (!isControlled) {
      setInternalValue(nextValue);
    }
    setOpen(false);
    if (nextValue !== resolvedValue || !isControlled) {
      const target = { value: nextValue, name, id };
      onChange?.({ target, currentTarget: target });
    }
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleTriggerClick = () => {
    if (disabled || options.length === 0) return;
    if (!open) {
      updatePosition();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      updatePosition();
      setOpen(true);
    }
  };

  const groupedRows = useMemo(() => {
    const rows: Array<
      | { kind: 'group'; label: string }
      | { kind: 'option'; option: AppSelectOption; index: number }
    > = [];
    let lastGroup: string | undefined;
    options.forEach((option, index) => {
      if (option.group && option.group !== lastGroup) {
        rows.push({ kind: 'group', label: option.group });
        lastGroup = option.group;
      } else if (!option.group) {
        lastGroup = undefined;
      }
      rows.push({ kind: 'option', option, index });
    });
    return rows;
  }, [options]);

  const optionListContent = (
    <div role="listbox" id={listboxId} aria-label={headingLabel} className="space-y-0.5">
      {groupedRows.map((row, rowIdx) => {
        if (row.kind === 'group') {
          return (
            <div
              key={`group-${row.label}-${rowIdx}`}
              className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500"
            >
              {row.label}
            </div>
          );
        }

        const { option, index } = row;
        const isSelected = option.value === resolvedValue;
        const isHighlighted = index === highlightedIndex;

        return (
          <button
            key={`${option.value}-${index}`}
            type="button"
            role="option"
            aria-selected={isSelected}
            disabled={option.disabled}
            onMouseEnter={() => {
              if (!option.disabled) setHighlightedIndex(index);
            }}
            onClick={() => {
              if (!option.disabled) commitValue(option.value);
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 text-left transition-colors ${
              isMobile ? 'min-h-[44px] py-2.5 text-sm' : 'min-h-[36px] py-2 text-xs sm:text-sm'
            } ${
              option.disabled
                ? 'cursor-not-allowed opacity-40 text-zinc-400 dark:text-zinc-600'
                : isSelected
                ? 'bg-zinc-900 font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950'
                : isHighlighted
                ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800/80 dark:text-zinc-100'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800/70'
            }`}
          >
            <span className="truncate">{option.label}</span>
            {isSelected && <Check className="h-4 w-4 shrink-0" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        title={title}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className={`${cleanTriggerClassName(className)} inline-flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 dark:focus-visible:ring-white/25 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <span className="min-w-0 flex-1 truncate">{displayLabel}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 opacity-60 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[220] flex items-end justify-center bg-black/50 p-2 backdrop-blur-[2px]"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setOpen(false);
                }
              }}
            >
              <div
                ref={menuRef}
                role="dialog"
                aria-modal="true"
                aria-label={headingLabel}
                className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#121215]"
              >
                <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
                  <span className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {headingLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close option picker"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto p-2">{optionListContent}</div>
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              style={{
                position: 'fixed',
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                minWidth: coords.minWidth,
                maxWidth: coords.maxWidth,
              }}
              className="z-[220] overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl ring-1 ring-black/5 dark:border-[#27272A] dark:bg-[#121215] dark:ring-white/5"
            >
              <div style={{ maxHeight: coords.maxHeight }} className="overflow-y-auto">
                {optionListContent}
              </div>
            </div>
          ),
          document.body
        )}
    </>
  );
};
