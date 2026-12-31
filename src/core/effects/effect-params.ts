import type {EffectKind, EffectParamValue, EffectSpec} from '../models/effect.model';
import {defaultEffectSpec, effectParamFields} from './effect-registry';

function clampNumber(value: number, min?: number, max?: number): number {
  let next = value;
  if (typeof min === 'number') next = Math.max(min, next);
  if (typeof max === 'number') next = Math.min(max, next);
  return next;
}

export function sanitizeEffectSpec(spec: EffectSpec): EffectSpec {
  const defaults = defaultEffectSpec(spec.effect);
  const fields = effectParamFields(spec.effect);
  const params: Record<string, EffectParamValue> = {...defaults.params};

  for (const field of fields) {
    const raw = spec.params[field.key];
    if (raw === undefined) continue;
    if (field.control === 'number') {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isFinite(numeric)) params[field.key] = clampNumber(numeric, field.min, field.max);
      continue;
    }
    if (field.control === 'boolean') {
      if (typeof raw === 'boolean') params[field.key] = raw;
      else if (raw === 'true' || raw === 1 || raw === '1') params[field.key] = true;
      else if (raw === 'false' || raw === 0 || raw === '0') params[field.key] = false;
      continue;
    }
    if (field.control === 'select') {
      const allowed = new Set((field.options ?? []).map((option) => option.value));
      if (typeof raw === 'string' && allowed.has(raw)) params[field.key] = raw;
      continue;
    }
    if (typeof raw === 'string') params[field.key] = raw;
  }

  return {
    effect: spec.effect,
    params,
    seed: typeof spec.seed === 'number' && Number.isFinite(spec.seed) ? Math.max(1, spec.seed) : defaults.seed,
    sourceAssetId: spec.sourceAssetId,
    transparentBackground:
      typeof spec.transparentBackground === 'boolean'
        ? spec.transparentBackground
        : defaults.transparentBackground,
  };
}

export function sanitizeProjectEffects<T extends {clips: Array<{kind: string; effect?: EffectSpec}>}>(project: T): T {
  return {
    ...project,
    clips: project.clips.map((clip) =>
      clip.kind === 'effect' && clip.effect ? {...clip, effect: sanitizeEffectSpec(clip.effect)} : clip
    ),
  };
}

export function isKnownEffectKind(kind: string): kind is EffectKind {
  return (
    kind === 'emblem-3d' ||
    kind === 'fx-particles' ||
    kind === 'fx-floor-shader' ||
    kind === 'fx-backdrop' ||
    kind === 'title-impact' ||
    kind === 'title-fire-sweep' ||
    kind === 'card-parchment' ||
    kind === 'ornament-parchment' ||
    kind === 'overlay-fight-hud'
  );
}
