import type {AssetRecord, Clip, Track} from '@core/models/studio.model';
import {interpolateClipState} from './keyframe.service';
import {applyMasterHeadroom, fadeGainAt} from './audio-mastering.service';

/**
 * Extracts normalized peak waveform buckets (0..1) from an audio Blob using Web Audio API.
 */
export async function extractAudioPeaks(
  blob: Blob,
  bucketCount = 96
): Promise<{durationMs: number; peaks: number[]; buffer: AudioBuffer | null}> {
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) {
    return {durationMs: 4000, peaks: Array(bucketCount).fill(0.3), buffer: null};
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(channelData.length / bucketCount));
    const peaks: number[] = [];

    for (let i = 0; i < bucketCount; i++) {
      const start = i * step;
      let maxVal = 0;
      for (let j = 0; j < step && start + j < channelData.length; j += Math.max(1, Math.floor(step / 16))) {
        const abs = Math.abs(channelData[start + j]);
        if (abs > maxVal) maxVal = abs;
      }
      peaks.push(Math.min(1, Math.max(0.05, maxVal)));
    }

    return {
      durationMs: Math.round(audioBuffer.duration * 1000),
      peaks,
      buffer: audioBuffer,
    };
  } finally {
    await ctx.close();
  }
}

/**
 * Encodes a Float32Array stereo/mono buffer into a standard PCM 16-bit WAV Blob.
 */
function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

/**
 * Synthesizes two genuine WAV files for the default Anime Scene workflow:
 * 1) ambient_bgm.wav: 10-second warm golden-hour electric piano progression
 * 2) voice_line_01.wav: 3.4-second melodic anime dialogue cue tone
 */
export function createStarterAnimeWavBlobs(): {
  bgmBlob: Blob;
  voiceBlob: Blob;
} {
  const sampleRate = 22050;

  // 1) 10s warm lo-fi Rhodes chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  const bgmLength = sampleRate * 10;
  const bgmSamples = new Float32Array(bgmLength);
  const chords = [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
  ];

  for (let i = 0; i < bgmLength; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(3, Math.floor(t / 2.5));
    const localT = t - chordIdx * 2.5;
    const env = Math.min(1, localT / 0.08) * Math.exp(-localT * 0.85);
    const chord = chords[chordIdx];
    let sum = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      sum += Math.sin(2 * Math.PI * f * t) * 0.65 + Math.sin(2 * Math.PI * f * 2 * t) * 0.12;
    }
    // Gentle master fade in/out
    const masterFade = Math.min(1, t / 0.3) * Math.min(1, (10 - t) / 0.5);
    bgmSamples[i] = (sum / chord.length) * env * masterFade * 0.28;
  }

  // 2) 3.4s stylized anime dialogue cadence chime/formant envelope
  const voiceLength = Math.floor(sampleRate * 3.4);
  const voiceSamples = new Float32Array(voiceLength);
  const syllables = [
    {start: 0.05, dur: 0.35, f: 440},
    {start: 0.48, dur: 0.28, f: 493.88},
    {start: 0.84, dur: 0.45, f: 523.25},
    {start: 1.45, dur: 0.32, f: 440},
    {start: 1.88, dur: 0.42, f: 587.33},
    {start: 2.42, dur: 0.72, f: 523.25},
  ];

  for (let i = 0; i < voiceLength; i++) {
    const t = i / sampleRate;
    let val = 0;
    for (const syl of syllables) {
      if (t >= syl.start && t <= syl.start + syl.dur) {
        const lt = t - syl.start;
        const env = Math.sin((lt / syl.dur) * Math.PI);
        const vibrato = Math.sin(2 * Math.PI * 5.5 * lt) * 3;
        val +=
          (Math.sin(2 * Math.PI * (syl.f + vibrato) * t) * 0.6 +
            Math.sin(2 * Math.PI * (syl.f * 2) * t) * 0.25 +
            Math.sin(2 * Math.PI * (syl.f * 3) * t) * 0.08) *
          env *
          0.32;
      }
    }
    voiceSamples[i] = val;
  }

  return {
    bgmBlob: encodeWavBlob(bgmSamples, sampleRate),
    voiceBlob: encodeWavBlob(voiceSamples, sampleRate),
  };
}

export function resolveAudioClipDurationMs(clip: Clip, sequenceDurationMs: number, sourceDurationMs?: number): number {
  if (clip.loopToSequenceEnd) {
    return Math.max(clip.durationMs, sequenceDurationMs - clip.startTimeMs);
  }
  if (clip.loopCount && clip.loopCount > 1) {
    const sourceMs = sourceDurationMs ?? clip.durationMs;
    return Math.max(clip.durationMs, sourceMs * clip.loopCount);
  }
  return clip.durationMs;
}

