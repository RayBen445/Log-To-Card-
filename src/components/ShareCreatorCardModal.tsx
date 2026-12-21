import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { CreatorProfileData } from '../services/cardRepository';
import {
  deriveScanSafeQrPalette,
  extractImageQrPalette,
  generateBrandedQrDataUrl,
  QrColorPalette,
} from '../utils/brandedQrCode';

interface ShareCreatorCardModalProps {
  open: boolean;
  onClose: () => void;
  creator: CreatorProfileData['creator'];
  profileUrl: string;
}

type QrColorSource = 'classic' | 'cover' | 'avatar' | 'custom';

const CLASSIC_QR_PALETTE: QrColorPalette = {
  fgColor: '#09090B',
  eyeColor: '#09090B',
  swatch: '#09090B',
};

function readStoredQrPref(
  username: string
): { source: QrColorSource; customHex: string } | null {
  try {
    const raw = window.localStorage.getItem(`logtocard_qr_pref_${username.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { source?: string; customHex?: string };
    const source = parsed.source;
    const customHex =
      typeof parsed.customHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.customHex)
        ? parsed.customHex.toUpperCase()
        : '#2563EB';
    if (
      source === 'classic' ||
      source === 'cover' ||
      source === 'avatar' ||
      source === 'custom'
    ) {
      return { source, customHex };
    }
  } catch {
    // Ignore storage failures
  }
  return null;
}

function writeStoredQrPref(username: string, source: QrColorSource, customHex: string) {
  try {
    window.localStorage.setItem(
      `logtocard_qr_pref_${username.toLowerCase()}`,
      JSON.stringify({ source, customHex })
    );
  } catch {
    // Ignore storage failures
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  position: 'top' | 'center' | 'bottom' = 'center'
) {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    if (position === 'top') {
      sy = 0;
    } else if (position === 'bottom') {
      sy = img.height - sh;
    } else {
      sy = (img.height - sh) / 2;
    }
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        let trimmed = word;
        while (ctx.measureText(`${trimmed}…`).width > maxWidth && trimmed.length > 1) {
          trimmed = trimmed.slice(0, -1);
        }
        lines.push(`${trimmed}…`);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export const ShareCreatorCardModal: React.FC<ShareCreatorCardModalProps> = ({
  open,
  onClose,
  creator,
  profileUrl,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [coverPalette, setCoverPalette] = useState<QrColorPalette | null>(null);
  const [avatarPalette, setAvatarPalette] = useState<QrColorPalette | null>(null);
  const [colorSource, setColorSource] = useState<QrColorSource>('classic');
  const [customHex, setCustomHex] = useState<string>('#2563EB');

  // Extract scan-safe palettes from the creator's cover & profile photos
  useEffect(() => {
    if (!open) return;
    let active = true;
    const saved = readStoredQrPref(creator.username);
    if (saved) {
      setColorSource(saved.source);
      setCustomHex(saved.customHex);
    }

    const coverPromise = creator.coverPhotoUrl
      ? extractImageQrPalette(creator.coverPhotoUrl)
      : Promise.resolve(null);
    const avatarPromise = creator.profilePhotoUrl
      ? extractImageQrPalette(creator.profilePhotoUrl)
      : Promise.resolve(null);

    void Promise.all([coverPromise, avatarPromise]).then(([coverCol, avatarCol]) => {
      if (!active) return;
      setCoverPalette(coverCol);
      setAvatarPalette(avatarCol);

      if (!saved) {
        if (coverCol) setColorSource('cover');
        else if (avatarCol) setColorSource('avatar');
        else setColorSource('classic');
      } else if (saved.source === 'cover' && !coverCol) {
        setColorSource(avatarCol ? 'avatar' : 'classic');
      } else if (saved.source === 'avatar' && !avatarCol) {
        setColorSource(coverCol ? 'cover' : 'classic');
      }
    });

    return () => {
      active = false;
    };
  }, [open, creator.username, creator.coverPhotoUrl, creator.profilePhotoUrl]);

  const activePalette = useMemo<QrColorPalette>(() => {
    if (colorSource === 'cover' && coverPalette) return coverPalette;
    if (colorSource === 'avatar' && avatarPalette) return avatarPalette;
    if (colorSource === 'custom') return deriveScanSafeQrPalette(customHex, '#FFFFFF');
    return CLASSIC_QR_PALETTE;
  }, [colorSource, coverPalette, avatarPalette, customHex]);

  const selectColorSource = (next: QrColorSource) => {
    setColorSource(next);
    writeStoredQrPref(creator.username, next, customHex);
  };

  const handleCustomHexChange = (hex: string) => {
    const normalized = hex.toUpperCase();
    setCustomHex(normalized);
    setColorSource('custom');
    writeStoredQrPref(creator.username, 'custom', normalized);
  };

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setShareNote(null);
    let active = true;
    void generateBrandedQrDataUrl(profileUrl, {
      size: 400,
      fgColor: activePalette.fgColor,
      fgColorEnd: activePalette.eyeColor,
      eyeColor: activePalette.eyeColor,
      bgColor: '#FFFFFF',
      quietZoneModules: 2,
      logoVariant: 'fan',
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
  }, [open, profileUrl, activePalette.fgColor, activePalette.eyeColor]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      setShareNote('Profile link copied.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setShareNote('Could not copy automatically — select the link below.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator.share !== 'function') {
      void handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `${creator.fullName} (@${creator.username})`,
        text: creator.bio || `Check out @${creator.username} on LogToCard`,
        url: profileUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleDownloadCard = async () => {
    setDownloading(true);
    setShareNote(null);
    try {
      const width = 1080;
      const height = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      // Background canvas
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#09090B');
      bgGrad.addColorStop(0.55, '#131317');
      bgGrad.addColorStop(1, '#1E1E24');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Cover image backdrop across the top hero region
      const coverHeight = 820;
      if (creator.coverPhotoUrl) {
        const coverImg = await loadImage(creator.coverPhotoUrl);
        if (coverImg) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, width, coverHeight);
          ctx.clip();
          drawCoverImage(
            ctx,
            coverImg,
            0,
            0,
            width,
            coverHeight,
            creator.coverPhotoPosition || 'center'
          );
          ctx.restore();
        }
      }

      // Measured dark scrim blending cover into card body
      const scrim = ctx.createLinearGradient(0, 0, 0, coverHeight + 40);
      scrim.addColorStop(0, 'rgba(9, 9, 11, 0.28)');
      scrim.addColorStop(0.5, 'rgba(9, 9, 11, 0.62)');
      scrim.addColorStop(0.92, 'rgba(9, 9, 11, 0.96)');
      scrim.addColorStop(1, '#09090B');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, coverHeight + 40);

      // Avatar
      const pad = 76;
      const avatarSize = 184;
      const avatarX = pad;
      const avatarY = 390;

      ctx.save();
      drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 36);
      ctx.fillStyle = '#27272A';
      ctx.fill();
      ctx.clip();
      const avatarImg = creator.profilePhotoUrl
        ? await loadImage(creator.profilePhotoUrl)
        : null;
      if (avatarImg) {
        drawCoverImage(ctx, avatarImg, avatarX, avatarY, avatarSize, avatarSize, 'center');
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 72px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          creator.username.charAt(0).toUpperCase(),
          avatarX + avatarSize / 2,
          avatarY + avatarSize / 2 + 4
        );
      }
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 36);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.stroke();
      ctx.restore();

      // Brand header mark
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('LogToCard', pad, 64);

      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.font = '500 22px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`@${creator.username}`, width - pad, 68);

      // Creator Name & Handle
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 62px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif';
      const nameLines = wrapCanvasText(ctx, creator.fullName, width - pad * 2, 2);
      let cursorY = 616;
      for (const line of nameLines) {
        ctx.fillText(line, pad, cursorY);
        cursorY += 72;
      }

      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '500 28px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`@${creator.username}`, pad, cursorY + 4);
      cursorY += 54;

      if (creator.bio) {
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.font = '400 30px "Plus Jakarta Sans", system-ui, sans-serif';
        const bioLines = wrapCanvasText(ctx, creator.bio, width - pad * 2, 2);
        for (const line of bioLines) {
          ctx.fillText(line, pad, cursorY + 8);
          cursorY += 42;
        }
      }

      // Hairline divider
      const footerTop = 940;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad, footerTop);
      ctx.lineTo(width - pad, footerTop);
      ctx.stroke();

      // Stats on bottom left
      const stats = [
        { label: 'Public Cards', value: String(creator.publicCount) },
        { label: 'Close Friends', value: String(creator.closeFriendsCount ?? 0) },
        { label: 'Likes', value: String(creator.totalLikes) },
      ];
      let statY = footerTop + 56;
      for (const stat of stats) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(stat.value, pad, statY);
        ctx.fillStyle = 'rgba(255,255,255,0.58)';
        ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(stat.label, pad, statY + 52);
        statY += 108;
      }

      // Scannable QR card on bottom right
      const qrBoxSize = 276;
      const qrX = width - pad - qrBoxSize;
      const qrY = footerTop + 46;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 24);
      ctx.fill();
      if (colorSource !== 'classic') {
        ctx.save();
        drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 24);
        ctx.lineWidth = 4;
        ctx.strokeStyle = activePalette.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.stroke();
        ctx.restore();
      }

      const generatedQr =
        qrDataUrl ||
        (await generateBrandedQrDataUrl(profileUrl, {
          size: 400,
          fgColor: activePalette.fgColor,
          fgColorEnd: activePalette.eyeColor,
          eyeColor: activePalette.eyeColor,
          bgColor: '#FFFFFF',
          quietZoneModules: 2,
          logoVariant: 'fan',
        }));
      const qrImg = await loadImage(generatedQr);
      if (qrImg) {
        ctx.drawImage(qrImg, qrX + 18, qrY + 18, qrBoxSize - 36, qrBoxSize - 36);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Scan to visit profile', qrX + qrBoxSize / 2, qrY + qrBoxSize + 24);

      const link = document.createElement('a');
      link.download = `logtocard-${creator.username}-profile.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setShareNote('Creator card downloaded.');
    } catch {
      setShareNote('Could not generate the creator card right now.');
    } finally {
      setDownloading(false);
    }
  };

  const coverPosClass =
    creator.coverPhotoPosition === 'top'
      ? 'object-top'
      : creator.coverPhotoPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-creator-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#121215]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-4 dark:border-white/10">
          <h2
            id="share-creator-modal-title"
            className="font-display text-base font-bold text-zinc-950 dark:text-white"
          >
            Share @{creator.username}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Live Creator Card Preview */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#09090B] via-[#18181B] to-[#27272A]">
            {creator.coverPhotoUrl ? (
              <>
                <img
                  src={creator.coverPhotoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`pointer-events-none absolute inset-0 block h-full w-full object-cover ${coverPosClass}`}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/70 to-[#09090B]/35"
                />
              </>
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 studio-hairline-grid opacity-25"
              />
            )}

            <div className="relative z-10 flex items-end justify-between gap-4 p-5">
              <div className="min-w-0 space-y-2.5">
                <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-white/15 text-lg font-bold text-white ring-2 ring-white/25">
                  {creator.profilePhotoUrl ? (
                    <img
                      src={creator.profilePhotoUrl}
                      alt={creator.fullName}
                      referrerPolicy="no-referrer"
                      className="block h-full w-full object-cover"
                    />
                  ) : (
                    creator.username.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-display text-lg font-bold text-white">
                    {creator.fullName}
                  </div>
                  <div className="truncate font-mono text-xs text-white/75">
                    @{creator.username}
                  </div>
                </div>
                <div className="text-[11px] text-white/70 tabular-nums">
                  {creator.publicCount} cards · {creator.totalLikes} likes
                </div>
              </div>

              {qrDataUrl && (
                <div className="shrink-0 rounded-xl bg-white p-2 shadow-lg">
                  <img
                    src={qrDataUrl}
                    alt={`QR code for @${creator.username}`}
                    className="block h-24 w-24"
                  />
                </div>
              )}
            </div>
          </div>

          {/* QR Color Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              QR color
            </span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="QR code color source">
              <button
                type="button"
                onClick={() => selectColorSource('classic')}
                aria-pressed={colorSource === 'classic'}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                  colorSource === 'classic'
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-white/10'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 rounded-full border border-white/40 bg-[#09090B]"
                />
                Classic
              </button>

              {coverPalette && (
                <button
                  type="button"
                  onClick={() => selectColorSource('cover')}
                  aria-pressed={colorSource === 'cover'}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                    colorSource === 'cover'
                      ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-white/10'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border border-white/40"
                    style={{ backgroundColor: coverPalette.swatch }}
                  />
                  Cover
                </button>
              )}

              {avatarPalette && (
                <button
                  type="button"
                  onClick={() => selectColorSource('avatar')}
                  aria-pressed={colorSource === 'avatar'}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                    colorSource === 'avatar'
                      ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-white/10'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border border-white/40"
                    style={{ backgroundColor: avatarPalette.swatch }}
                  />
                  Avatar
                </button>
              )}

              <label
                className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                  colorSource === 'custom'
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-white/10'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 rounded-full border border-white/40"
                  style={{ backgroundColor: customHex }}
                />
                Custom
                <input
                  type="color"
                  value={customHex}
                  aria-label="Pick a custom QR code color"
                  onChange={(event) => handleCustomHexChange(event.target.value)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Direct Profile Link */}
          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-white/10 dark:bg-[#09090B]">
            <input
              type="text"
              readOnly
              value={profileUrl}
              aria-label="Profile URL"
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-zinc-700 focus:outline-none dark:text-zinc-300"
            />
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadCard()}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Exporting...' : 'Save QR Card'}
            </button>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 dark:border-white/15 dark:bg-[#18181B] dark:text-white dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share Link
            </button>
          </div>

          {shareNote && (
            <p role="status" className="text-center text-xs text-zinc-500 dark:text-zinc-400">
              {shareNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
