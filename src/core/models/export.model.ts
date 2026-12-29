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
  kind: 'image' | 'gif' | 'video' | 'audio' | 'font' | 'svg';
}
