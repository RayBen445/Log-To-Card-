import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MOTION_EASE } from './MotionPrimitives';

export type LogoVariant = 'fan' | 'stack' | 'fold' | 'seal';

export interface LogoVariantInfo {
  id: LogoVariant;
  name: string;
  description: string;
  svgPath: string;
}

export const LOGO_VARIANTS: LogoVariantInfo[] = [
  {
    id: 'fan',
    name: 'Fan \\|/',
    description: 'Three fanned cards echoing live marquee rotation',
    svgPath: '/logo.svg',
  },
  {
    id: 'stack',
    name: 'Deck',
    description: 'Layered log-to-card stack with typographic lines',
    svgPath: '/logo-stack.svg',
  },
  {
    id: 'fold',
    name: 'Monolith',
    description: 'Architectural L-angle corner mark and quote bar',
    svgPath: '/logo-fold.svg',
  },
  {
    id: 'seal',
    name: 'Frame',
    description: 'Editorial framed specimen card with accent rule',
    svgPath: '/logo-seal.svg',
  },
];

const ROTATION_ORDER: LogoVariant[] = ['fan', 'stack', 'fold', 'seal'];
const ROTATION_INTERVAL_MS = 2800;

export function getLogoAssetPath(variant: LogoVariant): string {
  return LOGO_VARIANTS.find((v) => v.id === variant)?.svgPath || '/logo.svg';
}

