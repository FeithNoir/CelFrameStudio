export function detectWebCodecsSupport(): {video: boolean; audio: boolean} {
  return {
    video: typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined',
    audio: typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined',
  };
}
