import {GIFEncoder, applyPalette, quantize} from 'gifenc';
import {Muxer, StreamTarget} from 'webm-muxer';
import type {
  AssetRecord,
  Clip,
  ExportOptions,
  ExportProgress,
  Project,
  Track,
} from '@core/models/studio.model';
import {mixProjectAudioOfflineDetailed} from './audio.service';
import {nameplateBox} from './framing.service';
import {interpolateClipState} from './keyframe.service';
import {collectClipAssetIds, resolveClipAssetId} from './pose.service';
import {sanitizeHtmlOverlay} from './security.service';
import {detectWebCodecsSupport} from './webcodecs.service';
import {createZipArchive} from './zip-archive.service';
import {bytesToBlobPart, copyCodecDescription, copyEncodedChunk, muxMp4File} from './mp4-muxer.service';
import {effectLocalTimeMs, renderEffect} from '../effects/effect-renderer';
import {disposeForgeRenderer} from '../effects/forge/emblem-3d';

export {detectWebCodecsSupport};

interface LoadedVisualMedia {
  kind: 'image' | 'video';
  element: HTMLImageElement | HTMLVideoElement;
  width: number;
  height: number;
}

type DrawCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let effectScratch: {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: DrawCtx;
  width: number;
  height: number;
} | null = null;

function getEffectScratch(width: number, height: number): {canvas: HTMLCanvasElement | OffscreenCanvas; ctx: DrawCtx} {
  if (effectScratch && effectScratch.width === width && effectScratch.height === height) {
    return effectScratch;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', {alpha: true});
    if (ctx) {
      effectScratch = {canvas, ctx, width, height};
      return effectScratch;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: true});
  if (!ctx) throw new Error('Effect scratch canvas unavailable.');
  effectScratch = {canvas, ctx, width, height};
  return effectScratch;
}

export function triggerBrowserDownload(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function yieldToMainThread(): Promise<void> {
  const schedulerWithYield = globalThis as typeof globalThis & {
    scheduler?: {yield?: () => Promise<void>};
  };
  if (schedulerWithYield.scheduler?.yield) {
    await schedulerWithYield.scheduler.yield();
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function loadVisualAsset(asset: AssetRecord): Promise<LoadedVisualMedia | null> {
  if (!asset.srcUrl) return null;

  if (asset.kind === 'video') {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';
    video.src = asset.srcUrl;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`Failed loading video ${asset.name}`));
    });
    return {
      kind: 'video',
      element: video,
      width: video.videoWidth || asset.width || 1920,
      height: video.videoHeight || asset.height || 1080,
    };
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = asset.srcUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Failed loading image ${asset.name}`));
  });
  return {
    kind: 'image',
    element: img,
    width: img.naturalWidth || asset.width || 500,
    height: img.naturalHeight || asset.height || 500,
  };
}

function drawRoundedRect(ctx: DrawCtx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSubtitleClip(ctx: DrawCtx, clip: Clip, stageWidth: number) {
  const sub = clip.subtitle;
  if (!sub || !sub.text.trim()) return;

  ctx.save();
  ctx.font = `${sub.fontWeight} ${sub.fontSize}px "${sub.fontFamily}", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = sub.textAlign;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const lines = sub.text.split('\n');
  const lineH = sub.fontSize * sub.lineHeight;
  const totalHeight = lines.length * lineH;

  let maxLineW = 0;
  for (const line of lines) {
    const metrics = ctx.measureText(line);
    if (metrics.width > maxLineW) maxLineW = metrics.width;
  }

  const maxW = stageWidth * 0.86;
  const boxW = Math.min(maxW, maxLineW + 48);

  if (sub.backgroundColor && sub.backgroundColor !== 'transparent') {
    ctx.fillStyle = sub.backgroundColor;
    drawRoundedRect(ctx, -boxW / 2, -totalHeight / 2 - 14, boxW, totalHeight + 28, 12);
    ctx.fill();
  }

  const startY = -totalHeight / 2 + lineH / 2;
  for (let i = 0; i < lines.length; i++) {
    const y = startY + i * lineH;
    const line = lines[i];

    if (sub.shadowBlur > 0 || sub.shadowOffsetY !== 0) {
      ctx.shadowColor = sub.shadowColor;
      ctx.shadowBlur = sub.shadowBlur;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = sub.shadowOffsetY;
    }

    if (sub.strokeWidth > 0) {
      ctx.strokeStyle = sub.strokeColor;
      ctx.lineWidth = sub.strokeWidth * 2;
      ctx.strokeText(line, 0, y, maxW);
    }

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = sub.color;
    ctx.fillText(line, 0, y, maxW);
  }

  ctx.restore();
}