export function getBrandMarkSvgMarkup(
  variant: LogoVariant,
  color = '#09090B',
  size = 28
): string {
  const uid = `${variant}-${Math.random().toString(36).slice(2, 7)}`;
  if (variant === 'stack') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">
      <rect x="7" y="3.5" width="17" height="14" rx="3" stroke="${color}" stroke-opacity="0.45" stroke-width="1.75" />
      <rect x="4" y="8.5" width="17" height="15" rx="3" fill="${color}" fill-opacity="0.1" stroke="${color}" stroke-width="2" />
      <path d="M8 13.5H16.5M8 17.25H13" stroke="${color}" stroke-width="1.9" stroke-linecap="round" />
      <circle cx="17.5" cy="17.25" r="1.25" fill="${color}" />
    </svg>`;
  }
  if (variant === 'fold') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">
      <defs><mask id="m-${uid}"><rect width="28" height="28" fill="white" />
        <path d="M9.5 9V18.5H18.5" stroke="black" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M13.5 9.5H18.5M13.5 13.5H17" stroke="black" stroke-width="2" stroke-linecap="round" />
      </mask></defs>
      <rect x="3.5" y="3.5" width="21" height="21" rx="5" fill="${color}" mask="url(#m-${uid})" />
    </svg>`;
  }
  if (variant === 'seal') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">
      <rect x="3.5" y="4.5" width="21" height="19" rx="4" stroke="${color}" stroke-width="2" />
      <path d="M8 9.5H13" stroke="${color}" stroke-width="2.2" stroke-linecap="round" />
      <path d="M8 14H20M8 17.75H15.5" stroke="${color}" stroke-width="1.9" stroke-linecap="round" />
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">
    <defs><mask id="m-${uid}"><rect width="28" height="28" fill="white" />
      <path d="M11.75 9.25H16.25M11.75 12.75H14.75" stroke="black" stroke-width="1.9" stroke-linecap="round" />
    </mask></defs>
    <rect x="4.5" y="6.5" width="9.5" height="14.5" rx="2" transform="rotate(-17 9.25 13.75)" stroke="${color}" stroke-opacity="0.48" stroke-width="1.75" />
    <rect x="14" y="6.5" width="9.5" height="14.5" rx="2" transform="rotate(17 18.75 13.75)" stroke="${color}" stroke-opacity="0.48" stroke-width="1.75" />
    <rect x="8.75" y="4.25" width="10.5" height="17.5" rx="2.25" fill="${color}" stroke="${color}" stroke-width="1.5" mask="url(#m-${uid})" />
  </svg>`;
}

export function getUnifiedLogoSvgMarkup(
  color = '#09090B',
  size = 512
): string {
  const uid = `unified-${Math.random().toString(36).slice(2, 7)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none">
    <defs>
      <mask id="m-${uid}">
        <rect width="28" height="28" fill="white" />
        <path d="M12.8 14.5V23.8" stroke="black" stroke-width="1.35" stroke-linecap="round" />
      </mask>
    </defs>
    <rect x="3.25" y="3.25" width="21.5" height="21.5" rx="5.25" stroke="${color}" stroke-width="2.1" />
    <path d="M12.8 14.2L7.7 10.4C6.9 9.8 6.8 8.7 7.5 8.0L10.3 5.5C11.1 4.8 12.2 4.9 12.8 5.7L14.1 7.4C12.7 9.3 12.3 11.7 12.8 14.2Z" fill="${color}" />
    <path d="M13.3 14.8C13.4 10.8 15.2 7.6 18.1 5.7C18.9 5.2 19.9 5.3 20.6 6.0L22.0 7.4C22.7 8.1 22.7 9.2 21.9 9.8C18.6 12.0 15.8 13.6 13.3 14.8Z" fill="${color}" />
    <g mask="url(#m-${uid})">
      <rect x="7" y="15.3" width="14" height="2.2" rx="1.1" fill="${color}" />
      <rect x="7" y="18.3" width="14" height="2.2" rx="1.1" fill="${color}" />
      <rect x="7" y="21.3" width="14" height="2.2" rx="1.1" fill="${color}" />
    </g>
  </svg>`;
}

// Synchronized shared rotation state so every BrandLogo instance stays in step
let sharedRotationIndex = 0;
const rotationSubscribers = new Set<(idx: number) => void>();
let rotationTimer: number | null = null;

function ensureRotationTicker() {
  if (typeof window === 'undefined' || rotationTimer !== null) return;
  rotationTimer = window.setInterval(() => {
    sharedRotationIndex = (sharedRotationIndex + 1) % ROTATION_ORDER.length;
    rotationSubscribers.forEach((notify) => notify(sharedRotationIndex));
  }, ROTATION_INTERVAL_MS);
}

function stopRotationTickerIfIdle() {
  if (rotationSubscribers.size === 0 && rotationTimer !== null) {
    window.clearInterval(rotationTimer);
    rotationTimer = null;
  }
}

export function useRotatingLogoVariant(enabled = true): LogoVariant {
  const [index, setIndex] = useState<number>(() => sharedRotationIndex);

  useEffect(() => {
    if (!enabled) return;
    rotationSubscribers.add(setIndex);
    ensureRotationTicker();
    return () => {
      rotationSubscribers.delete(setIndex);
      stopRotationTickerIfIdle();
    };
  }, [enabled]);

  return enabled ? ROTATION_ORDER[index] : 'fan';
}

interface BrandMarkProps {
  variant?: LogoVariant;
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'fan',
  size = 22,
  className = '',
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/:/g, '');
  const fanMaskId = `ltc-fan-${safeId}`;
  const foldMaskId = `ltc-fold-${safeId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 text-zinc-950 dark:text-white ${className}`}
    >
      {variant === 'fan' && (
        <>
          <defs>
            <mask id={fanMaskId}>
              <rect x="0" y="0" width="28" height="28" fill="white" />
              <path
                d="M11.75 9.25H16.25M11.75 12.75H14.75"
                stroke="black"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </mask>
          </defs>
          {/* Left tilted blade (\) */}
          <rect
            x="4.5"
            y="6.5"
            width="9.5"
            height="14.5"
            rx="2"
            transform="rotate(-17 9.25 13.75)"
            stroke="currentColor"
            strokeOpacity="0.48"
            strokeWidth="1.75"
          />
          {/* Right tilted blade (/) */}
          <rect
            x="14"
            y="6.5"
            width="9.5"
            height="14.5"
            rx="2"
            transform="rotate(17 18.75 13.75)"
            stroke="currentColor"
            strokeOpacity="0.48"
            strokeWidth="1.75"
          />
          {/* Center upright specimen card (|) */}
          <rect
            x="8.75"
            y="4.25"
            width="10.5"
            height="17.5"
            rx="2.25"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.5"
            mask={`url(#${fanMaskId})`}
          />
        </>
      )}

      {variant === 'stack' && (
        <>
          <rect
            x="7"
            y="3.5"
            width="17"
            height="14"
            rx="3"
            stroke="currentColor"
            strokeOpacity="0.42"
            strokeWidth="1.75"
          />
          <rect
            x="4"
            y="8.5"
            width="17"
            height="15"
            rx="3"
            fill="currentColor"
            fillOpacity="0.08"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M8 13.5H16.5M8 17.25H13"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="17.5" cy="17.25" r="1.25" fill="currentColor" />
        </>
      )}

      {variant === 'fold' && (
        <>
          <defs>
            <mask id={foldMaskId}>
              <rect x="0" y="0" width="28" height="28" fill="white" />
              <path
                d="M9.5 9V18.5H18.5"
                stroke="black"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M13.5 9.5H18.5M13.5 13.5H17"
                stroke="black"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </mask>
          </defs>
          <rect
            x="3.5"
            y="3.5"
            width="21"
            height="21"
            rx="5"
            fill="currentColor"
            mask={`url(#${foldMaskId})`}
          />
        </>
      )}

      {variant === 'seal' && (
        <>
          <rect
            x="3.5"
            y="4.5"
            width="21"
            height="19"
            rx="4"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M8 9.5H13"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M8 14H20M8 17.75H15.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
};

export const UnifiedBrandMark: React.FC<{
  size?: number;
  className?: string;
}> = ({ size = 44, className = '' }) => {
  const rawId = useId();
  const maskId = `ltc-unified-${rawId.replace(/:/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 text-zinc-950 dark:text-white ${className}`}
    >
      <defs>
        <mask id={maskId}>
          <rect width="28" height="28" fill="white" />
          <path
            d="M12.8 14.5V23.8"
            stroke="black"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </mask>
      </defs>
      <rect
        x="3.25"
        y="3.25"
        width="21.5"
        height="21.5"
        rx="5.25"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M12.8 14.2L7.7 10.4C6.9 9.8 6.8 8.7 7.5 8.0L10.3 5.5C11.1 4.8 12.2 4.9 12.8 5.7L14.1 7.4C12.7 9.3 12.3 11.7 12.8 14.2Z"
        fill="currentColor"
      />
      <path
        d="M13.3 14.8C13.4 10.8 15.2 7.6 18.1 5.7C18.9 5.2 19.9 5.3 20.6 6.0L22.0 7.4C22.7 8.1 22.7 9.2 21.9 9.8C18.6 12.0 15.8 13.6 13.3 14.8Z"
        fill="currentColor"
      />
      <g mask={`url(#${maskId})`}>
        <rect x="7" y="15.3" width="14" height="2.2" rx="1.1" fill="currentColor" />
        <rect x="7" y="18.3" width="14" height="2.2" rx="1.1" fill="currentColor" />
        <rect x="7" y="21.3" width="14" height="2.2" rx="1.1" fill="currentColor" />
      </g>
    </svg>
  );
};

interface BrandLogoProps {
  variant?: LogoVariant;
  autoRotate?: boolean;
  showSublabel?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant: controlledVariant,
  autoRotate = true,
  showSublabel = true,
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const rotatingVariant = useRotatingLogoVariant(
    autoRotate && !controlledVariant && !shouldReduceMotion
  );
  const activeVariant = controlledVariant ?? rotatingVariant;

  return (
    <span className={`inline-flex items-baseline gap-2 min-w-0 whitespace-nowrap ${className}`}>
      <span className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
        <span className="relative inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={activeVariant}
              initial={
                shouldReduceMotion
                  ? false
                  : { opacity: 0, scale: 0.78, rotate: -24 }
              }
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={
                shouldReduceMotion
                  ? undefined
                  : { opacity: 0, scale: 0.78, rotate: 24 }
              }
              transition={{ duration: 0.24, ease: MOTION_EASE }}
              className="inline-flex items-center justify-center"
            >
              <BrandMark variant={activeVariant} size={22} />
            </motion.span>
          </AnimatePresence>
        </span>
        <span>LogToCard</span>
      </span>
      {showSublabel && (
        <span className="text-[11px] font-normal text-zinc-500">by Kontyra</span>
      )}
    </span>
  );
};
