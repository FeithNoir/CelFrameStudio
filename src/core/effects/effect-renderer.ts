import type {AssetRecord, Clip} from '../models/studio.model';
import {defaultEffectSpec} from './effect-registry';
import type {DrawCtx, EffectDrawInput} from './effect-draw';
import {drawBackdrop} from './forge/fx-backdrop';
import {drawEmblem3d} from './forge/emblem-3d';
import {drawFloorShader} from './forge/fx-floor-shader';
import {drawParticles} from './forge/fx-particles';
import {drawCardParchment} from './overlays/card-parchment';
import {drawFightHud} from './overlays/overlay-fight-hud';
import {drawOrnamentParchment} from './overlays/ornament-parchment';
import {drawTitleFireSweep} from './titles/title-fire-sweep';
import {drawTitleImpact} from './titles/title-impact';

export type {DrawCtx};

export interface RenderEffectOptions {
  width: number;
  height: number;
  source?: CanvasImageSource | null;
  sourceMissing?: boolean;
}

/**
 * Shared Canvas 2D effect compositor used by both StageViewport and the exporter.
 * Time is mapped as seconds internally; callers pass milliseconds so clip stretch
 * scales the animation.
 */
export async function renderEffect(
  ctx: DrawCtx,
  clip: Clip,
  localMs: number,
  durMs: number,
  src: CanvasImageSource | null | undefined,
  options: RenderEffectOptions
): Promise<void> {
  const spec = clip.effect ?? defaultEffectSpec('title-impact');
  const input: EffectDrawInput = {
    ctx,
    width: options.width,
    height: options.height,
    localMs,
    durationMs: Math.max(1, durMs),
    seed: spec.seed ?? 18427,
    params: spec.params,
    transparentBackground: Boolean(spec.transparentBackground),
    source: src ?? options.source ?? null,
    sourceMissing: options.sourceMissing,
  };

  switch (spec.effect) {
    case 'title-impact':
      drawTitleImpact(input);
      return;
    case 'title-fire-sweep':
      drawTitleFireSweep(input);
      return;
    case 'fx-particles':
      drawParticles(input);
      return;
    case 'fx-floor-shader':
      drawFloorShader(input);
      return;
    case 'fx-backdrop':
      drawBackdrop(input);
      return;
    case 'emblem-3d':
      await drawEmblem3d(input);
      return;
    case 'card-parchment':
      drawCardParchment(input);
      return;
    case 'ornament-parchment':
      drawOrnamentParchment(input);
      return;
    case 'overlay-fight-hud':
      drawFightHud(input);
      return;
  }
}

export function resolveEffectSource(
  clip: Clip,
  assets: AssetRecord[]
): {sourceAsset?: AssetRecord; missing: boolean} {
  const sourceId = clip.effect?.sourceAssetId || clip.assetId;
  if (!sourceId) return {missing: false};
  const sourceAsset = assets.find((asset) => asset.id === sourceId);
  if (!sourceAsset || sourceAsset.missing) return {sourceAsset, missing: true};
  return {sourceAsset, missing: false};
}

export function effectLocalTimeMs(clip: Clip, projectTimeMs: number): number {
  return Math.max(0, projectTimeMs - clip.startTimeMs + clip.inPointMs);
}
