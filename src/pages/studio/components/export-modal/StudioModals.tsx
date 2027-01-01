import React, {useEffect, useRef, useState} from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileJson,
  Play,
  RotateCcw,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import type {
  AssetRecord,
  BundleExportMode,
  ExportFormat,
  ExportOptions,
  ExportProgress,
  ExportVideoCodec,
  OversizedAssetInfo,
  Project,
  StorageBackendKind,
} from '@core/models/studio.model';
import type {ActiveModalKind} from '../top-toolbar/TopBar';
import {detectWebCodecsSupport} from '@core/services/webcodecs.service';
import {
  MCP_RESOURCES,
  SQLITE_LOCAL_SCHEMA_SQL,
  executeMcpTool,
  readMcpResource,
} from '@core/services/mcp-bridge.service';

interface StudioModalsProps {
  activeModal: ActiveModalKind;
  project: Project;
  assets: AssetRecord[];
  storageKind: StorageBackendKind;
  exportProgress: ExportProgress;
  onClose: () => void;
  onStartExport: (options: ExportOptions) => void;
  onCancelExport: () => void;
  onUpdateProject: (project: Project) => void;
  onImportBundleJson: (jsonText: string) => Promise<void>;
  onExportBundleJson: (mode: BundleExportMode) => Promise<void>;
  onExportBundleZip: () => Promise<void>;
  onImportBundleZip: (blob: Blob) => Promise<void>;
  oversizedAssets: OversizedAssetInfo[];
  onResetDemoProject: () => Promise<void>;
}

const SAMPLE_SRT = `1
00:00:00,600 --> 00:00:03,800
Did you see how bright the clouds turned
before the final bell rang?

2
00:00:04,400 --> 00:00:08,800
Let’s record one last take on the rooftop
before the station train arrives!`;

