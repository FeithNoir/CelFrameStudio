import {createSeededRng} from '../../../shared/media/prng';
import {progressOver} from '../../../shared/media/easing';
import {clearStage, strParam, type EffectDrawInput} from '../effect-draw';

export function drawOrnamentParchment(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs, seed} = input;
  clearStage(input);
  const style = strParam(input.params, 'style', 'border');
  const p = progressOver(localMs, durationMs);
  const rng = createSeededRng(seed);

  ctx.save();
  ctx.strokeStyle = '#C9A36A';
  ctx.fillStyle = '#C9A36A';
  ctx.lineWidth = 4;

  if (style === 'border') {
    const inset = 36 + (1 - p) * 18;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    ctx.strokeRect(inset + 14, inset + 14, width - (inset + 14) * 2, height - (inset + 14) * 2);
  } else if (style === 'fencing') {
    ctx.beginPath();
    ctx.moveTo(width * 0.18, height * 0.72);
    ctx.lineTo(width * 0.5, height * 0.28);
    ctx.lineTo(width * 0.82, height * 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.5, 28, 0, Math.PI * 2);
    ctx.stroke();
  } else if (style === 'banner') {
    const bannerW = width * 0.46;
    const bannerH = 92;
    const x = (width - bannerW) / 2;
    const y = height * 0.12;
    ctx.fillStyle = '#7A1F1F';
    ctx.fillRect(x, y, bannerW, bannerH);
    ctx.fillStyle = '#F4E4C4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(width * 0.022)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('MANUSCRIPT', width / 2, y + bannerH / 2);
  } else {
    const cx = width / 2;
    const cy = height / 2;
    for (let i = 0; i < 18; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = 20 + rng() * 140 * Math.min(1, p * 1.4);
      ctx.fillStyle = `rgba(255, ${160 + Math.floor(rng() * 70)}, 70, ${0.35 + rng() * 0.5})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, 3 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