function drawHtmlTextClip(ctx: DrawCtx, clip: Clip) {
  const cleanHtml = sanitizeHtmlOverlay(clip.htmlContent || '');
  const plainText = cleanHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
  if (!plainText) return;

  ctx.save();
  ctx.font = `700 44px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = plainText.split('\n');
  const lineH = 56;
  const startY = -((lines.length - 1) * lineH) / 2;
  ctx.fillStyle = '#F4F3EF';
  ctx.strokeStyle = '#141619';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  for (let i = 0; i < lines.length; i++) {
    ctx.strokeText(lines[i], 0, startY + i * lineH);
    ctx.fillText(lines[i], 0, startY + i * lineH);
  }
  ctx.restore();
}

function drawNameplate(ctx: DrawCtx, clip: Clip, project: Project) {
  const plate = clip.nameplate;
  if (!plate?.enabled || !plate.title.trim()) return;
  const box = nameplateBox(project, plate);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = 'rgba(16, 18, 22, 0.82)';
  drawRoundedRect(ctx, box.x, box.y, box.width, box.height, 10);
  ctx.fill();
  ctx.fillStyle = '#FF6B35';
  ctx.fillRect(box.x, box.y, 6, box.height);
  ctx.fillStyle = '#F4F3EF';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(plate.title, box.x + 24, box.y + 34, box.width - 40);
  ctx.fillStyle = '#C8CCD4';
  ctx.font = '500 18px "DM Sans", sans-serif';
  ctx.fillText(plate.role, box.x + 24, box.y + 64, box.width - 40);
  ctx.restore();
}

async function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  if (Math.abs(video.currentTime - timeSec) < 0.015) return;
  await new Promise<void>((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked, {once: true});
    video.currentTime = Math.max(0, Math.min(video.duration || timeSec, timeSec));
  });
}

interface FilteredSprite {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  pad: number;
}

interface RenderSession {
  trackMap: Map<string, Track>;
  filterCache: Map<string, FilteredSprite>;
}

function createRenderSession(project: Project): RenderSession {
  return {
    trackMap: new Map(project.tracks.map((track) => [track.id, track])),
    filterCache: new Map(),
  };
}

function clipFilterCss(st: {blur: number; brightness: number; contrast: number; saturate: number}): string {
  const filterParts: string[] = [];
  if (st.blur > 0.1) filterParts.push(`blur(${st.blur.toFixed(1)}px)`);
  if (Math.abs(st.brightness - 1) > 0.01) filterParts.push(`brightness(${st.brightness.toFixed(2)})`);
  if (Math.abs(st.contrast - 1) > 0.01) filterParts.push(`contrast(${st.contrast.toFixed(2)})`);
  if (Math.abs(st.saturate - 1) > 0.01) filterParts.push(`saturate(${st.saturate.toFixed(2)})`);
  return filterParts.join(' ');
}

function createSpriteCanvas(width: number, height: number): {canvas: HTMLCanvasElement | OffscreenCanvas; ctx: DrawCtx} {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', {alpha: true});
    if (ctx) return {canvas, ctx};
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: true});
  if (!ctx) throw new Error('Filtered sprite canvas unavailable.');
  return {canvas, ctx};
}

function getFilteredSprite(
  session: RenderSession,
  cacheKey: string,
  source: CanvasImageSource,
  filterCss: string,
  drawW: number,
  drawH: number,
  blur: number
): FilteredSprite {
  const cached = session.filterCache.get(cacheKey);
  if (cached) return cached;
  const pad = Math.ceil(Math.max(0, blur) * 2) + 2;
  const width = Math.max(1, Math.ceil(drawW) + pad * 2);
  const height = Math.max(1, Math.ceil(drawH) + pad * 2);
  const sprite = createSpriteCanvas(width, height);
  sprite.ctx.filter = filterCss;
  sprite.ctx.drawImage(source, pad, pad, drawW, drawH);
  const entry = {canvas: sprite.canvas, pad};
  session.filterCache.set(cacheKey, entry);
  return entry;
}

async function renderStageFrame(
  ctx: DrawCtx,
  project: Project,
  mediaCache: Map<string, LoadedVisualMedia>,
  timeMs: number,
  outW: number,
  outH: number,
  session: RenderSession
): Promise<void> {
  const scaleX = outW / project.width;
  const scaleY = outH / project.height;

  ctx.save();
  ctx.clearRect(0, 0, outW, outH);
  if (!project.transparentStage) {
    ctx.fillStyle = project.backgroundColor || '#101215';
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.scale(scaleX, scaleY);

  const {trackMap} = session;
  const activeClips = project.clips
    .filter((clip) => {
      if (clip.kind === 'audio') return false;
      const track = trackMap.get(clip.trackId);
      if (!track || !track.visible) return false;
      return timeMs >= clip.startTimeMs && timeMs < clip.startTimeMs + clip.durationMs;
    })
    .sort((a, b) => {
      const za = trackMap.get(a.trackId)?.zIndex ?? 0;
      const zb = trackMap.get(b.trackId)?.zIndex ?? 0;
      return za - zb;
    });

  for (const clip of activeClips) {
    const st = interpolateClipState(clip, timeMs);
    if (st.opacity <= 0.005) continue;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, st.opacity));
    ctx.globalCompositeOperation =
      clip.blendMode === 'normal' ? 'source-over' : (clip.blendMode as GlobalCompositeOperation);

    const filterCss = clipFilterCss(st);
    ctx.filter = filterCss || 'none';

    ctx.translate(project.width / 2 + st.x, project.height / 2 + st.y);
    if (Math.abs(st.rotation) > 0.01) {
      ctx.rotate((st.rotation * Math.PI) / 180);
    }
    ctx.scale(st.scale, st.scale);

    if (clip.kind === 'subtitle') {
      drawSubtitleClip(ctx, clip, project.width);
    } else if (clip.kind === 'html') {
      drawHtmlTextClip(ctx, clip);
    } else if (clip.kind === 'effect') {
      const sourceId = clip.effect?.sourceAssetId || clip.assetId;
      const media = sourceId ? mediaCache.get(sourceId) : undefined;
      const sourceMissing = Boolean(sourceId && !media);
      const scratch = getEffectScratch(project.width, project.height);
      await renderEffect(
        scratch.ctx,
        clip,
        effectLocalTimeMs(clip, timeMs),
        clip.durationMs,
        media?.element ?? null,
        {
          width: project.width,
          height: project.height,
          sourceMissing,
        }
      );
      ctx.drawImage(scratch.canvas, -project.width / 2, -project.height / 2, project.width, project.height);
    } else {
      const assetId = resolveClipAssetId(clip, timeMs);
      const media = assetId ? mediaCache.get(assetId) : undefined;
      if (media) {
        if (media.kind === 'video') {
          const videoEl = media.element as HTMLVideoElement;
          const localSec = (timeMs - clip.startTimeMs + clip.inPointMs) / 1000;
          await seekVideoElement(videoEl, localSec);
          const fitScale = Math.min(project.width / media.width, project.height / media.height);
          const drawW = media.width * fitScale;
          const drawH = media.height * fitScale;
          ctx.drawImage(videoEl, -drawW / 2, -drawH / 2, drawW, drawH);
        } else {
          const imgEl = media.element as HTMLImageElement;
          const track = trackMap.get(clip.trackId);
          const fitScale =
            track?.kind === 'background'
              ? Math.max(project.width / media.width, project.height / media.height)
              : Math.min((project.width * 0.85) / media.width, (project.height * 0.85) / media.height, 1.3);
          const drawW = media.width * fitScale;
          const drawH = media.height * fitScale;
          if (filterCss && assetId) {
            const sprite = getFilteredSprite(
              session,
              `${assetId}|${filterCss}|${drawW.toFixed(2)}x${drawH.toFixed(2)}|${outW}x${outH}`,
              imgEl,
              filterCss,
              drawW,
              drawH,
              st.blur
            );
            ctx.filter = 'none';
            ctx.drawImage(sprite.canvas, -drawW / 2 - sprite.pad, -drawH / 2 - sprite.pad);
          } else {
            ctx.drawImage(imgEl, -drawW / 2, -drawH / 2, drawW, drawH);
          }
        }
      }
    }

    ctx.restore();
    drawNameplate(ctx, clip, project);
  }

  ctx.restore();
}

function createExportSurface(width: number, height: number, alpha: boolean) {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', {alpha});
    if (ctx) return {canvas, ctx, offscreen: true as const};
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha});
  if (!ctx) throw new Error('2D canvas rendering context unavailable.');
  return {canvas, ctx, offscreen: false as const};
}

async function canvasToBlob(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  type: string
): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({type});
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));
  if (!blob) throw new Error('Failed to encode canvas output.');
  return blob;
}

async function readCanvasPixels(
  ctx: DrawCtx,
  width: number,
  height: number
): Promise<ImageData> {
  return ctx.getImageData(0, 0, width, height);
}

let gifWorker: Worker | null = null;
let gifWorkerJob = 0;

function getGifWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!gifWorker) {
    try {
      gifWorker = new Worker(new URL('./gif-encode.worker.ts', import.meta.url), {type: 'module'});
    } catch {
      gifWorker = null;
    }
  }
  return gifWorker;
}

async function encodeGifFrame(
  pixels: ImageData,
  format: 'rgba4444' | 'rgb565'
): Promise<{palette: number[][]; index: Uint8Array}> {
  const worker = getGifWorker();
  if (worker) {
    try {
      const id = ++gifWorkerJob;
      const result = await new Promise<{palette: number[][]; index: Uint8Array}>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error('GIF worker timed out'));
        }, 8000);
        const onMessage = (event: MessageEvent<{id: number; palette: number[][]; index: Uint8Array}>) => {
          if (event.data.id !== id) return;
          window.clearTimeout(timer);
          worker.removeEventListener('message', onMessage);
          resolve(event.data);
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener(
          'error',
          () => {
            window.clearTimeout(timer);
            reject(new Error('GIF worker failed'));
          },
          {once: true}
        );
        const copy = pixels.data.slice().buffer;
        worker.postMessage(
          {id, width: pixels.width, height: pixels.height, format, pixels: copy},
          [copy]
        );
      });
      return result;
    } catch {
      gifWorker?.terminate();
      gifWorker = null;
    }
  }
  const palette = quantize(pixels.data, 256, {format});
  const index = applyPalette(pixels.data, palette, format);
  return {palette, index};
}


const ENCODE_QUEUE_LIMIT = 6;
const ENCODE_STALL_MS = 45000;

interface ExportRange {
  startMs: number;
  endMs: number;
  totalFrames: number;
  frameDurationMs: number;
}

class PositionedByteSink {
  private size = 0;
  private writes: Array<{position: number; data: Uint8Array}> = [];

  write(data: Uint8Array, position: number): void {
    const copy = data.slice();
    this.writes.push({position, data: copy});
    this.size = Math.max(this.size, position + copy.byteLength);
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.size);
    for (const write of this.writes) out.set(write.data, write.position);
    return out;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Export cancelled.');
    error.name = 'AbortError';
    throw error;
  }
}

function detectSoftwareRasterizer(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl || !(gl instanceof WebGLRenderingContext)) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(renderer);
  } catch {
    return false;
  }
}

function projectHasClipFilters(project: Project): boolean {
  return project.clips.some((clip) => {
    const base = clip.baseTransform;
    if (base.blur > 0.1 || Math.abs(base.brightness - 1) > 0.01 || Math.abs(base.contrast - 1) > 0.01 || Math.abs(base.saturate - 1) > 0.01) {
      return true;
    }
    return clip.keyframes.some((keyframe) => {
      const values = keyframe.values;
      return (
        (values.blur ?? 0) > 0.1 ||
        (values.brightness !== undefined && Math.abs(values.brightness - 1) > 0.01) ||
        (values.contrast !== undefined && Math.abs(values.contrast - 1) > 0.01) ||
        (values.saturate !== undefined && Math.abs(values.saturate - 1) > 0.01)
      );
    });
  });
}

function resolveExportRange(project: Project, options: ExportOptions): ExportRange {
  const frameDurationMs = 1000 / options.fps;
  const startMs = Math.max(0, Math.min(project.durationMs, options.rangeStartMs ?? 0));
  const endMs = Math.max(startMs + frameDurationMs, Math.min(project.durationMs, options.rangeEndMs ?? project.durationMs));
  const totalFrames = Math.max(1, Math.round(((endMs - startMs) / 1000) * options.fps));
  return {startMs, endMs, totalFrames, frameDurationMs};
}

function sliceAudioBuffer(buffer: AudioBuffer, startMs: number, endMs: number): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const start = Math.max(0, Math.floor((startMs / 1000) * sampleRate));
  const end = Math.min(buffer.length, Math.ceil((endMs / 1000) * sampleRate));
  const length = Math.max(1, end - start);
  const sliced = new OfflineAudioContext(buffer.numberOfChannels, length, sampleRate).createBuffer(
    buffer.numberOfChannels,
    length,
    sampleRate
  );
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    sliced.copyToChannel(buffer.getChannelData(channel).subarray(start, start + length), channel);
  }
  return sliced;
}

function closeEncoder(encoder: VideoEncoder | AudioEncoder | null): void {
  if (!encoder) return;
  try {
    if (encoder.state !== 'closed') encoder.close();
  } catch {
    // Encoder may already be closed after an error.
  }
}

function createProgressGate(onProgress: (progress: ExportProgress) => void) {
  let lastEmit = 0;
  return (progress: ExportProgress, force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 120 && progress.status !== 'complete' && progress.status !== 'error' && progress.status !== 'cancelled') {
      return;
    }
    lastEmit = now;
    onProgress(progress);
  };
}

async function waitForEncodeQueue(
  encoder: VideoEncoder | AudioEncoder,
  signal: AbortSignal | undefined,
  lastOutputAt: {value: number},
  label: string
): Promise<void> {
  while (encoder.encodeQueueSize > ENCODE_QUEUE_LIMIT) {
    throwIfAborted(signal);
    if (performance.now() - lastOutputAt.value > ENCODE_STALL_MS) {
      throw new Error(`${label} stalled. Cancel and retry with VP8, a shorter range, or a PNG sequence.`);
    }
    await new Promise<void>((resolve) => {
      const finish = () => {
        encoder.removeEventListener('dequeue', finish);
        resolve();
      };
      encoder.addEventListener('dequeue', finish);
      window.setTimeout(finish, 16);
    });
  }
}

async function flushEncoder(
  encoder: VideoEncoder | AudioEncoder,
  signal: AbortSignal | undefined,
  lastOutputAt: {value: number},
  label: string
): Promise<void> {
  throwIfAborted(signal);
  const started = performance.now();
  let timer = 0;
  try {
    await Promise.race([
      encoder.flush(),
      new Promise<never>((_, reject) => {
        timer = window.setInterval(() => {
          if (signal?.aborted) {
            const error = new Error('Export cancelled.');
            error.name = 'AbortError';
            reject(error);
            return;
          }
          if (performance.now() - Math.max(lastOutputAt.value, started) > ENCODE_STALL_MS) {
            reject(new Error(`${label} did not finish. Cancel and retry with VP8, a shorter range, or a PNG sequence.`));
          }
        }, 250);
      }),
    ]);
  } finally {
    window.clearInterval(timer);
  }
}

function vp9CodecString(width: number, height: number, fps: number): string {
  const pixels = width * height;
  if (pixels > 1920 * 1080 || fps > 30) return 'vp09.00.41.08';
  if (pixels > 1280 * 720) return 'vp09.00.40.08';
  return 'vp09.00.31.08';
}

async function supportedVideoConfig(base: VideoEncoderConfig): Promise<VideoEncoderConfig | null> {
  const hardware: VideoEncoderConfig = {
    ...base,
    hardwareAcceleration: 'prefer-hardware',
    latencyMode: 'quality',
  };
  if ((await VideoEncoder.isConfigSupported(hardware)).supported) return hardware;
  const quality: VideoEncoderConfig = {...base, latencyMode: 'quality'};
  if ((await VideoEncoder.isConfigSupported(quality)).supported) return quality;
  if ((await VideoEncoder.isConfigSupported(base)).supported) return base;
  return null;
}

async function pickWebmCodec(
  options: ExportOptions
): Promise<{
  codec: 'vp09.00.10.08' | 'vp09.00.31.08' | 'vp09.00.40.08' | 'vp09.00.41.08' | 'vp8';
  config: VideoEncoderConfig;
}> {
  const alpha = options.alphaChannel ? 'keep' : 'discard';
  const preferred = options.videoCodec === 'vp8' ? 'vp8' : vp9CodecString(options.width, options.height, options.fps);
  const candidates =
    options.videoCodec === 'vp8'
      ? (['vp8'] as const)
      : ([preferred, 'vp09.00.10.08', 'vp8'] as const);

  for (const codec of candidates) {
    const config = await supportedVideoConfig({
      codec,
      width: options.width,
      height: options.height,
      bitrate: options.videoBitrateKbps * 1000,
      framerate: options.fps,
      alpha,
    });
    if (config) {
      return {codec: codec as 'vp09.00.10.08' | 'vp09.00.31.08' | 'vp09.00.40.08' | 'vp09.00.41.08' | 'vp8', config};
    }
  }
  throw new Error(
    options.alphaChannel
      ? 'This browser cannot encode WebM with alpha. Export a GIF or PNG with transparency, or turn off Preserve alpha transparency.'
      : 'This browser cannot encode WebM with the selected settings. Try VP8, GIF, or a PNG sequence.'
  );
}

async function pickAvcCodec(options: ExportOptions): Promise<{codec: string; config: VideoEncoderConfig}> {
  const candidates = ['avc1.4d0028', 'avc1.640028', 'avc1.42001f', 'avc1.42E01E'];
  for (const codec of candidates) {
    const config = await supportedVideoConfig({
      codec,
      width: options.width,
      height: options.height,
      bitrate: options.videoBitrateKbps * 1000,
      framerate: options.fps,
      avc: {format: 'avc'},
    });
    if (config) return {codec, config};
  }
  throw new Error('This browser cannot encode H.264 MP4. Export WebM, GIF, or a PNG sequence instead.');
}

async function mixFallbackAudioTrack(
  project: Project,
  assets: AssetRecord[]
): Promise<MediaStreamTrack | null> {
  const mixed = await mixProjectAudioOfflineDetailed(project, assets, 48000);
  if (!mixed.buffer) return null;
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  const ctx = new AudioCtx();
  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = mixed.buffer;
  source.connect(dest);
  source.start();
  return dest.stream.getAudioTracks()[0] ?? null;
}

function finishDownload(
  blob: Blob,
  filename: string,
  startTime: number,
  totalFrames: number,
  message: string,
  extra?: Partial<ExportProgress>
): ExportProgress {
  const url = URL.createObjectURL(blob);
  const done: ExportProgress = {
    status: 'complete',
    currentFrame: totalFrames,
    totalFrames,
    encodedFrames: totalFrames,
    percent: 100,
    message,
    outputUrl: url,
    outputFilename: filename,
    outputBytes: blob.size,
    elapsedMs: Math.round(performance.now() - startTime),
    ...extra,
  };
  triggerBrowserDownload(url, filename);
  return done;
}

export async function runStudioExport(
  project: Project,
  assets: AssetRecord[],
  options: ExportOptions,
  currentPlayheadMs: number,
  onProgress: (progress: ExportProgress) => void,
  abortSignal?: AbortSignal
): Promise<ExportProgress> {
  const startTime = performance.now();
  const emit = createProgressGate(onProgress);
  const safeBaseName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'celframe_export';

  try {
    throwIfAborted(abortSignal);
    const software = detectSoftwareRasterizer();
    const filterNote =
      software && projectHasClipFilters(project)
        ? ' Software rendering is active; static clip filters are cached to keep the export moving.'
        : '';
    emit(
      {
        status: 'preparing',
        currentFrame: 0,
        totalFrames: 1,
        percent: 4,
        message: `Loading fonts & media textures into compositor...${filterNote}`,
      },
      true
    );

    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const mediaCache = new Map<string, LoadedVisualMedia>();
    const neededAssetIds = new Set(project.clips.flatMap((clip) => collectClipAssetIds(clip)));
    for (const asset of assets) {
      throwIfAborted(abortSignal);
      if (!neededAssetIds.has(asset.id) || asset.missing) continue;
      if (asset.kind === 'image' || asset.kind === 'gif' || asset.kind === 'svg' || asset.kind === 'video') {
        const loaded = await loadVisualAsset(asset);
        if (loaded) mediaCache.set(asset.id, loaded);
      }
    }

    const session = createRenderSession(project);
    const surface = createExportSurface(options.width, options.height, options.alphaChannel);
    const {canvas, ctx} = surface;
    const range = resolveExportRange(project, options);

    if (options.format === 'png-frame') {
      await renderStageFrame(ctx, project, mediaCache, currentPlayheadMs, options.width, options.height, session);
      const blob = await canvasToBlob(canvas, 'image/png');
      const done = finishDownload(blob, `${safeBaseName}_frame.png`, startTime, 1, 'PNG frame snapshot exported.');
      emit(done, true);
      return done;
    }

    let audioWarning: string | undefined;
    let mixedAudio: AudioBuffer | null = null;
    const wantsAudio = options.includeAudio && (options.format === 'webm' || options.format === 'mp4');
    if (wantsAudio) {
      const mixed = await mixProjectAudioOfflineDetailed(project, assets, 48000);
      if (mixed.skippedClipNames.length > 0) {
        audioWarning = `Skipped unreadable audio: ${mixed.skippedClipNames.join(', ')}. Relink those files and export again if the mix is incomplete.`;
      }
      mixedAudio = mixed.buffer ? sliceAudioBuffer(mixed.buffer, range.startMs, range.endMs) : null;
    }

    if (options.format === 'png-sequence') {
      const entries: Array<{path: string; data: Uint8Array}> = [];
      for (let frame = 0; frame < range.totalFrames; frame++) {
        throwIfAborted(abortSignal);
        const tMs = range.startMs + frame * range.frameDurationMs;
        await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height, session);
        const blob = await canvasToBlob(canvas, 'image/png');
        entries.push({
          path: `frame_${String(frame + 1).padStart(5, '0')}.png`,
          data: new Uint8Array(await blob.arrayBuffer()),
        });
        emit({
          status: 'rendering',
          currentFrame: frame + 1,
          totalFrames: range.totalFrames,
          encodedFrames: frame + 1,
          percent: Math.round(((frame + 1) / range.totalFrames) * 95),
          message: `Writing PNG frame ${frame + 1} / ${range.totalFrames}`,
        });
        await yieldToMainThread();
      }
      const zip = createZipArchive(entries);
      const done = finishDownload(
        zip,
        `${safeBaseName}_frames.zip`,
        startTime,
        range.totalFrames,
        'PNG frame sequence exported as a ZIP archive.'
      );
      emit(done, true);
      return done;
    }

    if (options.format === 'gif') {
      const gif = GIFEncoder();
      const format = options.alphaChannel ? 'rgba4444' : 'rgb565';
      for (let frame = 0; frame < range.totalFrames; frame++) {
        throwIfAborted(abortSignal);
        const tMs = range.startMs + frame * range.frameDurationMs;
        await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height, session);
        const imageData = await readCanvasPixels(ctx, options.width, options.height);
        const {palette, index} = await encodeGifFrame(imageData, format);
        gif.writeFrame(index, options.width, options.height, {
          palette,
          delay: Math.round(range.frameDurationMs),
          transparent: options.alphaChannel,
        });
        emit({
          status: 'rendering',
          currentFrame: frame + 1,
          totalFrames: range.totalFrames,
          encodedFrames: frame + 1,
          percent: Math.round(((frame + 1) / range.totalFrames) * 95),
          message: `Encoding GIF frame ${frame + 1} / ${range.totalFrames}`,
        });
        await yieldToMainThread();
      }
      gif.finish();
      const blob = new Blob([new Uint8Array(gif.bytes())], {type: 'image/gif'});
      const done = finishDownload(blob, `${safeBaseName}.gif`, startTime, range.totalFrames, 'Animated GIF rendered deterministically.');
      emit(done, true);
      return done;
    }

    const codecs = detectWebCodecsSupport();
    const keyframeEvery = Math.max(1, Math.round((options.keyframeIntervalSec ?? 2) * options.fps));
    const segmentMs = options.segmentDurationMs && options.segmentDurationMs > 0 ? options.segmentDurationMs : 0;

    const exportVideoBlob = async (
      segmentStartMs: number,
      segmentEndMs: number,
      segmentIndex: number,
      segmentCount: number
    ): Promise<{blob: Blob; filename: string; codecLabel: string; audioIncluded: boolean}> => {
      const segmentRange = resolveExportRange(project, {
        ...options,
        rangeStartMs: segmentStartMs,
        rangeEndMs: segmentEndMs,
      });
      const segmentAudio = mixedAudio
        ? sliceAudioBuffer(
            mixedAudio,
            segmentStartMs - range.startMs,
            segmentEndMs - range.startMs
          )
        : null;

      if (options.format === 'mp4') {
        if (!codecs.video) throw new Error('This browser cannot encode MP4 with WebCodecs.');
        const avcPick = await pickAvcCodec(options);
        const avcCodec = avcPick.codec;
        const videoSamples: Array<{data: Uint8Array; duration: number; isSync: boolean}> = [];
        let videoDescription: Uint8Array<ArrayBuffer> = new Uint8Array();
        const encoderError = {value: null as Error | null};
        const lastOutputAt = {value: performance.now()};
        let encodedFrames = 0;
        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => {
            lastOutputAt.value = performance.now();
            encodedFrames += 1;
            if (meta?.decoderConfig?.description) {
              videoDescription = copyCodecDescription(meta.decoderConfig.description);
            }
            videoSamples.push({
              data: copyEncodedChunk(chunk),
              duration: Math.round(1_000_000 / options.fps),
              isSync: chunk.type === 'key',
            });
          },
          error: (err) => {
            encoderError.value = err instanceof Error ? err : new Error(String(err));
          },
        });
        videoEncoder.configure(avcPick.config);
        try {
          for (let frame = 0; frame < segmentRange.totalFrames; frame++) {
            throwIfAborted(abortSignal);
            if (encoderError.value) throw encoderError.value;
            await waitForEncodeQueue(videoEncoder, abortSignal, lastOutputAt, 'H.264 encoding');
            const tMs = segmentRange.startMs + frame * segmentRange.frameDurationMs;
            await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height, session);
            const vf = new VideoFrame(canvas, {
              timestamp: Math.round(frame * segmentRange.frameDurationMs * 1000),
              duration: Math.round(segmentRange.frameDurationMs * 1000),
            });
            videoEncoder.encode(vf, {keyFrame: frame % keyframeEvery === 0});
            vf.close();
            emit({
              status: 'rendering',
              currentFrame: frame + 1,
              totalFrames: segmentRange.totalFrames,
              encodedFrames,
              percent: Math.round(8 + (encodedFrames / segmentRange.totalFrames) * 78),
              message: `Segment ${segmentIndex}/${segmentCount}: submitted ${frame + 1} / ${segmentRange.totalFrames}, encoded ${encodedFrames} / ${segmentRange.totalFrames}`,
              warning: audioWarning,
            });
            await yieldToMainThread();
          }
          emit(
            {
              status: 'muxing',
              currentFrame: segmentRange.totalFrames,
              totalFrames: segmentRange.totalFrames,
              encodedFrames,
              percent: 88,
              message: `Finalizing H.264 encoding (${Math.max(0, segmentRange.totalFrames - encodedFrames)} frames pending)...`,
              warning: audioWarning,
            },
            true
          );
          await flushEncoder(videoEncoder, abortSignal, lastOutputAt, 'H.264 encoding');
        } finally {
          closeEncoder(videoEncoder);
        }

        let audioTrack: {
          sampleRate: number;
          numberOfChannels: number;
          description: Uint8Array;
          samples: Array<{data: Uint8Array; duration: number; isSync: boolean}>;
        } | null = null;
        if (segmentAudio && codecs.audio) {
          const aacOk = await AudioEncoder.isConfigSupported({
            codec: 'mp4a.40.2',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128000,
          });
          if (!aacOk.supported) {
            throw new Error('This browser cannot encode AAC audio for MP4. Turn off audio or export WebM with Opus.');
          }
          const audioSamples: Array<{data: Uint8Array; duration: number; isSync: boolean}> = [];
          let audioDescription: Uint8Array<ArrayBuffer> = new Uint8Array();
          const audioEncoder = new AudioEncoder({
            output: (chunk, meta) => {
              lastOutputAt.value = performance.now();
              if (meta?.decoderConfig?.description) {
                audioDescription = copyCodecDescription(meta.decoderConfig.description);
              }
              audioSamples.push({
                data: copyEncodedChunk(chunk),
                duration: 1024,
                isSync: true,
              });
            },
            error: (err) => {
              encoderError.value = err instanceof Error ? err : new Error(String(err));
            },
          });
          audioEncoder.configure({
            codec: 'mp4a.40.2',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128000,
          });
          try {
            const ch0 = segmentAudio.getChannelData(0);
            const ch1 = segmentAudio.numberOfChannels > 1 ? segmentAudio.getChannelData(1) : ch0;
            for (let offset = 0; offset < segmentAudio.length; offset += 1024) {
              throwIfAborted(abortSignal);
              if (encoderError.value) throw encoderError.value;
              await waitForEncodeQueue(audioEncoder, abortSignal, lastOutputAt, 'AAC encoding');
              const count = Math.min(1024, segmentAudio.length - offset);
              const planar = new Float32Array(1024 * 2);
              planar.set(ch0.subarray(offset, offset + count), 0);
              planar.set(ch1.subarray(offset, offset + count), 1024);
              const audioData = new AudioData({
                format: 'f32-planar',
                sampleRate: 48000,
                numberOfFrames: 1024,
                numberOfChannels: 2,
                timestamp: Math.round((offset / 48000) * 1_000_000),
                data: planar,
              });
              audioEncoder.encode(audioData);
              audioData.close();
            }
            emit(
              {
                status: 'muxing',
                currentFrame: segmentRange.totalFrames,
                totalFrames: segmentRange.totalFrames,
                encodedFrames: segmentRange.totalFrames,
                percent: 94,
                message: 'Encoding AAC audio and writing MP4...',
                warning: audioWarning,
              },
              true
            );
            await flushEncoder(audioEncoder, abortSignal, lastOutputAt, 'AAC encoding');
          } finally {
            closeEncoder(audioEncoder);
          }
          if (!audioDescription.byteLength) {
            audioDescription = Uint8Array.of(0x11, 0x90);
          }
          audioTrack = {
            sampleRate: 48000,
            numberOfChannels: 2,
            description: audioDescription,
            samples: audioSamples,
          };
        }

        const blob = muxMp4File(
          {
            width: options.width,
            height: options.height,
            timescale: 1_000_000,
            description: videoDescription,
            samples: videoSamples,
          },
          audioTrack
        );
        const suffix = segmentCount > 1 ? `_part${String(segmentIndex).padStart(2, '0')}` : '';
        return {
          blob,
          filename: `${safeBaseName}${suffix}.mp4`,
          codecLabel: 'H.264',
          audioIncluded: Boolean(audioTrack),
        };
      }

      if (!codecs.video) {
        throw new Error('WebCodecs is unavailable.');
      }

      const webmPick = await pickWebmCodec(options);
      const chosenCodec = webmPick.codec;
      let canEncodeOpus = false;
      if (segmentAudio && codecs.audio) {
        const opusCheck = await AudioEncoder.isConfigSupported({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 128000,
        });
        canEncodeOpus = Boolean(opusCheck.supported);
      }

      const sink = new PositionedByteSink();
      const muxer = new Muxer({
        target: new StreamTarget({
          onData: (data, position) => sink.write(data, position),
          chunked: true,
        }),
        video: {
          codec: chosenCodec === 'vp8' ? 'V_VP8' : 'V_VP9',
          width: options.width,
          height: options.height,
          frameRate: options.fps,
          alpha: options.alphaChannel,
        },
        ...(canEncodeOpus
          ? {
              audio: {
                codec: 'A_OPUS',
                sampleRate: 48000,
                numberOfChannels: 2,
              },
            }
          : {}),
      });

      const encoderError = {value: null as Error | null};
      const lastOutputAt = {value: performance.now()};
      let encodedFrames = 0;
      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          lastOutputAt.value = performance.now();
          encodedFrames += 1;
          muxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderError.value = err instanceof Error ? err : new Error(String(err));
        },
      });
      videoEncoder.configure(webmPick.config);

      try {
        let audioCursor = 0;
        const audioChunkFrames = 960 * 10;
        let audioEncoder: AudioEncoder | null = null;
        if (canEncodeOpus && segmentAudio) {
          audioEncoder = new AudioEncoder({
            output: (chunk, meta) => {
              lastOutputAt.value = performance.now();
              muxer.addAudioChunk(chunk, meta);
            },
            error: (err) => {
              encoderError.value = err instanceof Error ? err : new Error(String(err));
            },
          });
          audioEncoder.configure({
            codec: 'opus',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128000,
          });
        }

        const encodeAudioUntil = async (timestampUs: number) => {
          if (!audioEncoder || !segmentAudio) return;
          const ch0 = segmentAudio.getChannelData(0);
          const ch1 = segmentAudio.numberOfChannels > 1 ? segmentAudio.getChannelData(1) : ch0;
          while (audioCursor < segmentAudio.length && Math.round((audioCursor / 48000) * 1_000_000) <= timestampUs) {
            throwIfAborted(abortSignal);
            if (encoderError.value) throw encoderError.value;
            await waitForEncodeQueue(audioEncoder, abortSignal, lastOutputAt, 'Opus encoding');
            const count = Math.min(audioChunkFrames, segmentAudio.length - audioCursor);
            const planar = new Float32Array(count * 2);
            planar.set(ch0.subarray(audioCursor, audioCursor + count), 0);
            planar.set(ch1.subarray(audioCursor, audioCursor + count), count);
            const audioData = new AudioData({
              format: 'f32-planar',
              sampleRate: 48000,
              numberOfFrames: count,
              numberOfChannels: 2,
              timestamp: Math.round((audioCursor / 48000) * 1_000_000),
              data: planar,
            });
            audioEncoder.encode(audioData);
            audioData.close();
            audioCursor += count;
          }
        };

        for (let frame = 0; frame < segmentRange.totalFrames; frame++) {
          throwIfAborted(abortSignal);
          if (encoderError.value) throw encoderError.value;
          const timestampUs = Math.round(frame * segmentRange.frameDurationMs * 1000);
          await encodeAudioUntil(timestampUs);
          await waitForEncodeQueue(videoEncoder, abortSignal, lastOutputAt, 'Video encoding');
          const tMs = segmentRange.startMs + frame * segmentRange.frameDurationMs;
          await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height, session);
          const vf = new VideoFrame(canvas, {
            timestamp: timestampUs,
            duration: Math.round(segmentRange.frameDurationMs * 1000),
            alpha: options.alphaChannel ? 'keep' : 'discard',
          });
          videoEncoder.encode(vf, {keyFrame: frame % keyframeEvery === 0});
          vf.close();
          emit({
            status: 'rendering',
            currentFrame: frame + 1,
            totalFrames: segmentRange.totalFrames,
            encodedFrames,
            percent: Math.round(8 + (encodedFrames / segmentRange.totalFrames) * (canEncodeOpus ? 74 : 84)),
            message: `Segment ${segmentIndex}/${segmentCount}: submitted ${frame + 1} / ${segmentRange.totalFrames}, encoded ${encodedFrames} / ${segmentRange.totalFrames}`,
            warning: audioWarning,
          });
          await yieldToMainThread();
        }

        emit(
          {
            status: 'muxing',
            currentFrame: segmentRange.totalFrames,
            totalFrames: segmentRange.totalFrames,
            encodedFrames,
            percent: canEncodeOpus ? 84 : 92,
            message: `Finalizing ${chosenCodec === 'vp8' ? 'VP8' : 'VP9'} encoding (${Math.max(0, segmentRange.totalFrames - encodedFrames)} frames pending)...`,
            warning: audioWarning,
          },
          true
        );
        await flushEncoder(videoEncoder, abortSignal, lastOutputAt, 'Video encoding');

        if (audioEncoder && segmentAudio) {
          await encodeAudioUntil(Number.POSITIVE_INFINITY);
          emit(
            {
              status: 'muxing',
              currentFrame: segmentRange.totalFrames,
              totalFrames: segmentRange.totalFrames,
              encodedFrames: segmentRange.totalFrames,
              percent: 94,
              message: 'Encoding Opus audio track & muxing WebM...',
              warning: audioWarning,
            },
            true
          );
          await flushEncoder(audioEncoder, abortSignal, lastOutputAt, 'Opus encoding');
          closeEncoder(audioEncoder);
        }
      } finally {
        closeEncoder(videoEncoder);
      }

      muxer.finalize();
      const blob = new Blob([bytesToBlobPart(sink.toUint8Array())], {type: 'video/webm'});
      const suffix = segmentCount > 1 ? `_part${String(segmentIndex).padStart(2, '0')}` : '';
      return {
        blob,
        filename: `${safeBaseName}${suffix}.webm`,
        codecLabel: chosenCodec === 'vp8' ? 'VP8' : 'VP9',
        audioIncluded: canEncodeOpus,
      };
    };

    if (options.format === 'webm' || options.format === 'mp4') {
      if (!codecs.video) {
        if (options.format === 'mp4') {
          throw new Error('MP4 export needs WebCodecs H.264. Use WebM, GIF, or a PNG sequence on this browser.');
        }
        if (!options.allowSilentFallback) {
          const blocked: ExportProgress = {
            status: 'error',
            currentFrame: 0,
            totalFrames: 0,
            percent: 0,
            message:
              'WebCodecs is unavailable. Confirm the MediaRecorder fallback to continue; audio is included only when the browser can capture a mixed audio track.',
            usedFallback: true,
          };
          emit(blocked, true);
          return blocked;
        }
      } else {
        const segments: Array<{startMs: number; endMs: number}> = [];
        if (segmentMs > 0) {
          for (let start = range.startMs; start < range.endMs; start += segmentMs) {
            segments.push({startMs: start, endMs: Math.min(range.endMs, start + segmentMs)});
          }
        } else {
          segments.push({startMs: range.startMs, endMs: range.endMs});
        }

        const parts: Array<{path: string; data: Uint8Array}> = [];
        let lastResult: {blob: Blob; filename: string; codecLabel: string; audioIncluded: boolean} | null = null;
        for (let i = 0; i < segments.length; i++) {
          lastResult = await exportVideoBlob(segments[i].startMs, segments[i].endMs, i + 1, segments.length);
          if (segments.length > 1) {
            parts.push({path: lastResult.filename, data: new Uint8Array(await lastResult.blob.arrayBuffer())});
          }
        }
        if (!lastResult) throw new Error('Export produced no video.');
        const blob = segments.length > 1 ? createZipArchive(parts) : lastResult.blob;
        const filename = segments.length > 1 ? `${safeBaseName}_segments.zip` : lastResult.filename;
        const done = finishDownload(
          blob,
          filename,
          startTime,
          range.totalFrames,
          segments.length > 1
            ? `${segments.length} ${options.format.toUpperCase()} segments exported as a ZIP archive.`
            : `${options.format === 'mp4' ? 'MP4' : 'WebM'} (${lastResult.codecLabel}${lastResult.audioIncluded ? (options.format === 'mp4' ? ' + AAC' : ' + Opus') : ''}) export complete.`,
          {audioIncluded: lastResult.audioIncluded, warning: audioWarning}
        );
        emit(done, true);
        return done;
      }
    }

    const recordCanvas =
      canvas instanceof HTMLCanvasElement ? canvas : document.createElement('canvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
      recordCanvas.width = options.width;
      recordCanvas.height = options.height;
    }
    const recordCtx = recordCanvas.getContext('2d', {alpha: options.alphaChannel});
    if (!recordCtx) throw new Error('Fallback canvas context unavailable.');

    const stream = recordCanvas.captureStream(options.fps);
    let audioIncluded = false;
    if (options.includeAudio) {
      const audioTrack = await mixFallbackAudioTrack(project, assets);
      if (audioTrack) {
        stream.addTrack(audioTrack);
        audioIncluded = true;
      }
    }

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: options.videoBitrateKbps * 1000,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const stopped = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, {type: 'video/webm'}));
    });

    recorder.start();
    for (let frame = 0; frame < range.totalFrames; frame++) {
      throwIfAborted(abortSignal);
      if (canvas instanceof HTMLCanvasElement) {
        await renderStageFrame(recordCtx, project, mediaCache, range.startMs + frame * range.frameDurationMs, options.width, options.height, session);
      } else {
        await renderStageFrame(ctx, project, mediaCache, range.startMs + frame * range.frameDurationMs, options.width, options.height, session);
        recordCtx.clearRect(0, 0, options.width, options.height);
        recordCtx.drawImage(canvas, 0, 0);
      }
      emit({
        status: 'rendering',
        currentFrame: frame + 1,
        totalFrames: range.totalFrames,
        encodedFrames: frame + 1,
        percent: Math.round(((frame + 1) / range.totalFrames) * 95),
        message: `Recording frame ${frame + 1} / ${range.totalFrames}${audioIncluded ? ' with mixed audio' : ' (video only)'}`,
        warning: audioWarning,
      });
      await new Promise((r) => setTimeout(r, range.frameDurationMs));
    }
    recorder.stop();
    const blob = await stopped;
    const done = finishDownload(
      blob,
      `${safeBaseName}.webm`,
      startTime,
      range.totalFrames,
      audioIncluded
        ? 'WebM export complete (MediaRecorder fallback with mixed audio).'
        : 'WebM export complete (MediaRecorder fallback, video only).',
      {usedFallback: true, audioIncluded, warning: audioWarning}
    );
    emit(done, true);
    return done;
  } catch (err) {
    const cancelled = err instanceof Error && (err.name === 'AbortError' || err.message === 'Export cancelled.');
    const failed: ExportProgress = {
      status: cancelled ? 'cancelled' : 'error',
      currentFrame: 0,
      totalFrames: 0,
      percent: 0,
      message: cancelled
        ? 'Export cancelled. No file was written.'
        : err instanceof Error
          ? err.message
          : 'Export failed unexpectedly.',
    };
    emit(failed, true);
    return failed;
  } finally {
    disposeForgeRenderer();
  }
}
