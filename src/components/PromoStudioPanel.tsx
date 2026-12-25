import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Package,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_PROMO_CONFIG,
  PROMO_CAMPAIGN_PRESETS,
  PROMO_DURATIONS,
  PROMO_FONTS,
  PROMO_FORMATS,
  PROMO_MARKS,
  PROMO_PALETTES,
  PROMO_SCENES,
  PromoConfig,
  PromoFontId,
  PromoFormatId,
  PromoMarkId,
  PromoPaletteId,
  PromoSceneId,
  RecordPromoVideoResult,
  downloadRecordedVideo,
  exportPromoPackZip,
  exportPromoPng,
  getPromoFormatSpec,
  getSupportedVideoMimeType,
  loadPromoQrImage,
  recordPromoVideo,
  renderPromoFrame,
} from '../utils/promoRenderer';
import { PROMO_SOUNDS, PromoSoundId, schedulePromoAudio } from '../utils/promoAudio';

const STORAGE_KEY = 'logtocard_promo_studio_v1';

function loadSavedPromoConfig(): PromoConfig {
  if (typeof window === 'undefined') return DEFAULT_PROMO_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROMO_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PromoConfig>;
    return { ...DEFAULT_PROMO_CONFIG, ...parsed };
  } catch {
    return DEFAULT_PROMO_CONFIG;
  }
}

