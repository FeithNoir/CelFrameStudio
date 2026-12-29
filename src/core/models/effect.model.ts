export type EffectKind =
  | 'emblem-3d'
  | 'fx-particles'
  | 'fx-floor-shader'
  | 'fx-backdrop'
  | 'title-impact'
  | 'title-fire-sweep'
  | 'card-parchment'
  | 'ornament-parchment'
  | 'overlay-fight-hud';

export type EffectParamValue = number | string | boolean;

export interface EffectSpec {
  readonly effect: EffectKind;
  readonly params: Record<string, EffectParamValue>;
  readonly seed?: number;
  readonly sourceAssetId?: string;
  readonly transparentBackground?: boolean;
}

export type EffectParamControl = 'text' | 'number' | 'select' | 'boolean' | 'color';

export interface EffectParamField {
  key: string;
  label: string;
  control: EffectParamControl;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{value: string; label: string}>;
}

export const EFFECT_KINDS: readonly EffectKind[] = [
  'title-impact',
  'title-fire-sweep',
  'fx-particles',
  'fx-floor-shader',
  'fx-backdrop',
  'emblem-3d',
  'card-parchment',
  'ornament-parchment',
  'overlay-fight-hud',
] as const;

export const EFFECT_LABELS: Record<EffectKind, string> = {
  'emblem-3d': '3D Emblem',
  'fx-particles': 'Particles',
  'fx-floor-shader': 'Floor Shader',
  'fx-backdrop': 'Backdrop',
  'title-impact': 'Impact Title',
  'title-fire-sweep': 'Fire Sweep Title',
  'card-parchment': 'Parchment Card',
  'ornament-parchment': 'Parchment Ornament',
  'overlay-fight-hud': 'Fight HUD',
};

export function isThreeDEffect(kind: EffectKind | undefined): boolean {
  return kind === 'emblem-3d';
}
