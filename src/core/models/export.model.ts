export type ExportFormat = 'webm' | 'mp4' | 'gif' | 'png-frame' | 'png-sequence';

export type ExportVideoCodec = 'auto' | 'vp9' | 'vp8' | 'avc';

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
  videoCodec?: ExportVideoCodec;
  keyframeIntervalSec?: number;
  rangeStartMs?: number;
  rangeEndMs?: number;
  segmentDurationMs?: number;
}

export interface ExportProgress {
  status: 'idle' | 'preparing' | 'rendering' | 'muxing' | 'complete' | 'error' | 'cancelled';
  currentFrame: number;
  totalFrames: number;
  encodedFrames?: number;
  percent: number;
  message: string;
  outputUrl?: string;
  outputFilename?: string;
  outputBytes?: number;
  elapsedMs?: number;
  usedFallback?: boolean;
  audioIncluded?: boolean;
  warning?: string;
}

export type StorageBackendKind = 'opfs-indexeddb' | 'indexeddb-only';

export interface OversizedAssetInfo {
  id: string;
  name: string;
  sizeBytes: number;
  kind: 'image' | 'gif' | 'video' | 'audio' | 'font' | 'svg';
}
