import {GIFEncoder, applyPalette, quantize} from 'gifenc';
import {ArrayBufferTarget, Muxer} from 'webm-muxer';
import type {
  AssetRecord,
  Clip,
  ExportOptions,
  ExportProgress,
  Project,
} from '@core/models/studio.model';
import {mixProjectAudioOffline} from './audio.service';
import {nameplateBox} from './framing.service';
import {interpolateClipState} from './keyframe.service';
import {sanitizeHtmlOverlay} from './security.service';
import {detectWebCodecsSupport} from './webcodecs.service';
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

async function renderStageFrame(
  ctx: DrawCtx,
  project: Project,
  mediaCache: Map<string, LoadedVisualMedia>,
  timeMs: number,
  outW: number,
  outH: number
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

  const trackMap = new Map(project.tracks.map((t) => [t.id, t]));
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

    const filterParts: string[] = [];
    if (st.blur > 0.1) filterParts.push(`blur(${st.blur.toFixed(1)}px)`);
    if (Math.abs(st.brightness - 1) > 0.01) filterParts.push(`brightness(${st.brightness.toFixed(2)})`);
    if (Math.abs(st.contrast - 1) > 0.01) filterParts.push(`contrast(${st.contrast.toFixed(2)})`);
    if (Math.abs(st.saturate - 1) > 0.01) filterParts.push(`saturate(${st.saturate.toFixed(2)})`);
    ctx.filter = filterParts.length > 0 ? filterParts.join(' ') : 'none';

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
    } else if (clip.assetId) {
      const media = mediaCache.get(clip.assetId);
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
          ctx.drawImage(imgEl, -drawW / 2, -drawH / 2, drawW, drawH);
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

async function mixFallbackAudioTrack(
  project: Project,
  assets: AssetRecord[]
): Promise<MediaStreamTrack | null> {
  const mixed = await mixProjectAudioOffline(project, assets, 48000);
  if (!mixed) return null;
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  const ctx = new AudioCtx();
  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = mixed;
  source.connect(dest);
  source.start();
  return dest.stream.getAudioTracks()[0] ?? null;
}

export async function runStudioExport(
  project: Project,
  assets: AssetRecord[],
  options: ExportOptions,
  currentPlayheadMs: number,
  onProgress: (progress: ExportProgress) => void
): Promise<ExportProgress> {
  const startTime = performance.now();
  const safeBaseName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'celframe_export';

  try {
    onProgress({
      status: 'preparing',
      currentFrame: 0,
      totalFrames: 1,
      percent: 4,
      message: 'Loading fonts & media textures into compositor...',
    });

    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const mediaCache = new Map<string, LoadedVisualMedia>();
    const neededAssetIds = new Set(
      project.clips
        .flatMap((c) => [c.assetId, c.effect?.sourceAssetId])
        .filter((id): id is string => Boolean(id))
    );
    for (const asset of assets) {
      if (!neededAssetIds.has(asset.id) || asset.missing) continue;
      if (asset.kind === 'image' || asset.kind === 'gif' || asset.kind === 'svg' || asset.kind === 'video') {
        const loaded = await loadVisualAsset(asset);
        if (loaded) mediaCache.set(asset.id, loaded);
      }
    }

    const surface = createExportSurface(options.width, options.height, options.alphaChannel);
    const {canvas, ctx} = surface;

    if (options.format === 'png-frame') {
      await renderStageFrame(ctx, project, mediaCache, currentPlayheadMs, options.width, options.height);
      const blob = await canvasToBlob(canvas, 'image/png');
      const url = URL.createObjectURL(blob);
      const done: ExportProgress = {
        status: 'complete',
        currentFrame: 1,
        totalFrames: 1,
        percent: 100,
        message: 'PNG frame snapshot exported.',
        outputUrl: url,
        outputFilename: `${safeBaseName}_frame.png`,
        outputBytes: blob.size,
        elapsedMs: Math.round(performance.now() - startTime),
      };
      triggerBrowserDownload(url, done.outputFilename!);
      onProgress(done);
      return done;
    }

    const totalFrames = Math.max(1, Math.round((project.durationMs / 1000) * options.fps));
    const frameDurationMs = 1000 / options.fps;

    if (options.format === 'gif') {
      const gif = GIFEncoder();
      const format = options.alphaChannel ? 'rgba4444' : 'rgb565';
      for (let frame = 0; frame < totalFrames; frame++) {
        const tMs = frame * frameDurationMs;
        await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height);
        const imageData = await readCanvasPixels(ctx, options.width, options.height);
        const {palette, index} = await encodeGifFrame(imageData, format);
        gif.writeFrame(index, options.width, options.height, {
          palette,
          delay: Math.round(frameDurationMs),
          transparent: options.alphaChannel,
        });

        onProgress({
          status: 'rendering',
          currentFrame: frame + 1,
          totalFrames,
          percent: Math.round(((frame + 1) / totalFrames) * 95),
          message: `Encoding GIF frame ${frame + 1} / ${totalFrames}`,
        });
        await yieldToMainThread();
      }

      gif.finish();
      const bytes = gif.bytes();
      const blob = new Blob([new Uint8Array(bytes)], {type: 'image/gif'});
      const url = URL.createObjectURL(blob);
      const done: ExportProgress = {
        status: 'complete',
        currentFrame: totalFrames,
        totalFrames,
        percent: 100,
        message: 'Animated GIF rendered deterministically.',
        outputUrl: url,
        outputFilename: `${safeBaseName}.gif`,
        outputBytes: blob.size,
        elapsedMs: Math.round(performance.now() - startTime),
      };
      triggerBrowserDownload(url, done.outputFilename!);
      onProgress(done);
      return done;
    }

    const codecs = detectWebCodecsSupport();

    if (codecs.video) {
      let chosenCodec: 'vp09.00.10.08' | 'vp8' = 'vp09.00.10.08';
      const alphaMode = options.alphaChannel ? 'keep' : 'discard';
      const vp9Check = await VideoEncoder.isConfigSupported({
        codec: 'vp09.00.10.08',
        width: options.width,
        height: options.height,
        bitrate: options.videoBitrateKbps * 1000,
        framerate: options.fps,
        alpha: alphaMode,
      });
      if (!vp9Check.supported) {
        chosenCodec = 'vp8';
        const vp8Check = await VideoEncoder.isConfigSupported({
          codec: 'vp8',
          width: options.width,
          height: options.height,
          bitrate: options.videoBitrateKbps * 1000,
          framerate: options.fps,
          alpha: alphaMode,
        });
        if (!vp8Check.supported) {
          throw new Error(
            options.alphaChannel
              ? 'This browser cannot encode WebM with alpha. Export a GIF or PNG with transparency, or turn off Preserve alpha transparency.'
              : 'This browser cannot encode WebM with the selected settings.'
          );
        }
      }

      let audioBuffer: AudioBuffer | null = null;
      let canEncodeOpus = false;
      if (options.includeAudio && codecs.audio) {
        audioBuffer = await mixProjectAudioOffline(project, assets, 48000);
        if (audioBuffer) {
          const opusCheck = await AudioEncoder.isConfigSupported({
            codec: 'opus',
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128000,
          });
          canEncodeOpus = Boolean(opusCheck.supported);
        }
      }

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: chosenCodec === 'vp09.00.10.08' ? 'V_VP9' : 'V_VP8',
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

      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => {
          throw err;
        },
      });

      videoEncoder.configure({
        codec: chosenCodec,
        width: options.width,
        height: options.height,
        bitrate: options.videoBitrateKbps * 1000,
        framerate: options.fps,
        alpha: options.alphaChannel ? 'keep' : 'discard',
      });

      for (let frame = 0; frame < totalFrames; frame++) {
        const tMs = frame * frameDurationMs;
        await renderStageFrame(ctx, project, mediaCache, tMs, options.width, options.height);
        const timestampUs = Math.round(tMs * 1000);
        const durationUs = Math.round(frameDurationMs * 1000);
        const vf = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: durationUs,
          alpha: options.alphaChannel ? 'keep' : 'discard',
        });
        videoEncoder.encode(vf, {keyFrame: frame % options.fps === 0});
        vf.close();

        onProgress({
          status: 'rendering',
          currentFrame: frame + 1,
          totalFrames,
          percent: Math.round(((frame + 1) / totalFrames) * (canEncodeOpus ? 82 : 95)),
          message: `Encoding ${chosenCodec === 'vp09.00.10.08' ? 'VP9' : 'VP8'} frame ${frame + 1} / ${totalFrames}`,
        });

        await yieldToMainThread();
      }

      await videoEncoder.flush();
      videoEncoder.close();

      if (canEncodeOpus && audioBuffer) {
        onProgress({
          status: 'muxing',
          currentFrame: totalFrames,
          totalFrames,
          percent: 90,
          message: 'Encoding Opus audio track & muxing WebM...',
        });

        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (err) => {
            throw err;
          },
        });
        audioEncoder.configure({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 128000,
        });

        const ch0 = audioBuffer.getChannelData(0);
        const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
        const chunkFrames = 960 * 10;
        for (let offset = 0; offset < audioBuffer.length; offset += chunkFrames) {
          const count = Math.min(chunkFrames, audioBuffer.length - offset);
          const planar = new Float32Array(count * 2);
          planar.set(ch0.subarray(offset, offset + count), 0);
          planar.set(ch1.subarray(offset, offset + count), count);
          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate: 48000,
            numberOfFrames: count,
            numberOfChannels: 2,
            timestamp: Math.round((offset / 48000) * 1_000_000),
            data: planar,
          });
          audioEncoder.encode(audioData);
          audioData.close();
        }
        await audioEncoder.flush();
        audioEncoder.close();
      }

      muxer.finalize();
      const blob = new Blob([target.buffer], {type: 'video/webm'});
      const url = URL.createObjectURL(blob);
      const done: ExportProgress = {
        status: 'complete',
        currentFrame: totalFrames,
        totalFrames,
        percent: 100,
        message: `WebM (${chosenCodec === 'vp09.00.10.08' ? 'VP9' : 'VP8'}${canEncodeOpus ? ' + Opus' : ''}) export complete.`,
        outputUrl: url,
        outputFilename: `${safeBaseName}.webm`,
        outputBytes: blob.size,
        elapsedMs: Math.round(performance.now() - startTime),
        audioIncluded: canEncodeOpus,
      };
      triggerBrowserDownload(url, done.outputFilename!);
      onProgress(done);
      return done;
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
      onProgress(blocked);
      return blocked;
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
    for (let frame = 0; frame < totalFrames; frame++) {
      if (canvas instanceof HTMLCanvasElement) {
        await renderStageFrame(recordCtx, project, mediaCache, frame * frameDurationMs, options.width, options.height);
      } else {
        await renderStageFrame(ctx, project, mediaCache, frame * frameDurationMs, options.width, options.height);
        recordCtx.clearRect(0, 0, options.width, options.height);
        recordCtx.drawImage(canvas, 0, 0);
      }
      onProgress({
        status: 'rendering',
        currentFrame: frame + 1,
        totalFrames,
        percent: Math.round(((frame + 1) / totalFrames) * 95),
        message: `Recording frame ${frame + 1} / ${totalFrames}${audioIncluded ? ' with mixed audio' : ' (video only)'}`,
      });
      await new Promise((r) => setTimeout(r, frameDurationMs));
    }
    recorder.stop();
    const blob = await stopped;
    const url = URL.createObjectURL(blob);
    const done: ExportProgress = {
      status: 'complete',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      message: audioIncluded
        ? 'WebM export complete (MediaRecorder fallback with mixed audio).'
        : 'WebM export complete (MediaRecorder fallback, video only).',
      outputUrl: url,
      outputFilename: `${safeBaseName}.webm`,
      outputBytes: blob.size,
      elapsedMs: Math.round(performance.now() - startTime),
      usedFallback: true,
      audioIncluded,
    };
    triggerBrowserDownload(url, done.outputFilename!);
    onProgress(done);
    return done;
  } catch (err) {
    const failed: ExportProgress = {
      status: 'error',
      currentFrame: 0,
      totalFrames: 0,
      percent: 0,
      message: err instanceof Error ? err.message : 'Export failed unexpectedly.',
    };
    onProgress(failed);
    return failed;
  } finally {
    disposeForgeRenderer();
  }
}
