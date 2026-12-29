import {defaultEffectSpec} from '../effects/effect-registry';
import type {EffectKind} from '../models/effect.model';
import type {Clip} from '../models/studio.model';
import {DEFAULT_TRANSFORM} from '../services/keyframe.service';
import {EFFECT_LABELS} from '../models/effect.model';

export function createEffectClip(
  trackId: string,
  kind: EffectKind,
  startTimeMs: number,
  durationMs = 4000
): Clip {
  const spec = defaultEffectSpec(kind);
  return {
    id: `clip_fx_${Date.now()}_${Math.floor(startTimeMs)}`,
    trackId,
    name: EFFECT_LABELS[kind],
    kind: 'effect',
    startTimeMs,
    durationMs,
    inPointMs: 0,
    outPointMs: durationMs,
    baseTransform: {...DEFAULT_TRANSFORM},
    keyframes: [],
    cssPreset: 'none',
    cssPresetDurationMs: 400,
    blendMode: kind === 'fx-particles' || kind === 'overlay-fight-hud' ? 'screen' : 'normal',
    effect: spec,
  };
}
