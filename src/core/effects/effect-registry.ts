import type {EffectKind, EffectParamField, EffectSpec} from '../models/effect.model';
import {EFFECT_KINDS, EFFECT_LABELS} from '../models/effect.model';

const DEFAULT_SEED = 18427;

export function defaultEffectSpec(kind: EffectKind): EffectSpec {
  switch (kind) {
    case 'title-impact':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        params: {
          text: 'IMPACT',
          template: 'slam',
          color: '#F4F3EF',
          accent: '#FF6B35',
        },
      };
    case 'title-fire-sweep':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: false,
        params: {
          text: 'ROLL CALL',
          subtitle: 'Episode 01',
          anchor: 'center',
        },
      };
    case 'fx-particles':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: true,
        params: {
          style: 'sparks',
          count: 48,
          intensity: 1,
        },
      };
    case 'fx-floor-shader':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: false,
        params: {
          style: 'lava',
          intensity: 1,
          perspective: true,
        },
      };
    case 'fx-backdrop':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: false,
        params: {
          theme: 'obsidian',
        },
      };
    case 'emblem-3d':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: true,
        params: {
          template: 'orbita',
          metalness: 0.72,
          rim: 0.55,
          glow: 0.4,
          darkness: 0.35,
        },
      };
    case 'card-parchment':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: true,
        params: {
          title: 'The Duel',
          body: 'Two blades. One manuscript.',
        },
      };
    case 'ornament-parchment':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: true,
        params: {
          style: 'border',
          label: 'MANUSCRIPT',
        },
      };
    case 'overlay-fight-hud':
      return {
        effect: kind,
        seed: DEFAULT_SEED,
        transparentBackground: true,
        params: {
          style: 'arcade',
          leftName: 'AKA',
          rightName: 'AO',
          scoreLeft: 0,
          scoreRight: 0,
          healthLeft: 100,
          healthRight: 100,
          round: 1,
          safeArea: true,
        },
      };
  }
}

export function effectParamFields(kind: EffectKind): EffectParamField[] {
  switch (kind) {
    case 'title-impact':
      return [
        {key: 'text', label: 'Title', control: 'text'},
        {
          key: 'template',
          label: 'Motion',
          control: 'select',
          options: [
            {value: 'slam', label: 'Slam'},
            {value: 'fire', label: 'Fire'},
            {value: 'rise', label: 'Rise'},
            {value: 'slideLeft', label: 'Slide Left'},
            {value: 'slideRight', label: 'Slide Right'},
          ],
        },
        {key: 'color', label: 'Fill', control: 'color'},
        {key: 'accent', label: 'Accent', control: 'color'},
      ];
    case 'title-fire-sweep':
      return [
        {key: 'text', label: 'Title', control: 'text'},
        {key: 'subtitle', label: 'Subtitle', control: 'text'},
        {
          key: 'anchor',
          label: 'Text Position',
          control: 'select',
          options: [
            {value: 'top', label: 'Top'},
            {value: 'center', label: 'Center'},
            {value: 'bottom', label: 'Bottom'},
          ],
        },
      ];
    case 'fx-particles':
      return [
        {
          key: 'style',
          label: 'Style',
          control: 'select',
          options: [
            {value: 'sparks', label: 'Sparks'},
            {value: 'embers', label: 'Embers'},
            {value: 'aura', label: 'Aura'},
            {value: 'swirl', label: 'Swirl'},
          ],
        },
        {key: 'count', label: 'Count', control: 'number', min: 8, max: 96, step: 1},
        {key: 'intensity', label: 'Intensity', control: 'number', min: 0.2, max: 2, step: 0.05},
      ];
    case 'fx-floor-shader':
      return [
        {
          key: 'style',
          label: 'Style',
          control: 'select',
          options: [
            {value: 'lava', label: 'Lava Cracks'},
            {value: 'runes', label: 'Golden Runes'},
            {value: 'arcane', label: 'Arcane Swirl'},
          ],
        },
        {key: 'intensity', label: 'Intensity', control: 'number', min: 0.2, max: 2, step: 0.05},
        {key: 'perspective', label: 'Perspective floor', control: 'boolean'},
      ];
    case 'fx-backdrop':
      return [
        {
          key: 'theme',
          label: 'Theme',
          control: 'select',
          options: [
            {value: 'obsidian', label: 'Obsidian'},
            {value: 'arena', label: 'Arena'},
            {value: 'mystic', label: 'Mystic'},
          ],
        },
      ];
    case 'emblem-3d':
      return [
        {
          key: 'template',
          label: 'Motion',
          control: 'select',
          options: [
            {value: 'armagedon', label: 'Armagedon'},
            {value: 'orbita', label: 'Orbita'},
            {value: 'forja', label: 'Forja'},
            {value: 'espectral', label: 'Espectral'},
            {value: 'carga', label: 'Carga'},
          ],
        },
        {key: 'metalness', label: 'Metalness', control: 'number', min: 0, max: 1, step: 0.02},
        {key: 'rim', label: 'Rim Light', control: 'number', min: 0, max: 1, step: 0.02},
        {key: 'glow', label: 'Glow', control: 'number', min: 0, max: 1, step: 0.02},
        {key: 'darkness', label: 'Ambient Darkness', control: 'number', min: 0, max: 1, step: 0.02},
      ];
    case 'card-parchment':
      return [
        {key: 'title', label: 'Title', control: 'text'},
        {key: 'body', label: 'Body', control: 'text'},
      ];
    case 'ornament-parchment':
      return [
        {
          key: 'style',
          label: 'Ornament',
          control: 'select',
          options: [
            {value: 'border', label: 'Border'},
            {value: 'fencing', label: 'Fencing Diagram'},
            {value: 'banner', label: 'Banner'},
            {value: 'clash', label: 'Clash Sparks'},
          ],
        },
        {key: 'label', label: 'Banner Label', control: 'text'},
      ];
    case 'overlay-fight-hud':
      return [
        {
          key: 'style',
          label: 'Style',
          control: 'select',
          options: [
            {value: 'arcade', label: 'Arcade'},
            {value: 'manuscript', label: 'Manuscript'},
          ],
        },
        {key: 'leftName', label: 'Left Name', control: 'text'},
        {key: 'rightName', label: 'Right Name', control: 'text'},
        {key: 'scoreLeft', label: 'Left Score', control: 'number', min: 0, max: 99, step: 1},
        {key: 'scoreRight', label: 'Right Score', control: 'number', min: 0, max: 99, step: 1},
        {key: 'healthLeft', label: 'Left Health', control: 'number', min: 0, max: 100, step: 1},
        {key: 'healthRight', label: 'Right Health', control: 'number', min: 0, max: 100, step: 1},
        {key: 'round', label: 'Round', control: 'number', min: 1, max: 9, step: 1},
        {key: 'safeArea', label: 'Safe 9:16 margins', control: 'boolean'},
      ];
  }
}

export function listEffectKinds(): Array<{kind: EffectKind; label: string}> {
  return EFFECT_KINDS.map((kind) => ({kind, label: EFFECT_LABELS[kind]}));
}

export function effectNeedsSource(kind: EffectKind): boolean {
  return kind === 'emblem-3d';
}

export function effectSupportsTransparency(kind: EffectKind): boolean {
  return (
    kind === 'emblem-3d' ||
    kind === 'fx-backdrop' ||
    kind === 'fx-particles' ||
    kind === 'fx-floor-shader' ||
    kind === 'title-fire-sweep' ||
    kind === 'card-parchment' ||
    kind === 'ornament-parchment' ||
    kind === 'overlay-fight-hud'
  );
}