function scheduleClipGain(
  gain: GainNode,
  clip: Clip,
  playheadMs: number,
  audibleDurationMs: number,
  baseNow: number
) {
  const localStartMs = Math.max(0, playheadMs - clip.startTimeMs);
  const stateAtStart = interpolateClipState(clip, Math.max(playheadMs, clip.startTimeMs));
  const fade = fadeGainAt(localStartMs, audibleDurationMs, clip.fadeInMs ?? 0, clip.fadeOutMs ?? 0);
  gain.gain.setValueAtTime(stateAtStart.volume * fade, baseNow);

  const fadeInMs = clip.fadeInMs ?? 0;
  if (fadeInMs > 0 && localStartMs < fadeInMs) {
    gain.gain.linearRampToValueAtTime(
      stateAtStart.volume,
      baseNow + (fadeInMs - localStartMs) / 1000
    );
  }

  const sortedKf = [...clip.keyframes]
    .filter((k) => k.values.volume !== undefined)
    .sort((a, b) => a.timeMs - b.timeMs);
  for (const kf of sortedKf) {
    const absClipTimeMs = clip.startTimeMs + kf.timeMs;
    if (absClipTimeMs > playheadMs) {
      const delaySec = (absClipTimeMs - playheadMs) / 1000;
      const fadeAtKf = fadeGainAt(kf.timeMs, audibleDurationMs, clip.fadeInMs ?? 0, clip.fadeOutMs ?? 0);
      gain.gain.linearRampToValueAtTime((kf.values.volume ?? 1) * fadeAtKf, baseNow + delaySec);
    }
  }

  const fadeOutMs = clip.fadeOutMs ?? 0;
  if (fadeOutMs > 0) {
    const fadeOutStartMs = clip.startTimeMs + audibleDurationMs - fadeOutMs;
    if (fadeOutStartMs > playheadMs) {
      gain.gain.setValueAtTime(stateAtStart.volume, baseNow + (fadeOutStartMs - playheadMs) / 1000);
      gain.gain.linearRampToValueAtTime(0.0001, baseNow + (clip.startTimeMs + audibleDurationMs - playheadMs) / 1000);
    }
  }
}

/**
 * Manages real-time Web Audio playback synced to the timeline playhead.
 */