export const PromoStudioPanel: React.FC = () => {
  const [config, setConfig] = useState<PromoConfig>(() => loadSavedPromoConfig());
  const [inspectorTab, setInspectorTab] = useState<'copy' | 'style' | 'export'>('copy');
  const [playing, setPlaying] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [previewingSound, setPreviewingSound] = useState(false);
  const [progress, setProgress] = useState(0);
  const [qrImage, setQrImage] = useState<HTMLImageElement | null>(null);

  const [exportingPng, setExportingPng] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [recordedVideo, setRecordedVideo] = useState<RecordPromoVideoResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const playStartRef = useRef<number>(0);
  const progressRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const previewAudioRef = useRef<{ ctx: AudioContext; stop: () => void } | null>(null);
  const soundTestTimerRef = useRef<number | null>(null);

  const formatSpec = useMemo(() => getPromoFormatSpec(config.format), [config.format]);
  const selectedSound = useMemo(
    () => PROMO_SOUNDS.find((s) => s.id === config.sound) ?? PROMO_SOUNDS[0],
    [config.sound]
  );
  const videoSupport = useMemo(() => getSupportedVideoMimeType(), []);

  const stopPreviewAudio = () => {
    if (soundTestTimerRef.current !== null) {
      window.clearTimeout(soundTestTimerRef.current);
      soundTestTimerRef.current = null;
    }
    setPreviewingSound(false);
    const active = previewAudioRef.current;
    previewAudioRef.current = null;
    if (!active) return;
    try {
      active.stop();
    } catch {
      // Ignore cleanup errors
    }
    window.setTimeout(() => {
      try {
        void active.ctx.close();
      } catch {
        // Ignore already closed contexts
      }
    }, 260);
  };

  const startPreviewAudio = (override?: {
    sound?: PromoSoundId;
    scene?: PromoSceneId;
    durationSec?: number;
    volume?: number;
  }) => {
    stopPreviewAudio();
    const sound = override?.sound ?? config.sound;
    const volume = override?.volume ?? config.volume;
    const scene = override?.scene ?? config.scene;
    const durationSec = override?.durationSec ?? config.durationSec;
    if (sound === 'none' || volume <= 0.001) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      const stop = schedulePromoAudio(ctx, ctx.destination, {
        sound,
        scene,
        durationSec,
        volume,
      });
      previewAudioRef.current = { ctx, stop };
    } catch {
      // Silently ignore browsers blocking audio synthesis
    }
  };

  // Persist draft in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota issues
    }
  }, [config]);

  // Keep QR image cached in sync
  useEffect(() => {
    let active = true;
    if (!config.showQr) {
      setQrImage(null);
      return undefined;
    }
    void loadPromoQrImage(config.ctaUrl).then((img) => {
      if (active) setQrImage(img);
    });
    return () => {
      active = false;
    };
  }, [config.showQr, config.ctaUrl]);

  // Cleanup generated video object URLs on unmount or replace
  useEffect(() => {
    return () => {
      if (recordedVideo?.url) {
        URL.revokeObjectURL(recordedVideo.url);
      }
    };
  }, [recordedVideo]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopPreviewAudio();
    };
  }, []);

  // Draw frame whenever static values change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = formatSpec.width;
    canvas.height = formatSpec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPromoFrame(ctx, config, progressRef.current, qrImage);
  }, [config, formatSpec, qrImage]);

  // Smooth preview animation loop (+ synced audio re-trigger on loop)
  useEffect(() => {
    if (!playing) return undefined;
    const durationMs = config.durationSec * 1000;
    playStartRef.current = performance.now() - progressRef.current * durationMs;
    let lastElapsed = progressRef.current * durationMs;

    const tick = (now: number) => {
      const elapsed = (now - playStartRef.current) % durationMs;
      if (soundEnabled && !recordingVideo && config.sound !== 'none' && elapsed < lastElapsed) {
        startPreviewAudio();
      }
      lastElapsed = elapsed;
      const t = elapsed / durationMs;
      progressRef.current = t;
      setProgress(t);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderPromoFrame(ctx, config, t, qrImage);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, config, qrImage, soundEnabled, recordingVideo]);

  const updateField = <K extends keyof PromoConfig>(key: K, value: PromoConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setErrorMessage(null);
  };

  const handleTogglePlay = () => {
    setPlaying((prev) => {
      const next = !prev;
      if (!next) {
        stopPreviewAudio();
      } else if (soundEnabled && config.sound !== 'none') {
        progressRef.current = 0;
        setProgress(0);
        startPreviewAudio();
      }
      return next;
    });
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopPreviewAudio();
      } else if (config.sound !== 'none') {
        progressRef.current = 0;
        setProgress(0);
        setPlaying(true);
        startPreviewAudio();
      }
      return next;
    });
  };

  const handlePreviewSound = () => {
    if (previewingSound) {
      stopPreviewAudio();
      return;
    }
    if (config.sound === 'none') return;
    const sampleSec = Math.min(4.5, config.durationSec);
    startPreviewAudio({ durationSec: sampleSec });
    setPreviewingSound(true);
    soundTestTimerRef.current = window.setTimeout(() => {
      stopPreviewAudio();
    }, sampleSec * 1000 + 250);
  };

  const handleApplyPreset = (patch: Partial<PromoConfig>) => {
    const nextConfig = { ...config, ...patch };
    setConfig(nextConfig);
    progressRef.current = 0;
    setProgress(0);
    setPlaying(true);
    setStatusMessage(null);
    setErrorMessage(null);
    if (soundEnabled && nextConfig.sound !== 'none') {
      startPreviewAudio(nextConfig);
    } else {
      stopPreviewAudio();
    }
  };

  const handleScrub = (nextValue: number) => {
    setPlaying(false);
    stopPreviewAudio();
    progressRef.current = nextValue;
    setProgress(nextValue);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      renderPromoFrame(ctx, config, nextValue, qrImage);
    }
  };

  const handleRestart = () => {
    progressRef.current = 0;
    setProgress(0);
    setPlaying(true);
    if (soundEnabled && config.sound !== 'none') {
      startPreviewAudio();
    }
  };

  const handleJumpKeyFrame = () => {
    handleScrub(0.86);
  };

  const handleResetAll = () => {
    stopPreviewAudio();
    setSoundEnabled(false);
    setConfig(DEFAULT_PROMO_CONFIG);
    progressRef.current = 0;
    setProgress(0);
    setPlaying(true);
    setStatusMessage('Reset to default campaign.');
    setErrorMessage(null);
  };

  const handleDownloadPng = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const targetT = playing ? 0.86 : progressRef.current;
      await exportPromoPng(config, targetT);
      setStatusMessage(`Downloaded ${config.format} PNG (${formatSpec.width} × ${formatSpec.height} px).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not export PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadPack = async () => {
    if (exportingZip) return;
    setExportingZip(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await exportPromoPackZip(config, 0.86);
      setStatusMessage('Downloaded all 4 ad sizes as a ZIP archive.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not export ad pack.');
    } finally {
      setExportingZip(false);
    }
  };

  const handleExportVideo = async () => {
    if (recordingVideo) return;
    stopPreviewAudio();
    setRecordingVideo(true);
    setVideoProgress(0);
    setErrorMessage(null);
    setStatusMessage(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await recordPromoVideo(config, {
        fps: 30,
        signal: controller.signal,
        onProgress: (pct) => setVideoProgress(pct),
      });
      setRecordedVideo(result);
      downloadRecordedVideo(result);
      const audioLabel =
        config.sound === 'none' || config.volume <= 0.001
          ? 'silent'
          : `with ${selectedSound.label} audio`;
      setStatusMessage(
        `Exported ${config.durationSec}s ${result.extension.toUpperCase()} video (${formatSpec.width} × ${formatSpec.height} px, ${audioLabel}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not record video.';
      if (msg !== 'Video export canceled.') {
        setErrorMessage(msg);
      } else {
        setStatusMessage('Video export canceled.');
      }
    } finally {
      abortRef.current = null;
      setRecordingVideo(false);
      setVideoProgress(0);
    }
  };

  const handleCancelVideo = () => {
    abortRef.current?.abort();
  };

  const stageAspectStyle = useMemo<React.CSSProperties>(
    () => ({
      aspectRatio: `${formatSpec.width} / ${formatSpec.height}`,
      maxHeight: config.format === '9:16' ? '640px' : '540px',
    }),
    [formatSpec, config.format]
  );

  const currentSec = (progress * config.durationSec).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Quick Campaign Presets Strip */}
      <div className="flex flex-col gap-3 border-b border-zinc-200 pb-4 dark:border-[#27272A] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <span className="mr-1 shrink-0 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Campaigns:
          </span>
          {PROMO_CAMPAIGN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset.patch)}
              className="min-h-9 shrink-0 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white cursor-pointer whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleResetAll}
          className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-400 dark:hover:text-white cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      {/* Main Split Studio */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left: Live Stage + Transport Bar */}
        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-100/80 p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#09090B]">
            <div
              className="relative flex w-full items-center justify-center"
              style={stageAspectStyle}
            >
              <canvas
                ref={canvasRef}
                aria-label="Live programmatic advertisement preview"
                className="h-full w-full rounded-xl object-contain shadow-2xl shadow-black/25"
              />
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex flex-col gap-3 border-b border-zinc-200 pb-4 dark:border-[#27272A] sm:flex-row sm:items-center sm:gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={playing ? 'Pause animation' : 'Play animation'}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
              >
                {playing ? (
                  <>
                    <Pause className="mr-1.5 h-3.5 w-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                title="Restart from beginning"
                aria-label="Restart from beginning"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleSound}
                disabled={config.sound === 'none'}
                title={
                  config.sound === 'none'
                    ? 'Select a soundtrack in Style to enable preview audio'
                    : soundEnabled
                    ? 'Mute preview sound'
                    : 'Play synced soundtrack'
                }
                aria-label={soundEnabled ? 'Mute preview sound' : 'Unmute preview sound'}
                aria-pressed={soundEnabled && config.sound !== 'none'}
                className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border px-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                  soundEnabled && config.sound !== 'none'
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                {soundEnabled && config.sound !== 'none' ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={handleJumpKeyFrame}
                className="inline-flex min-h-10 items-center rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                Key Frame
              </button>
            </div>

            <div className="flex flex-1 items-center gap-3 min-w-0">
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={progress}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Animation timeline scrubber"
                className="w-full accent-zinc-950 dark:accent-white cursor-pointer"
              />
              <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                {currentSec}s / {config.durationSec}.0s
              </span>
            </div>
          </div>

          {/* Unboxed Format Metadata Line */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <span>{formatSpec.width} × {formatSpec.height} px</span>
              <span aria-hidden="true">·</span>
              <span>{formatSpec.useCase}</span>
              <span aria-hidden="true">·</span>
              <span>30 fps vector canvas</span>
            </div>
            <span>Zero AI generation</span>
          </div>

          {/* Inline Playback Preview after Recording */}
          {recordedVideo && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Recorded Video Ready
                  </h3>
                  <p className="font-mono text-xs text-zinc-500 tabular-nums">
                    {recordedVideo.filename} · {(recordedVideo.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadRecordedVideo(recordedVideo)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Again
                </button>
              </div>
              <video
                src={recordedVideo.url}
                controls
                loop
                playsInline
                className="max-h-72 w-full rounded-xl bg-black object-contain"
              />
            </div>
          )}
        </div>

        {/* Right: Inspector Controls */}
        <aside className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-5">
          {/* Scene Selector */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Motion Scene
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PROMO_SCENES.map((scene) => {
                const active = config.scene === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      const nextScene = scene.id as PromoSceneId;
                      updateField('scene', nextScene);
                      progressRef.current = 0;
                      setProgress(0);
                      setPlaying(true);
                      if (soundEnabled && config.sound !== 'none') {
                        startPreviewAudio({ scene: nextScene });
                      }
                    }}
                    className={`min-h-10 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                      active
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    {scene.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Segmented Inspector Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-[#09090B]">
            {(
              [
                { id: 'copy', label: 'Copy' },
                { id: 'style', label: 'Style' },
                { id: 'export', label: 'Export' },
              ] as const
            ).map((tab) => {
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`min-h-9 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* COPY TAB */}
          {inspectorTab === 'copy' && (
            <div className="space-y-3.5">
              <div>
                <label htmlFor="promo-kicker" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Top Eyebrow
                </label>
                <input
                  id="promo-kicker"
                  type="text"
                  maxLength={42}
                  value={config.kicker}
                  onChange={(e) => updateField('kicker', e.target.value)}
                  className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="promo-headline" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Headline
                </label>
                <textarea
                  id="promo-headline"
                  rows={2}
                  maxLength={90}
                  value={config.headline}
                  onChange={(e) => updateField('headline', e.target.value)}
                  className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="promo-subheadline" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Subheadline
                </label>
                <textarea
                  id="promo-subheadline"
                  rows={2}
                  maxLength={120}
                  value={config.subheadline}
                  onChange={(e) => updateField('subheadline', e.target.value)}
                  className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              {config.scene === 'scratch-reveal' ? (
                <div className="space-y-3 border-t border-zinc-200 pt-3.5 dark:border-[#27272A]">
                  <div>
                    <label htmlFor="promo-reveal-label" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Reveal Label
                    </label>
                    <input
                      id="promo-reveal-label"
                      type="text"
                      maxLength={40}
                      value={config.revealLabel}
                      onChange={(e) => updateField('revealLabel', e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-reveal-code" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Reveal Code / Message
                    </label>
                    <input
                      id="promo-reveal-code"
                      type="text"
                      maxLength={24}
                      value={config.revealCode}
                      onChange={(e) => updateField('revealCode', e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm uppercase text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 border-t border-zinc-200 pt-3.5 dark:border-[#27272A]">
                  <div>
                    <label htmlFor="promo-quote" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Sample Card Quote
                    </label>
                    <textarea
                      id="promo-quote"
                      rows={3}
                      maxLength={180}
                      value={config.cardQuote}
                      onChange={(e) => updateField('cardQuote', e.target.value)}
                      className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="promo-author" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Card Attribution
                    </label>
                    <input
                      id="promo-author"
                      type="text"
                      maxLength={48}
                      value={config.cardAuthor}
                      onChange={(e) => updateField('cardAuthor', e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 border-t border-zinc-200 pt-3.5 dark:border-[#27272A]">
                <div>
                  <label htmlFor="promo-cta" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    CTA Button
                  </label>
                  <input
                    id="promo-cta"
                    type="text"
                    maxLength={28}
                    value={config.ctaText}
                    onChange={(e) => updateField('ctaText', e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="promo-url" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Display URL
                  </label>
                  <input
                    id="promo-url"
                    type="text"
                    maxLength={48}
                    value={config.ctaUrl}
                    onChange={(e) => updateField('ctaUrl', e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STYLE TAB */}
          {inspectorTab === 'style' && (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Aspect Ratio
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PROMO_FORMATS.map((fmt) => {
                    const active = config.format === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => updateField('format', fmt.id as PromoFormatId)}
                        className={`min-h-10 rounded-lg border px-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        <div className="whitespace-nowrap">{fmt.label}</div>
                        <div className="font-mono text-[10px] opacity-70 tabular-nums">
                          {fmt.width}×{fmt.height}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Color Palette
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PROMO_PALETTES.map((p) => {
                    const active = config.palette === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => updateField('palette', p.id as PromoPaletteId)}
                        className={`flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-zinc-950 bg-zinc-100 text-zinc-950 dark:border-white dark:bg-zinc-800 dark:text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded border border-black/15"
                          style={{
                            background: `linear-gradient(135deg, ${p.bgStart} 45%, ${p.accent} 100%)`,
                          }}
                        />
                        <span className="truncate">{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Headline Font
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PROMO_FONTS.map((font) => {
                    const active = config.font === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => updateField('font', font.id as PromoFontId)}
                        className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        {font.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Brand Mark
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PROMO_MARKS.map((mark) => {
                    const active = config.mark === mark.id;
                    return (
                      <button
                        key={mark.id}
                        type="button"
                        onClick={() => updateField('mark', mark.id as PromoMarkId)}
                        className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        {mark.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <span>Video Duration</span>
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">Up to 30s</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PROMO_DURATIONS.map((sec) => {
                    const active = config.durationSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          updateField('durationSec', sec);
                          progressRef.current = 0;
                          setProgress(0);
                          if (soundEnabled && config.sound !== 'none') {
                            startPreviewAudio({ durationSec: sec });
                          }
                        }}
                        className={`min-h-9 rounded-lg border font-mono text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-zinc-200 pt-3.5 dark:border-[#27272A]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <Music className="h-3.5 w-3.5" />
                    <span>Soundtrack</span>
                  </div>
                  <button
                    type="button"
                    disabled={config.sound === 'none'}
                    onClick={handlePreviewSound}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    {previewingSound ? (
                      <>
                        <Square className="h-3 w-3" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3 w-3" />
                        Preview
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {PROMO_SOUNDS.map((track) => {
                    const active = config.sound === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          const nextSound = track.id as PromoSoundId;
                          updateField('sound', nextSound);
                          if (nextSound === 'none') {
                            stopPreviewAudio();
                          } else if (soundEnabled) {
                            startPreviewAudio({ sound: nextSound });
                          }
                        }}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                        }`}
                      >
                        <div className="text-xs font-medium">{track.label}</div>
                        <div className="text-[11px] opacity-75">{track.description}</div>
                      </button>
                    );
                  })}
                </div>

                {config.sound !== 'none' && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                      <label htmlFor="promo-volume">Mix Volume</label>
                      <span className="font-mono tabular-nums">{Math.round(config.volume * 100)}%</span>
                    </div>
                    <input
                      id="promo-volume"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={config.volume}
                      onChange={(e) => {
                        const nextVol = Number(e.target.value);
                        updateField('volume', nextVol);
                      }}
                      onPointerUp={(e) => {
                        const nextVol = Number(e.currentTarget.value);
                        if (previewingSound || (soundEnabled && playing)) {
                          startPreviewAudio({ volume: nextVol });
                        }
                      }}
                      onKeyUp={(e) => {
                        const nextVol = Number(e.currentTarget.value);
                        if (previewingSound || (soundEnabled && playing)) {
                          startPreviewAudio({ volume: nextVol });
                        }
                      }}
                      className="w-full accent-zinc-950 dark:accent-white cursor-pointer"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2.5 border-t border-zinc-200 pt-3.5 dark:border-[#27272A]">
                <label className="flex min-h-9 items-center justify-between gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <span>Include QR code beside CTA</span>
                  <input
                    type="checkbox"
                    checked={config.showQr}
                    onChange={(e) => updateField('showQr', e.target.checked)}
                    className="h-4 w-4 accent-zinc-950 dark:accent-white"
                  />
                </label>
                <label className="flex min-h-9 items-center justify-between gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <span>Ambient floating motes</span>
                  <input
                    type="checkbox"
                    checked={config.showParticles}
                    onChange={(e) => updateField('showParticles', e.target.checked)}
                    className="h-4 w-4 accent-zinc-950 dark:accent-white"
                  />
                </label>
              </div>
            </div>
          )}

          {/* EXPORT TAB */}
          {inspectorTab === 'export' && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                All images and videos render directly in your browser from pure vector typography and motion code — no AI generation or server queue.
              </p>

              <button
                type="button"
                disabled={exportingPng || recordingVideo}
                onClick={() => void handleDownloadPng()}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
              >
                {exportingPng ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering PNG…
                  </>
                ) : (
                  <>
                    <ImageIcon className="h-4 w-4" />
                    Download {config.format} PNG
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={exportingZip || recordingVideo}
                onClick={() => void handleDownloadPack()}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-4 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                {exportingZip ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Packaging 4 sizes…
                  </>
                ) : (
                  <>
                    <Package className="h-4 w-4" />
                    Download All 4 Sizes (ZIP)
                  </>
                )}
              </button>

              <div className="border-t border-zinc-200 pt-3 dark:border-[#27272A] space-y-2.5">
                {recordingVideo ? (
                  <>
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      <span>Recording {config.durationSec}s motion ad…</span>
                      <span className="font-mono tabular-nums">{videoProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="h-full bg-zinc-950 transition-all duration-100 dark:bg-white"
                        style={{ width: `${videoProgress}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelVideo}
                      className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 text-xs font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Cancel Recording
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!videoSupport}
                    onClick={() => void handleExportVideo()}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-zinc-950 bg-transparent px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-950 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-[#09090B] cursor-pointer whitespace-nowrap"
                  >
                    <Film className="h-4 w-4" />
                    {videoSupport
                      ? `Export ${config.durationSec}s Video (.${videoSupport.extension})`
                      : 'Video Export Unavailable'}
                  </button>
                )}

                <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {videoSupport
                    ? `Format: ${videoSupport.extension.toUpperCase()} · ${formatSpec.width}×${formatSpec.height} · 30 fps · ${
                        config.sound === 'none' || config.volume <= 0.001
                          ? 'Silent'
                          : `Audio: ${selectedSound.label} (${Math.round(config.volume * 100)}%)`
                      }`
                    : 'Your browser does not expose MediaRecorder for canvas capture.'}
                </p>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {statusMessage && !errorMessage && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/25 dark:text-emerald-200"
            >
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
