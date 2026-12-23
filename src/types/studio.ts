export type ThemeMode = 'dark' | 'light';

export type TrackKind = 'background' | 'character' | 'subtitle' | 'overlay' | 'audio';

export type ClipKind = 'image' | 'gif' | 'video' | 'audio' | 'subtitle' | 'html';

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
  x: number; // px offset from stage center (1920x1080 space)
  y: number;
  scale: number; // 1 = 100%
  rotation: number; // degrees
  opacity: number; // 0..1
  blur: number; // px
  brightness: number; // 1 = 100%
  contrast: number; // 1 = 100%
  saturate: number; // 1 = 100%
  volume: number; // 0..1 for audio/video
}

export interface Keyframe {
  id: string;
  timeMs: number; // relative to clip startTimeMs
  easing: EasingKind;
  values: Partial<TransformState>;
}

export interface SubtitleStyle {
  text: string;
  fontFamily: string;
  fontSize: number; // px in 1920x1080 stage coordinates
  fontWeight: number;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  backgroundColor: string; // e.g. 'transparent' or 'rgba(16, 24, 40, 0.72)'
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
  srcUrl?: string; // Bundled static asset URL or runtime object URL
  opfsPath?: string;
  waveformPeaks?: number[]; // Normalized 0..1 amplitude samples
  fontFamily?: string;
  isBuiltIn?: boolean;
  missing?: boolean;
  createdAt: number;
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
  updatedAt: number;
}

export const EMBED_ASSET_THRESHOLD_BYTES = 4 * 1024 * 1024;

export interface PortableProjectBundle {
  schemaVersion: '1.0.0' | '1.1.0';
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

export type ExportFormat = 'webm' | 'gif' | 'png-frame';

export type BundleExportMode = 'embed-inline' | 'external-refs' | 'compress-audio' | 'zip-archive';

export interface ExportOptions {
  format: ExportFormat;
  fps: number;
  width: number;
  height: number;
  videoBitrateKbps: number;
  includeAudio: boolean;
  alphaChannel: boolean;
  allowSilentFallback?: boolean;
}

export interface ExportProgress {
  status: 'idle' | 'preparing' | 'rendering' | 'muxing' | 'complete' | 'error';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  message: string;
  outputUrl?: string;
  outputFilename?: string;
  outputBytes?: number;
  elapsedMs?: number;
  usedFallback?: boolean;
  audioIncluded?: boolean;
}

export type StorageBackendKind = 'opfs-indexeddb' | 'indexeddb-only';

export interface OversizedAssetInfo {
  id: string;
  name: string;
  sizeBytes: number;
  kind: AssetKind;
}