export class TimelineAudioEngine {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeSources: Array<{source: AudioBufferSourceNode; gain: GainNode}> = [];
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -1.0;
      this.limiter.knee.value = 0.8;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;
      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async ensureBuffer(asset: AssetRecord): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(asset.id)) {
      return this.bufferCache.get(asset.id)!;
    }
    if (!asset.srcUrl) return null;
    try {
      const ctx = this.ensureContext();
      const res = await fetch(asset.srcUrl);
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      this.bufferCache.set(asset.id, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  stopAll(): void {
    for (const item of this.activeSources) {
      try {
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
  }

  async startPlayback(
    playheadMs: number,
    tracks: Track[],
    clips: Clip[],
    assets: AssetRecord[],
    sequenceDurationMs?: number
  ): Promise<void> {
    this.stopAll();
    const ctx = this.ensureContext();
    const hasSolo = tracks.some((t) => t.solo);
    const assetMap = new Map(assets.map((a) => [a.id, a]));
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const seqDur = sequenceDurationMs ?? Math.max(0, ...clips.map((c) => c.startTimeMs + c.durationMs));

    const audioClips = clips.filter((c) => {
      if (c.kind !== 'audio' || !c.assetId) return false;
      const track = trackMap.get(c.trackId);
      if (!track || track.muted) return false;
      if (hasSolo && !track.solo) return false;
      const audible = resolveAudioClipDurationMs(c, seqDur, assetMap.get(c.assetId)?.durationMs);
      return c.startTimeMs + audible > playheadMs;
    });

    const baseNow = ctx.currentTime;

    for (const clip of audioClips) {
      const asset = assetMap.get(clip.assetId!);
      if (!asset) continue;
      const buffer = await this.ensureBuffer(asset);
      if (!buffer) continue;

      const audibleDurationMs = resolveAudioClipDurationMs(clip, seqDur, Math.round(buffer.duration * 1000));
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const shouldLoop = Boolean(clip.loopToSequenceEnd || (clip.loopCount && clip.loopCount > 1));
      source.loop = shouldLoop;
      if (shouldLoop) {
        source.loopStart = clip.inPointMs / 1000;
        source.loopEnd = Math.min(buffer.duration, (clip.outPointMs || buffer.duration * 1000) / 1000);
      }

      const gain = ctx.createGain();
      scheduleClipGain(gain, clip, playheadMs, audibleDurationMs, baseNow);

      source.connect(gain);
      gain.connect(this.masterGain!);

      const delaySec = Math.max(0, (clip.startTimeMs - playheadMs) / 1000);
      const elapsedInClipMs = Math.max(0, playheadMs - clip.startTimeMs);
      const sourceSpanMs = Math.max(1, (clip.outPointMs || buffer.duration * 1000) - clip.inPointMs);
      const offsetSec = shouldLoop
        ? (clip.inPointMs + (elapsedInClipMs % sourceSpanMs)) / 1000
        : Math.max(0, elapsedInClipMs + clip.inPointMs) / 1000;
      const remainingDurSec = Math.max(
        0.01,
        (clip.startTimeMs + audibleDurationMs - Math.max(playheadMs, clip.startTimeMs)) / 1000
      );

      if (offsetSec < buffer.duration) {
        source.start(
          baseNow + delaySec,
          offsetSec,
          shouldLoop ? remainingDurSec : Math.min(remainingDurSec, buffer.duration - offsetSec)
        );
        this.activeSources.push({source, gain});
      }
    }
  }
}

export interface AudioMixResult {
  buffer: AudioBuffer | null;
  skippedClipNames: string[];
}

export async function mixProjectAudioOffline(
  project: {durationMs: number; tracks: Track[]; clips: Clip[]},
  assets: AssetRecord[],
  sampleRate = 48000
): Promise<AudioBuffer | null> {
  const mixed = await mixProjectAudioOfflineDetailed(project, assets, sampleRate);
  return mixed.buffer;
}

export async function mixProjectAudioOfflineDetailed(
  project: {durationMs: number; tracks: Track[]; clips: Clip[]},
  assets: AssetRecord[],
  sampleRate = 48000
): Promise<AudioMixResult> {
  const trackMap = new Map(project.tracks.map((t) => [t.id, t]));
  const hasSolo = project.tracks.some((t) => t.solo);
  const audioClips = project.clips.filter((c) => {
    if (c.kind !== 'audio' || !c.assetId) return false;
    const t = trackMap.get(c.trackId);
    if (!t || t.muted) return false;
    if (hasSolo && !t.solo) return false;
    return true;
  });

  if (audioClips.length === 0) return {buffer: null, skippedClipNames: []};

  const totalSamples = Math.ceil((project.durationMs / 1000) * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const skippedClipNames: string[] = [];

  for (const clip of audioClips) {
    const asset = assetMap.get(clip.assetId!);
    if (!asset?.srcUrl) {
      skippedClipNames.push(clip.name);
      continue;
    }
    try {
      const res = await fetch(asset.srcUrl);
      const arr = await res.arrayBuffer();
      const decoded = await offline.decodeAudioData(arr);
      const audibleDurationMs = resolveAudioClipDurationMs(
        clip,
        project.durationMs,
        Math.round(decoded.duration * 1000)
      );

      const src = offline.createBufferSource();
      src.buffer = decoded;
      const shouldLoop = Boolean(clip.loopToSequenceEnd || (clip.loopCount && clip.loopCount > 1));
      src.loop = shouldLoop;
      if (shouldLoop) {
        src.loopStart = clip.inPointMs / 1000;
        src.loopEnd = Math.min(decoded.duration, (clip.outPointMs || decoded.duration * 1000) / 1000);
      }

      const gain = offline.createGain();
      const initState = interpolateClipState(clip, clip.startTimeMs);
      const fadeInMs = clip.fadeInMs ?? 0;
      const fadeOutMs = clip.fadeOutMs ?? 0;
      gain.gain.setValueAtTime(fadeInMs > 0 ? 0.0001 : initState.volume, clip.startTimeMs / 1000);
      if (fadeInMs > 0) {
        gain.gain.linearRampToValueAtTime(initState.volume, (clip.startTimeMs + fadeInMs) / 1000);
      }

      const sortedKf = [...clip.keyframes]
        .filter((k) => k.values.volume !== undefined)
        .sort((a, b) => a.timeMs - b.timeMs);
      for (const kf of sortedKf) {
        const fade = fadeGainAt(kf.timeMs, audibleDurationMs, fadeInMs, fadeOutMs);
        gain.gain.linearRampToValueAtTime(
          (kf.values.volume ?? 1) * fade,
          (clip.startTimeMs + kf.timeMs) / 1000
        );
      }

      if (fadeOutMs > 0) {
        const fadeStart = clip.startTimeMs + audibleDurationMs - fadeOutMs;
        gain.gain.setValueAtTime(initState.volume, Math.max(clip.startTimeMs, fadeStart) / 1000);
        gain.gain.linearRampToValueAtTime(0.0001, (clip.startTimeMs + audibleDurationMs) / 1000);
      }

      src.connect(gain);
      gain.connect(offline.destination);
      src.start(clip.startTimeMs / 1000, clip.inPointMs / 1000, audibleDurationMs / 1000);
    } catch {
      skippedClipNames.push(clip.name);
    }
  }

  const mixed = await offline.startRendering();
  return {buffer: applyMasterHeadroom(mixed), skippedClipNames};
}

export const timelineAudioEngine = new TimelineAudioEngine();
