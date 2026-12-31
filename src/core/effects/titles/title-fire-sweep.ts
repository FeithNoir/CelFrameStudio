import {createSeededRng} from '../../../shared/media/prng';
import {easeOutCubic, progressOver} from '../../../shared/media/easing';
import {clearStage, effectTypeSize, strParam, type EffectDrawInput} from '../effect-draw';

function textAnchorY(anchor: string): number {
  if (anchor === 'top') return 0.24;
  if (anchor === 'bottom') return 0.74;
  return 0.46;
}

export function drawTitleFireSweep(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs, seed} = input;
  clearStage(input, '#0B0C0F');
  const text = strParam(input.params, 'text', 'ROLL CALL');
  const subtitle = strParam(input.params, 'subtitle', 'Episode 01');
  const anchor = strParam(input.params, 'anchor', 'center');
  const p = progressOver(localMs, durationMs);
  const reveal = 0.12 + 0.88 * easeOutCubic(Math.min(1, p / 0.55));
  const rng = createSeededRng(seed);
  const titleSize = effectTypeSize(width, height, 0.07, 0.038, 48);
  const subtitleSize = effectTypeSize(width, height, 0.028, 0.018, 28);
  const titleY = textAnchorY(anchor);
  const subtitleY = titleY + 0.1;
  const bandTop = Math.max(0.08, titleY - 0.18);
  const transparent = input.transparentBackground;
  const sweepMid = transparent ? 0.28 : 0.55;
  const sweepEdge = transparent ? 0.46 : 0.9;
  const sparkAlpha = transparent ? 0.22 : 0.45;

  ctx.save();
  if (!transparent) {
    ctx.fillStyle = '#141619';
    ctx.fillRect(0, 0, width, height);
  }

  const sweepX = -width * 0.2 + reveal * width * 1.2;
  ctx.save();
  if (transparent) ctx.globalCompositeOperation = 'lighter';
  const gradient = ctx.createLinearGradient(sweepX - 180, 0, sweepX + 80, 0);
  gradient.addColorStop(0, 'rgba(255, 90, 31, 0)');
  gradient.addColorStop(0.55, `rgba(255, 107, 53, ${sweepMid})`);
  gradient.addColorStop(1, `rgba(255, 214, 140, ${sweepEdge})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, height * bandTop, width, height * 0.44);

  for (let i = 0; i < 28; i++) {
    const px = sweepX - rng() * 220;
    const py = height * (bandTop + 0.04) + rng() * height * 0.36;
    const size = 4 + rng() * 10;
    ctx.fillStyle = `rgba(255, ${140 + Math.floor(rng() * 80)}, 60, ${sparkAlpha * (0.55 + rng())})`;
    ctx.beginPath();
    ctx.arc(px, py, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, Math.max(0, sweepX), height);
  ctx.clip();
  ctx.fillStyle = '#F4F3EF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(text, width / 2, height * titleY, width * 0.84);
  ctx.font = `600 ${subtitleSize}px "DM Sans", sans-serif`;
  ctx.fillStyle = '#FFB089';
  ctx.fillText(subtitle, width / 2, height * subtitleY, width * 0.78);
  ctx.restore();
  ctx.restore();
}
