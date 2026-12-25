export type PromoSoundId =
  | 'none'
  | 'ambient-pulse'
  | 'kinetic-whoosh'
  | 'lofi-editorial'
  | 'reveal-chime';

export interface PromoSoundSpec {
  id: PromoSoundId;
  label: string;
  description: string;
}

export const PROMO_SOUNDS: PromoSoundSpec[] = [
  { id: 'none', label: 'Silent', description: 'Export video with no audio track.' },
  {
    id: 'kinetic-whoosh',
    label: 'Launch Pulse',
    description: 'Clean whoosh transitions, soft ticks, and a crisp outro chord.',
  },
  {
    id: 'ambient-pulse',
    label: 'Ambient Studio',
    description: 'Warm evolving pads with a calm rhythmic pulse.',
  },
  {
    id: 'lofi-editorial',
    label: 'Editorial Keys',
    description: 'Soft warm chords ideal for writing and workflow demos.',
  },
  {
    id: 'reveal-chime',
    label: 'Reveal Chime',
    description: 'Bright ascending chimes with foil-sweep texture for drops.',
  },
];

export interface SchedulePromoAudioOptions {
  sound: PromoSoundId;
  scene: string;
  durationSec: number;
  volume: number; // 0..1
  startOffsetSec?: number;
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    startAt: number;
    duration: number;
    type?: OscillatorType;
    gain: number;
    attack?: number;
    release?: number;
    detune?: number;
  }
) {
  const {
    freq,
    startAt,
    duration,
    type = 'sine',
    gain,
    attack = 0.02,
    release = Math.min(0.25, duration * 0.45),
    detune = 0,
  } = opts;
  if (duration <= 0.01 || gain <= 0.0001) return;

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (detune) osc.detune.setValueAtTime(detune, startAt);

  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(gain, startAt + Math.min(attack, duration * 0.4));
  const holdEnd = Math.max(startAt + attack, startAt + duration - release);
  env.gain.setValueAtTime(gain, holdEnd);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(env);
  env.connect(dest);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.04);
}

function playWhoosh(
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  startAt: number,
  duration: number,
  gain: number,
  sweepUp = true
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(1.6, startAt);
  filter.frequency.setValueAtTime(sweepUp ? 220 : 1800, startAt);
  filter.frequency.exponentialRampToValueAtTime(sweepUp ? 1900 : 280, startAt + duration);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(gain, startAt + duration * 0.45);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.start(startAt);
  src.stop(startAt + duration + 0.05);
}

function playClickTick(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  gain: number,
  freq = 1250
) {
  playTone(ctx, dest, {
    freq,
    startAt,
    duration: 0.032,
    type: 'triangle',
    gain,
    attack: 0.002,
    release: 0.025,
  });
}

/**
 * Schedules a complete programmatic soundtrack + motion-synced sound cues
 * into the given AudioContext destination. Returns a cleanup function that
 * disconnects the master gain cleanly when paused or stopped.
 */
