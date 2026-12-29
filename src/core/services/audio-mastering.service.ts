const TRUE_PEAK_CEILING = Math.pow(10, -1 / 20); // -1.0 dBTP

/**
 * Soft-knee peak limiter targeting approximately -1.0 dBTP so mixed dialogue
 * and looped BGM keep headroom after platform re-encoding.
 */
export function applyMasterHeadroom(buffer: AudioBuffer, ceiling = TRUE_PEAK_CEILING): AudioBuffer {
  const channels = buffer.numberOfChannels;
  let peak = 0;

  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const sample = data[i];
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      // 4x linear oversample estimate for inter-sample peaks
      if (i + 1 < data.length) {
        const next = data[i + 1];
        for (let step = 1; step <= 3; step++) {
          const interp = Math.abs(sample + ((next - sample) * step) / 4);
          if (interp > peak) peak = interp;
        }
      }
    }
  }

  if (peak <= ceiling || peak === 0) {
    return buffer;
  }

  const gain = ceiling / peak;
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const sample = data[i] * gain;
      // Gentle soft clip as a safety net after gain reduction
      data[i] = Math.tanh(sample / ceiling) * ceiling;
    }
  }

  return buffer;
}

export function fadeGainAt(
  localMs: number,
  durationMs: number,
  fadeInMs = 0,
  fadeOutMs = 0
): number {
  let gain = 1;
  if (fadeInMs > 0 && localMs < fadeInMs) {
    gain *= Math.max(0, localMs / fadeInMs);
  }
  const remaining = durationMs - localMs;
  if (fadeOutMs > 0 && remaining < fadeOutMs) {
    gain *= Math.max(0, remaining / fadeOutMs);
  }
  return gain;
}
