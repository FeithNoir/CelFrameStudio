import {progressOver} from '../../../shared/media/easing';
import {clearStage, strParam, type EffectDrawInput} from '../effect-draw';

export function drawBackdrop(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  const theme = strParam(input.params, 'theme', 'obsidian');
  const p = progressOver(localMs, durationMs);
  clearStage(input);

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.max(width, height) * (0.42 + p * 0.08);
  const gradient = ctx.createRadialGradient(cx, cy, 20, cx, cy, radius);

  if (theme === 'arena') {
    gradient.addColorStop(0, '#3A2418');
    gradient.addColorStop(0.55, '#1A1412');
    gradient.addColorStop(1, '#0B0C0F');
  } else if (theme === 'mystic') {
    gradient.addColorStop(0, '#2A1848');
    gradient.addColorStop(0.55, '#161226');
    gradient.addColorStop(1, '#0B0C12');
  } else {
    gradient.addColorStop(0, '#2A2E36');
    gradient.addColorStop(0.55, '#16181C');
    gradient.addColorStop(1, '#0B0C0F');
  }

  if (!input.transparentBackground) {
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