export function schedulePromoAudio(
  ctx: AudioContext,
  destination: AudioNode,
  options: SchedulePromoAudioOptions
): () => void {
  const { sound, scene, durationSec, volume } = options;
  if (sound === 'none' || volume <= 0.001) {
    return () => undefined;
  }

  const master = ctx.createGain();
  const baseTime = ctx.currentTime + 0.02;
  const safeVol = Math.min(1, Math.max(0, volume)) * 0.55;
  master.gain.setValueAtTime(safeVol, baseTime);
  // Gentle fade-out at end of video so recordings never clip
  const fadeStart = baseTime + Math.max(0.1, durationSec - 0.65);
  master.gain.setValueAtTime(safeVol, fadeStart);
  master.gain.exponentialRampToValueAtTime(0.0001, baseTime + durationSec + 0.12);

  // Subtle low-pass filter to keep synthesized tones warm & broadcast-clean
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.setValueAtTime(sound === 'reveal-chime' ? 5200 : 3200, baseTime);
  master.connect(warmth);
  warmth.connect(destination);

  const noiseBuffer = createNoiseBuffer(ctx, 1.4);

  const chords: number[][] = [
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [110.0, 164.81, 196.0, 261.63], // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [146.83, 220.0, 261.63, 349.23], // Dm7
  ];

  // 1. Scene-synced motion cues
  playWhoosh(ctx, master, noiseBuffer, baseTime + 0.08, 0.55, 0.22, true);
  if (scene === 'type-to-card') {
    const typeStart = durationSec * 0.14;
    const typeEnd = durationSec * 0.66;
    const tickCount = Math.min(34, Math.max(10, Math.round((typeEnd - typeStart) * 7)));
    for (let i = 0; i < tickCount; i += 1) {
      const tt = typeStart + ((typeEnd - typeStart) * i) / tickCount;
      playClickTick(ctx, master, baseTime + tt, 0.055, 1100 + (i % 4) * 140);
    }
    playWhoosh(ctx, master, noiseBuffer, baseTime + durationSec * 0.66, 0.45, 0.26, true);
  } else if (scene === 'scratch-reveal') {
    playWhoosh(ctx, master, noiseBuffer, baseTime + durationSec * 0.28, Math.min(1.2, durationSec * 0.35), 0.24, true);
    const chimeNotes = [523.25, 659.25, 783.99, 1046.5];
    chimeNotes.forEach((f, idx) => {
      playTone(ctx, master, {
        freq: f,
        startAt: baseTime + durationSec * 0.64 + idx * 0.09,
        duration: 0.75,
        type: 'sine',
        gain: 0.14,
        attack: 0.008,
      });
    });
  } else if (scene === 'theme-sweep' || scene === 'card-stack' || scene === 'storyboard') {
    const beats = 4;
    for (let i = 1; i < beats; i += 1) {
      const cue = (durationSec * i) / beats;
      playWhoosh(ctx, master, noiseBuffer, baseTime + cue - 0.18, 0.42, 0.16, true);
    }
  } else if (scene === 'split-compare') {
    playWhoosh(ctx, master, noiseBuffer, baseTime + durationSec * 0.46, 0.6, 0.26, true);
  }

  // 2. Musical bed by soundtrack preset
  if (sound === 'kinetic-whoosh') {
    const barLen = Math.max(1.8, Math.min(3.0, durationSec / Math.max(2, Math.round(durationSec / 2.5))));
    let cursor = 0;
    let chordIdx = 0;
    while (cursor < durationSec - 0.2) {
      const chord = chords[chordIdx % chords.length];
      const len = Math.min(barLen, durationSec - cursor);
      // Punchy soft kick pulse
      for (let b = 0; b < len; b += 0.5) {
        const bt = baseTime + cursor + b;
        if (bt >= baseTime + durationSec - 0.15) break;
        const kickOsc = ctx.createOscillator();
        const kickEnv = ctx.createGain();
        kickOsc.type = 'sine';
        kickOsc.frequency.setValueAtTime(118, bt);
        kickOsc.frequency.exponentialRampToValueAtTime(42, bt + 0.11);
        kickEnv.gain.setValueAtTime(0.0001, bt);
        kickEnv.gain.linearRampToValueAtTime(b % 1 === 0 ? 0.26 : 0.11, bt + 0.008);
        kickEnv.gain.exponentialRampToValueAtTime(0.0001, bt + 0.18);
        kickOsc.connect(kickEnv);
        kickEnv.connect(master);
        kickOsc.start(bt);
        kickOsc.stop(bt + 0.22);
      }
      // Subtle harmonic stab
      chord.slice(1).forEach((f) => {
        playTone(ctx, master, {
          freq: f,
          startAt: baseTime + cursor,
          duration: len * 0.92,
          type: 'triangle',
          gain: 0.055,
          attack: 0.08,
        });
      });
      cursor += barLen;
      chordIdx += 1;
    }
  } else if (sound === 'ambient-pulse') {
    const barLen = Math.max(2.5, Math.min(4.2, durationSec / Math.max(2, Math.round(durationSec / 3.5))));
    let cursor = 0;
    let chordIdx = 0;
    while (cursor < durationSec) {
      const chord = chords[chordIdx % chords.length];
      const len = Math.min(barLen + 0.6, durationSec - cursor + 0.1);
      chord.forEach((f, nIdx) => {
        playTone(ctx, master, {
          freq: f,
          startAt: baseTime + cursor,
          duration: len,
          type: 'sine',
          gain: nIdx === 0 ? 0.12 : 0.065,
          attack: 0.45,
          detune: nIdx % 2 === 0 ? -4 : 4,
        });
      });
      // Soft ambient sparkle tick
      for (let s = 0.6; s < len - 0.5; s += 1.2) {
        const note = chord[Math.floor(s * 2) % chord.length] * 2;
        playTone(ctx, master, {
          freq: note,
          startAt: baseTime + cursor + s,
          duration: 0.55,
          type: 'sine',
          gain: 0.04,
          attack: 0.02,
        });
      }
      cursor += barLen;
      chordIdx += 1;
    }
  } else if (sound === 'lofi-editorial') {
    const barLen = Math.max(2.2, Math.min(3.4, durationSec / Math.max(2, Math.round(durationSec / 2.8))));
    let cursor = 0;
    let chordIdx = 0;
    while (cursor < durationSec - 0.1) {
      const chord = chords[chordIdx % chords.length];
      const len = Math.min(barLen, durationSec - cursor);
      // Warm Rhodes-like rolled chord
      chord.forEach((f, idx) => {
        playTone(ctx, master, {
          freq: f * (idx === 0 ? 1 : 2),
          startAt: baseTime + cursor + idx * 0.035,
          duration: Math.max(0.4, len * 0.95),
          type: idx === 0 ? 'sine' : 'triangle',
          gain: idx === 0 ? 0.12 : 0.045,
          attack: 0.015,
          release: Math.min(0.6, len * 0.5),
        });
      });
      // Soft mid-bar second touch
      if (len > 1.4) {
        playTone(ctx, master, {
          freq: chord[2] * 2,
          startAt: baseTime + cursor + len * 0.55,
          duration: 0.55,
          type: 'sine',
          gain: 0.05,
          attack: 0.01,
        });
      }
      cursor += barLen;
      chordIdx += 1;
    }
  } else if (sound === 'reveal-chime') {
    const pentatonic = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25, 783.99];
    const stepLen = Math.max(0.32, Math.min(0.55, durationSec / 14));
    for (let t = 0.25; t < durationSec - 0.7; t += stepLen) {
      const idx = Math.floor(t / stepLen) % pentatonic.length;
      playTone(ctx, master, {
        freq: pentatonic[idx],
        startAt: baseTime + t,
        duration: 0.65,
        type: 'sine',
        gain: 0.075,
        attack: 0.008,
      });
    }
    // Warm bass anchor
    let cursor = 0;
    let cIdx = 0;
    while (cursor < durationSec - 0.3) {
      playTone(ctx, master, {
        freq: chords[cIdx % chords.length][0],
        startAt: baseTime + cursor,
        duration: Math.min(3.2, durationSec - cursor),
        type: 'sine',
        gain: 0.12,
        attack: 0.25,
      });
      cursor += 3.0;
      cIdx += 1;
    }
  }

  // Final resolve bell near end
  const outroStart = baseTime + Math.max(0.2, durationSec - 1.1);
  [261.63, 329.63, 392.0, 523.25].forEach((f, idx) => {
    playTone(ctx, master, {
      freq: f,
      startAt: outroStart + idx * 0.04,
      duration: 1.15,
      type: 'sine',
      gain: sound === 'ambient-pulse' ? 0.055 : 0.07,
      attack: 0.03,
      release: 0.8,
    });
  });

  return () => {
    try {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
      window.setTimeout(() => {
        try {
          master.disconnect();
          warmth.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }, 220);
    } catch {
      // Ignore cleanup errors
    }
  };
}
