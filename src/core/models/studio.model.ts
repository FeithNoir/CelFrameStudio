import type {AssetGroup} from './asset-bin.model';
import type {EffectSpec} from './effect.model';
import type {
  BundleExportMode,
  ExportFormat,
  ExportOptions,
  ExportProgress,
  ExportVideoCodec,
  OversizedAssetInfo,
  StorageBackendKind,
} from './export.model';

export type {
  AssetGroup,
  BundleExportMode,
  EffectSpec,
  ExportFormat,
  ExportOptions,
  ExportProgress,
  ExportVideoCodec,
  OversizedAssetInfo,
  StorageBackendKind,
};

export type ThemeMode = 'dark' | 'light';

export type TrackKind = 'background' | 'character' | 'subtitle' | 'overlay' | 'audio';

export type ClipKind = 'image' | 'gif' | 'video' | 'audio' | 'subtitle' | 'html' | 'effect';

export type EasingKind = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'step';

export type CssAnimationPreset =
  | 'none'
  | 'anime-subtitle-pop'
  | 'character-entrance'
  | 'character-bounce'
  | 'slow-zoom'
  | 'parallax-drift'
  | 'cinematic-fade'
  | 'shake-impact';

export type BlendModeKind = 'normal' | 'multiply' | 'screen' | 'overlay';

export type FramingPreset =
  | 'full-body-center'
  | 'half-body-left'
  | 'half-body-center'
  | 'half-body-right'
  | 'bust-bottom';

export interface TransformState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  blur: number;
  brightness: number;
  contrast: number;
  saturate: number;
  volume: number;
}

export interface Keyframe {
  id: string;
  timeMs: number;
  easing: EasingKind;
  values: Partial<TransformState>;
}

export interface SubtitleStyle {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  backgroundColor: string;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
}

export interface NameplateOverlay {
  enabled: boolean;
  title: string;
  role: string;
  side: 'left' | 'right';
}

export interface PoseKey {
  timeMs: number;
  assetId: string;
}

export interface Clip {
  id: string;
  trackId: string;
  name: string;
  kind: ClipKind;
  assetId?: string;
  startTimeMs: number;
  durationMs: number;
  inPointMs: number;
  outPointMs: number;
  baseTransform: TransformState;
  keyframes: Keyframe[];
  cssPreset: CssAnimationPreset;
  cssPresetDurationMs: number;
  blendMode: BlendModeKind;
  subtitle?: SubtitleStyle;
  htmlContent?: string;
  cssFilterCustom?: string;
  loopToSequenceEnd?: boolean;
  loopCount?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  loopCrossfadeMs?: number;
  framingPreset?: FramingPreset;
  nameplate?: NameplateOverlay;
  effect?: EffectSpec;
  poseKeys?: PoseKey[];
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  zIndex: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  visible: boolean;
}

export type AssetKind = 'image' | 'gif' | 'video' | 'audio' | 'font' | 'svg';

export interface AssetRecord {
  id: string;
  name: string;
  kind: AssetKind;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  srcUrl?: string;
  opfsPath?: string;
  waveformPeaks?: number[];
  fontFamily?: string;
  isBuiltIn?: boolean;
  missing?: boolean;
  createdAt: number;
  groupId?: string;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  backgroundColor: string;
  transparentStage: boolean;
  tracks: Track[];
  clips: Clip[];
  groups: AssetGroup[];
  updatedAt: number;
}

export const EMBED_ASSET_THRESHOLD_BYTES = 4 * 1024 * 1024;

export const SCHEMA_VERSION = '1.2.0' as const;

export type SchemaVersion = '1.0.0' | '1.1.0' | '1.2.0';

export interface PortableProjectBundle {
  schemaVersion: SchemaVersion;
  exportedAt: string;
  project: Project;
  assets: Array<
    Omit<AssetRecord, 'srcUrl'> & {
      embeddedDataUrl?: string;
      srcUrl?: string;
      archivePath?: string;
    }
  >;
  largeAssetManifest?: Array<{
    id: string;
    name: string;
    sizeBytes: number;
    reason: 'exceeds-inline-threshold' | 'external-reference';
  }>;
}