export const StudioModals: React.FC<StudioModalsProps> = ({
  activeModal,
  project,
  assets,
  storageKind,
  exportProgress,
  onClose,
  onStartExport,
  onCancelExport,
  onUpdateProject,
  onImportBundleJson,
  onExportBundleJson,
  onExportBundleZip,
  onImportBundleZip,
  oversizedAssets,
  onResetDemoProject,
}) => {
  const [format, setFormat] = useState<ExportFormat>('webm');
  const nativeResolution = `${project.width}x${project.height}`;
  const [resolution, setResolution] = useState<string>(nativeResolution);
  const [fps, setFps] = useState<number>(project.fps);
  const [bitrateKbps, setBitrateKbps] = useState<number>(4500);
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [alphaChannel, setAlphaChannel] = useState<boolean>(project.transparentStage);
  const [videoCodec, setVideoCodec] = useState<ExportVideoCodec>('auto');
  const [keyframeIntervalSec, setKeyframeIntervalSec] = useState<number>(2);
  const [rangeMode, setRangeMode] = useState<'full' | 'custom'>('full');
  const [rangeStartSec, setRangeStartSec] = useState<number>(0);
  const [rangeEndSec, setRangeEndSec] = useState<number>(project.durationMs / 1000);
  const [segmentDurationSec, setSegmentDurationSec] = useState<number>(0);

  const [srtInput, setSrtInput] = useState<string>(SAMPLE_SRT);
  const [subtitleNotice, setSubtitleNotice] = useState<string | null>(null);

  const [embedSmallAssets, setEmbedSmallAssets] = useState<boolean>(true);
  const [bundleNotice, setBundleNotice] = useState<string | null>(null);
  const [pendingBundleMode, setPendingBundleMode] = useState<BundleExportMode | null>(null);
  const [fallbackConfirm, setFallbackConfirm] = useState(false);
  const bundleFileRef = useRef<HTMLInputElement | null>(null);
  const webCodecs = detectWebCodecsSupport();

  useEffect(() => {
    setResolution(`${project.width}x${project.height}`);
    setFps(project.fps);
    setRangeEndSec(project.durationMs / 1000);
  }, [project.width, project.height, project.fps, project.durationMs]);

  const [selectedResource, setSelectedResource] = useState<string>(
    'studio://project/current'
  );
  const [mcpToolName, setMcpToolName] = useState<string>('timeline_add_layer');
  const [mcpArgsText, setMcpArgsText] = useState<string>(
    JSON.stringify({name: 'Atmospheric FX', kind: 'overlay'}, null, 2)
  );
  const [mcpOutput, setMcpOutput] = useState<string>('');
  const [copiedSql, setCopiedSql] = useState<boolean>(false);

  if (activeModal === 'none') return null;

  const [outW, outH] = resolution.split('x').map(Number);
  const isDraft720 = outW === 1280 && outH === 720 && (project.width !== 1280 || project.height !== 720);
  const isFullNative = outW === project.width && outH === project.height;
  const videoFormat = format === 'webm' || format === 'mp4';
  const exporting =
    exportProgress.status === 'preparing' ||
    exportProgress.status === 'rendering' ||
    exportProgress.status === 'muxing';

  const buildExportOptions = (allowSilentFallback = false): ExportOptions => ({
    format,
    fps,
    width: outW,
    height: outH,
    videoBitrateKbps: bitrateKbps,
    includeAudio: videoFormat ? includeAudio : false,
    alphaChannel,
    allowSilentFallback,
    videoCodec: format === 'mp4' ? 'avc' : videoCodec,
    keyframeIntervalSec,
    rangeStartMs: rangeMode === 'custom' ? Math.max(0, Math.round(rangeStartSec * 1000)) : 0,
    rangeEndMs:
      rangeMode === 'custom'
        ? Math.min(project.durationMs, Math.round(rangeEndSec * 1000))
        : project.durationMs,
    segmentDurationMs: segmentDurationSec > 0 ? Math.round(segmentDurationSec * 1000) : undefined,
  });

  const handleBatchImportSubtitles = () => {
    const res = executeMcpTool(
      'subtitle_batch_import',
      {srtText: srtInput, fontFamily: 'Plus Jakarta Sans'},
      project
    );
    if (res.ok && res.updatedProject) {
      onUpdateProject(res.updatedProject);
      setSubtitleNotice(res.message);
    } else {
      setSubtitleNotice(res.message);
    }
  };

  const handleRunMcpTool = () => {
    try {
      const parsedArgs = JSON.parse(mcpArgsText);
      const res = executeMcpTool(mcpToolName, parsedArgs, project);
      if (res.ok && res.updatedProject) {
        onUpdateProject(res.updatedProject);
      }
      setMcpOutput(JSON.stringify({ok: res.ok, message: res.message, payload: res.payload}, null, 2));
    } catch (err) {
      setMcpOutput(
        JSON.stringify(
          {ok: false, message: err instanceof Error ? err.message : 'Invalid JSON arguments'},
          null,
          2
        )
      );
    }
  };

  const resourcePreview = JSON.stringify(
    readMcpResource(selectedResource, project, assets),
    null,
    2
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-lg border shadow-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between gap-4 px-5 py-3.5 border-b shrink-0"
          style={{borderColor: 'var(--border-hairline)'}}
        >
          <h2 className="font-display text-sm font-semibold">
            {activeModal === 'export' && 'Export Video & Animation'}
            {activeModal === 'subtitles' && 'Batch Import Anime Subtitles (.SRT / .VTT)'}
            {activeModal === 'bundle' && 'Local Storage & Portable Project JSON'}
            {activeModal === 'mcp' && 'MCP Server & Local SQLite Specification'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          {activeModal === 'export' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-xs">
                  <span style={{color: 'var(--text-secondary)'}}>Container Format</span>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ExportFormat)}
                    className="px-3 py-2 rounded border text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="webm">WebM (WebCodecs VP9/VP8 + Opus)</option>
                    <option value="mp4">MP4 (WebCodecs H.264 + AAC)</option>
                    <option value="gif">Animated GIF (Palette Quantized)</option>
                    <option value="png-frame">PNG Current Frame Snapshot</option>
                    <option value="png-sequence">PNG Frame Sequence (ZIP)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs">
                  <span style={{color: 'var(--text-secondary)'}}>Output Resolution</span>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={nativeResolution}>
                      {project.width}×{project.height} (Project Canvas)
                    </option>
                    {nativeResolution !== '1920x1080' && (
                      <option value="1920x1080">1920×1080 (Full HD)</option>
                    )}
                    {nativeResolution !== '1280x720' && (
                      <option value="1280x720">1280×720 (Draft 720p)</option>
                    )}
                    <option value="854x480">854×480 (GIF / Preview)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs">
                  <span style={{color: 'var(--text-secondary)'}}>Frame Rate (FPS)</span>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs">
                  <span style={{color: 'var(--text-secondary)'}}>Bitrate (kbps)</span>
                  <input
                    type="number"
                    min={800}
                    max={25000}
                    step={500}
                    value={bitrateKbps}
                    onChange={(e) => setBitrateKbps(Number(e.target.value))}
                    className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                {format === 'webm' && (
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Video Codec</span>
                    <select
                      value={videoCodec}
                      onChange={(e) => setVideoCodec(e.target.value as ExportVideoCodec)}
                      className="px-3 py-2 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="auto">Auto (prefer VP9, fall back to VP8)</option>
                      <option value="vp9">VP9</option>
                      <option value="vp8">VP8</option>
                    </select>
                  </label>
                )}

                {videoFormat && (
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Keyframe Interval</span>
                    <select
                      value={keyframeIntervalSec}
                      onChange={(e) => setKeyframeIntervalSec(Number(e.target.value))}
                      className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value={1}>Every 1 second</option>
                      <option value={2}>Every 2 seconds</option>
                      <option value={5}>Every 5 seconds</option>
                    </select>
                  </label>
                )}

                {format !== 'png-frame' && (
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Export Range</span>
                    <select
                      value={rangeMode}
                      onChange={(e) => setRangeMode(e.target.value as 'full' | 'custom')}
                      className="px-3 py-2 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="full">Full sequence</option>
                      <option value="custom">Custom range</option>
                    </select>
                  </label>
                )}

                {videoFormat && (
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Segment Length</span>
                    <select
                      value={segmentDurationSec}
                      onChange={(e) => setSegmentDurationSec(Number(e.target.value))}
                      className="px-3 py-2 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value={0}>Single file</option>
                      <option value={15}>15 second parts (ZIP)</option>
                      <option value={30}>30 second parts (ZIP)</option>
                    </select>
                  </label>
                )}
              </div>

              {rangeMode === 'custom' && format !== 'png-frame' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Range start (seconds)</span>
                    <input
                      type="number"
                      min={0}
                      max={project.durationMs / 1000}
                      step={0.1}
                      value={rangeStartSec}
                      onChange={(e) => setRangeStartSec(Number(e.target.value))}
                      className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span style={{color: 'var(--text-secondary)'}}>Range end (seconds)</span>
                    <input
                      type="number"
                      min={0}
                      max={project.durationMs / 1000}
                      step={0.1}
                      value={rangeEndSec}
                      onChange={(e) => setRangeEndSec(Number(e.target.value))}
                      className="px-3 py-2 rounded border text-xs font-mono-tabular outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                </div>
              )}

              <div
                className="flex flex-col gap-2.5 p-3.5 rounded border"
                style={{
                  backgroundColor: 'var(--bg-well)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Include mixed audio tracks</span>
                  <input
                    type="checkbox"
                    checked={includeAudio}
                    disabled={!videoFormat}
                    onChange={(e) => setIncludeAudio(e.target.checked)}
                    className="accent-[#FF6B35] w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Preserve alpha transparency (VP9 / GIF / PNG)</span>
                  <input
                    type="checkbox"
                    checked={alphaChannel}
                    onChange={(e) => setAlphaChannel(e.target.checked)}
                    className="accent-[#FF6B35] w-4 h-4"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className="px-2 py-1 rounded border font-mono-tabular"
                  style={{
                    borderColor: 'var(--border-hairline)',
                    color: isDraft720 ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {isDraft720 ? 'Draft 720p' : isFullNative ? `Full ${project.height}p` : `${outW}×${outH}`}
                </span>
                {!webCodecs.video && (
                  <span style={{color: 'var(--accent-primary)'}}>
                    WebCodecs unavailable — MediaRecorder fallback requires confirmation.
                  </span>
                )}
              </div>

              {fallbackConfirm && (
                <div
                  className="flex flex-col gap-2 p-3.5 rounded border"
                  style={{
                    backgroundColor: 'var(--bg-well)',
                    borderColor: 'var(--accent-primary)',
                  }}
                >
                  <p className="text-xs">
                    This browser cannot use WebCodecs. The MediaRecorder fallback may omit audio
                    unless a mixed audio track can be captured. Continue only if you accept that risk.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setFallbackConfirm(false)}
                      className="px-3 py-1.5 rounded border text-xs cursor-pointer"
                      style={{borderColor: 'var(--border-hairline)'}}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFallbackConfirm(false);
                        onStartExport(buildExportOptions(true));
                      }}
                      className="px-3 py-1.5 rounded text-xs font-semibold text-white cursor-pointer"
                      style={{backgroundColor: 'var(--accent-primary)'}}
                    >
                      Continue with fallback
                    </button>
                  </div>
                </div>
              )}

              {/* Render Progress */}
              {exportProgress.status !== 'idle' && (
                <div
                  className="flex flex-col gap-2 p-3.5 rounded border"
                  role="status"
                  aria-live="polite"
                  data-export-status={exportProgress.status}
                  data-export-percent={exportProgress.percent}
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor:
                      exportProgress.status === 'error' || exportProgress.status === 'cancelled'
                        ? '#DC2626'
                        : 'var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{exportProgress.message}</span>
                    <span className="font-mono-tabular">
                      {exportProgress.percent}%
                    </span>
                  </div>
                  <div
                    className="w-full h-2 rounded overflow-hidden"
                    style={{backgroundColor: 'var(--bg-well)'}}
                  >
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${exportProgress.percent}%`,
                        backgroundColor:
                          exportProgress.status === 'complete'
                            ? '#16A34A'
                            : 'var(--accent-primary)',
                      }}
                    />
                  </div>
                  {exportProgress.warning && (
                    <p className="text-xs" style={{color: 'var(--accent-primary)'}}>
                      {exportProgress.warning}
                    </p>
                  )}
                  {exportProgress.status === 'complete' && exportProgress.outputUrl && (
                    <div className="flex items-center justify-between gap-3 pt-2">
                      <span
                        className="text-xs font-mono-tabular"
                        style={{color: 'var(--text-muted)'}}
                      >
                        {exportProgress.outputFilename} ·{' '}
                        {Math.max(
                          1,
                          Math.round((exportProgress.outputBytes || 0) / 1024)
                        )}{' '}
                        KB · {exportProgress.elapsedMs}ms
                      </span>
                      <a
                        href={exportProgress.outputUrl}
                        download={exportProgress.outputFilename}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold text-white whitespace-nowrap"
                        style={{backgroundColor: 'var(--accent-primary)'}}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Again</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                {exporting && (
                  <button
                    type="button"
                    onClick={onCancelExport}
                    className="px-4 py-2 rounded border text-xs font-semibold cursor-pointer"
                    style={{
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Cancel Export
                  </button>
                )}
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => {
                    if (format === 'webm' && !webCodecs.video) {
                      setFallbackConfirm(true);
                      return;
                    }
                    onStartExport(buildExportOptions());
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{backgroundColor: 'var(--accent-primary)'}}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Start Deterministic Render</span>
                </button>
              </div>
            </>
          )}

          {activeModal === 'subtitles' && (
            <>
              <p className="text-xs" style={{color: 'var(--text-secondary)'}}>
                Paste `.srt` or `.vtt` timecoded cues below to generate styled anime subtitle clips with `140ms` pop-in motion on the Subtitle track.
              </p>
              <textarea
                rows={9}
                value={srtInput}
                onChange={(e) => setSrtInput(e.target.value)}
                aria-label="SRT or VTT subtitle cues"
                className="p-3 rounded border text-xs font-mono-tabular outline-none resize-y"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              {subtitleNotice && (
                <p className="text-xs font-medium" style={{color: 'var(--accent-secondary)'}}>
                  {subtitleNotice}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleBatchImportSubtitles}
                  className="px-4 py-2 rounded text-xs font-semibold text-white cursor-pointer"
                  style={{backgroundColor: 'var(--accent-primary)'}}
                >
                  Append Subtitle Cues to Timeline
                </button>
              </div>
            </>
          )}

          {activeModal === 'bundle' && (
            <>
              <div
                className="flex items-center justify-between gap-3 p-3.5 rounded border"
                style={{
                  backgroundColor: 'var(--bg-well)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex items-center gap-2.5">
                  <Database className="w-4 h-4" style={{color: 'var(--accent-secondary)'}} />
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold">
                      Browser Persistence Active
                    </span>
                    <span className="text-[11px] font-mono-tabular" style={{color: 'var(--text-muted)'}}>
                      Engine: {storageKind === 'opfs-indexeddb' ? 'Origin Private File System (OPFS) + IndexedDB' : 'IndexedDB Metadata + Blob Store'}
                    </span>
                  </div>
                </div>
                <span className="text-xs font-mono-tabular" style={{color: '#16A34A'}}>
                  Synced
                </span>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded border text-xs cursor-pointer" style={{borderColor: 'var(--border-hairline)'}}>
                <span>Embed imported sprites, fonts &amp; audio up to 4 MB inside the `.json` bundle</span>
                <input
                  type="checkbox"
                  checked={embedSmallAssets}
                  onChange={(e) => setEmbedSmallAssets(e.target.checked)}
                  className="accent-[#FF6B35] w-4 h-4"
                />
              </label>

              {pendingBundleMode && oversizedAssets.length > 0 && (
                <div
                  className="flex flex-col gap-2 p-3.5 rounded border"
                  style={{backgroundColor: 'var(--bg-well)', borderColor: 'var(--accent-primary)'}}
                >
                  <p className="text-xs font-semibold">Large assets exceed the 4 MB inline embed limit</p>
                  <ul className="text-xs flex flex-col gap-1" style={{color: 'var(--text-secondary)'}}>
                    {oversizedAssets.map((asset) => (
                      <li key={asset.id}>
                        {asset.name} · {(asset.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await onExportBundleJson('external-refs');
                        setPendingBundleMode(null);
                        setBundleNotice('Exported JSON with external references for large assets. Relink them after import.');
                      }}
                      className="px-3 py-2 rounded border text-xs cursor-pointer"
                      style={{borderColor: 'var(--border-hairline)'}}
                    >
                      Proceed with external references
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onExportBundleJson('compress-audio');
                        setPendingBundleMode(null);
                        setBundleNotice('Compressed audio where supported, then exported the JSON bundle.');
                      }}
                      className="px-3 py-2 rounded border text-xs cursor-pointer"
                      style={{borderColor: 'var(--border-hairline)'}}
                    >
                      Convert / compress audio
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onExportBundleZip();
                        setPendingBundleMode(null);
                        setBundleNotice('Exported a self-contained .zip workspace bundle.');
                      }}
                      className="px-3 py-2 rounded text-xs font-semibold text-white cursor-pointer"
                      style={{backgroundColor: 'var(--accent-primary)'}}
                    >
                      Export .ZIP archive
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    if (embedSmallAssets && oversizedAssets.length > 0) {
                      setPendingBundleMode('embed-inline');
                      return;
                    }
                    await onExportBundleJson(embedSmallAssets ? 'embed-inline' : 'external-refs');
                    setBundleNotice('Exported portable .celframe.json project bundle.');
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <FileJson className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
                  <span>Export .JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => bundleFileRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <Upload className="w-4 h-4" style={{color: 'var(--accent-secondary)'}} />
                  <span>Import .JSON</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onResetDemoProject();
                    setBundleNotice('Restored reference Anime Scene composition.');
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset Anime Scene</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onExportBundleZip();
                    setBundleNotice('Exported self-contained .zip workspace bundle.');
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <Download className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
                  <span>Export .ZIP</span>
                </button>
              </div>

              <input
                ref={bundleFileRef}
                type="file"
                accept=".json,.celframe.json,application/json,.zip,application/zip"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    if (file.name.toLowerCase().endsWith('.zip')) {
                      await onImportBundleZip(file);
                    } else {
                      const text = await file.text();
                      await onImportBundleJson(text);
                    }
                    setBundleNotice(`Imported "${file.name}" successfully.`);
                  } catch (err) {
                    setBundleNotice(
                      err instanceof Error ? err.message : 'Invalid project JSON bundle.'
                    );
                  }
                  e.target.value = '';
                }}
              />

              {bundleNotice && (
                <p className="text-xs font-medium" style={{color: 'var(--accent-secondary)'}}>
                  {bundleNotice}
                </p>
              )}
            </>
          )}

          {activeModal === 'mcp' && (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
                    Live MCP Resource Inspector
                  </span>
                  <select
                    aria-label="Select MCP Resource"
                    value={selectedResource}
                    onChange={(e) => setSelectedResource(e.target.value)}
                    className="px-2 py-1 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {MCP_RESOURCES.map((res) => (
                      <option key={res.uri} value={res.uri}>
                        {res.uri}
                      </option>
                    ))}
                  </select>
                </div>
                <pre
                  className="p-3 rounded border text-[11px] font-mono-tabular max-h-40 overflow-auto"
                  style={{
                    backgroundColor: 'var(--bg-well)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {resourcePreview}
                </pre>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t" style={{borderColor: 'var(--border-hairline)'}}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Execute Zod-Validated MCP Tool</span>
                  <select
                    aria-label="Select MCP Tool"
                    value={mcpToolName}
                    onChange={(e) => {
                      const next = e.target.value;
                      setMcpToolName(next);
                      if (next === 'timeline_add_layer') {
                        setMcpArgsText(
                          JSON.stringify({name: 'Sakura Foreground', kind: 'overlay'}, null, 2)
                        );
                      } else if (next === 'timeline_set_keyframes') {
                        const firstClipId = project.clips[0]?.id || 'clip_bg_classroom';
                        setMcpArgsText(
                          JSON.stringify(
                            {
                              clipId: firstClipId,
                              timeMs: 2500,
                              easing: 'easeInOut',
                              scale: 1.08,
                            },
                            null,
                            2
                          )
                        );
                      } else {
                        setMcpArgsText(
                          JSON.stringify({srtText: SAMPLE_SRT, fontFamily: 'Plus Jakarta Sans'}, null, 2)
                        );
                      }
                    }}
                    className="px-2 py-1 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="timeline_add_layer">timeline_add_layer</option>
                    <option value="timeline_set_keyframes">timeline_set_keyframes</option>
                    <option value="subtitle_batch_import">subtitle_batch_import</option>
                  </select>
                </div>

                <textarea
                  rows={4}
                  value={mcpArgsText}
                  onChange={(e) => setMcpArgsText(e.target.value)}
                  className="p-2.5 rounded border text-[11px] font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px]" style={{color: 'var(--text-muted)'}}>
                    Executes directly against live project state with Zod schema checks.
                  </span>
                  <button
                    type="button"
                    onClick={handleRunMcpTool}
                    className="px-3 py-1.5 rounded text-xs font-semibold text-white cursor-pointer"
                    style={{backgroundColor: 'var(--accent-primary)'}}
                  >
                    Run MCP Tool
                  </button>
                </div>

                {mcpOutput && (
                  <pre
                    className="p-2.5 rounded border text-[11px] font-mono-tabular max-h-28 overflow-auto"
                    style={{
                      backgroundColor: 'var(--bg-well)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    {mcpOutput}
                  </pre>
                )}
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t" style={{borderColor: 'var(--border-hairline)'}}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Local SQLite WAL Schema (Desktop Mode)</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(SQLITE_LOCAL_SCHEMA_SQL);
                      setCopiedSql(true);
                      setTimeout(() => setCopiedSql(false), 1800);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    {copiedSql ? (
                      <CheckCircle2 className="w-3 h-3" style={{color: '#16A34A'}} />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                  </button>
                </div>
                <pre
                  className="p-2.5 rounded border text-[10px] font-mono-tabular max-h-32 overflow-auto"
                  style={{
                    backgroundColor: 'var(--bg-well)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {SQLITE_LOCAL_SCHEMA_SQL}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default StudioModals;
