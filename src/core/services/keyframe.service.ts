import type {
  Clip,
  CssAnimationPreset,
  EasingKind,
  Keyframe,
  TransformState,
} from '@core/models/studio.model';

export const DEFAULT_TRANSFORM: TransformState = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  blur: 0,
  brightness: 1,
  contrast: 1,
  saturate: 1,
  volume: 1,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function applyEasing(t: number, easing: EasingKind): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'step':
      return x < 1 ? 0 : 1;
    case 'linear':
    default:
      return x;
  }
}

const NUMERIC_PROPS: Array<keyof TransformState> = [
  'x',
  'y',
  'scale',
  'rotation',
  'opacity',
  'blur',
  'brightness',
  'contrast',
  'saturate',
  'volume',
];

/**
 * Evaluates a clip's interpolated transform & filter state at a given project timeline time (ms).
 */
export function interpolateClipState(clip: Clip, projectTimeMs: number): TransformState {
  const localTimeMs = clamp(projectTimeMs - clip.startTimeMs, 0, clip.durationMs);
  const result: TransformState = {...clip.baseTransform};

  if (!clip.keyframes || clip.keyframes.length === 0) {
    return applyCssPresetToTransform(result, clip.cssPreset, localTimeMs, clip.cssPresetDurationMs);
  }

  const sorted = [...clip.keyframes].sort((a, b) => a.timeMs - b.timeMs);

  for (const prop of NUMERIC_PROPS) {
    const relevant = sorted.filter((kf) => kf.values[prop] !== undefined);
    if (relevant.length === 0) continue;

    if (localTimeMs <= relevant[0].timeMs) {
      result[prop] = relevant[0].values[prop] as number;
      continue;
    }
    if (localTimeMs >= relevant[relevant.length - 1].timeMs) {
      result[prop] = relevant[relevant.length - 1].values[prop] as number;
      continue;
    }

    for (let i = 0; i < relevant.length - 1; i++) {
      const a = relevant[i];
      const b = relevant[i + 1];
      if (localTimeMs >= a.timeMs && localTimeMs <= b.timeMs) {
        const span = Math.max(1, b.timeMs - a.timeMs);
        const progress = applyEasing((localTimeMs - a.timeMs) / span, b.easing);
        const startVal = a.values[prop] as number;
        const endVal = b.values[prop] as number;
        result[prop] = startVal + (endVal - startVal) * progress;
        break;
      }
    }
  }

  return applyCssPresetToTransform(result, clip.cssPreset, localTimeMs, clip.cssPresetDurationMs);
}

/**
 * Deterministic mathematical mirror of CSS animation presets so both the
 * DOM stage preview and OffscreenCanvas VideoEncoder export match frame-for-frame.
 */
export function applyCssPresetToTransform(
  state: TransformState,
  preset: CssAnimationPreset,
  localTimeMs: number,
  presetDurationMs: number
): TransformState {
  if (preset === 'none') return state;
  const dur = Math.max(80, presetDurationMs || 400);
  const p = clamp(localTimeMs / dur, 0, 1);
  const easeOut = applyEasing(p, 'easeOut');
  const next = {...state};

  switch (preset) {
    case 'anime-subtitle-pop': {
      next.opacity *= easeOut;
      next.y += (1 - easeOut) * 10;
      next.scale *= 0.92 + 0.08 * easeOut;
      break;
    }
    case 'character-entrance': {
      next.opacity *= easeOut;
      next.y += (1 - easeOut) * 28;
      break;
    }
    case 'character-bounce': {
      const phase = ((localTimeMs % dur) / dur) * Math.PI * 2;
      next.y += Math.sin(phase) * -7;
      break;
    }
    case 'slow-zoom': {
      next.scale *= 1 + 0.06 * p;
      break;
    }
    case 'parallax-drift': {
      next.x += -14 + 28 * p;
      next.scale *= 1.04;
      break;
    }
    case 'cinematic-fade': {
      next.opacity *= p;
      break;
    }
    case 'shake-impact': {
      if (localTimeMs <= dur) {
        const decay = 1 - p;
        next.x += Math.sin(p * Math.PI * 8) * 10 * decay;
        next.y += Math.cos(p * Math.PI * 6) * 6 * decay;
      }
      break;
    }
  }

  return next;
}

export function formatTimecode(ms: number, fps: number): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const frameDuration = 1000 / Math.max(1, fps);
  const frames = Math.floor((safeMs % 1000) / frameDuration);

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
    String(Math.min(fps - 1, frames)).padStart(2, '0'),
  ].join(':');
}

export function formatShortSeconds(ms: number): string {
  const s = ms / 1000;
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    const rem = (s % 60).toFixed(1).padStart(4, '0');
    return `${mins}:${rem}`;
  }
  return `${s.toFixed(1)}s`;
}

export function formatSequenceDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  return `${seconds}s`;
}

export const SEQUENCE_DURATION_PRESETS = [10000, 30000, 60000, 300000, 1800000] as const;

export interface ParsedSubtitleCue {
  startTimeMs: number;
  endTimeMs: number;
  text: string;
}

function parseTimestampToMs(raw: string): number {
  // Supports 00:00:01,500 or 00:00:01.500 or 00:01.500
  const normalized = raw.trim().replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    const s = parseFloat(parts[2]) || 0;
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10) || 0;
    const s = parseFloat(parts[1]) || 0;
    return Math.round((m * 60 + s) * 1000);
  }
  return 0;
}

/**
 * Parses .srt, .vtt, or timestamped script lines into timeline subtitle cues.
 */
export function parseSrtOrVtt(input: string): ParsedSubtitleCue[] {
  const cleaned = input.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '').trim();
  if (!cleaned) return [];

  const blocks = cleaned.split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx !== -1) {
      const [startRaw, endRaw] = lines[arrowIdx].split('-->');
      const startTimeMs = parseTimestampToMs(startRaw);
      const endTimeMs = Math.max(startTimeMs + 300, parseTimestampToMs(endRaw.split(/\s+/)[0]));
      const text = lines.slice(arrowIdx + 1).join('\n').trim();
      if (text) {
        cues.push({startTimeMs, endTimeMs, text});
      }
    }
  }

  return cues;
}

export function upsertKeyframe(
  keyframes: Keyframe[],
  timeMs: number,
  values: Partial<TransformState>,
  easing: EasingKind = 'easeOut'
): Keyframe[] {
  const roundedMs = Math.max(0, Math.round(timeMs));
  const existingIdx = keyframes.findIndex((kf) => Math.abs(kf.timeMs - roundedMs) <= 40);
  if (existingIdx >= 0) {
    const copy = [...keyframes];
    copy[existingIdx] = {
      ...copy[existingIdx],
      easing,
      values: {...copy[existingIdx].values, ...values},
    };
    return copy;
  }
  const next: Keyframe = {
    id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timeMs: roundedMs,
    easing,
    values,
  };
  return [...keyframes, next].sort((a, b) => a.timeMs - b.timeMs);
}
