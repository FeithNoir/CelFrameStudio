import {easeOutCubic, progressOver} from '../../../shared/media/easing';
import {
  clearStage,
  effectTypeSize,
  isPortraitCanvas,
  numParam,
  strParam,
  type EffectDrawInput,
} from '../effect-draw';

export function drawTitleImpact(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  clearStage(input);
  const text = strParam(input.params, 'text', 'IMPACT');
  const template = strParam(input.params, 'template', 'slam');
  const color = strParam(input.params, 'color', '#F4F3EF');
  const accent = strParam(input.params, 'accent', '#FF6B35');
  const p = progressOver(localMs, durationMs);
  const enter = easeOutCubic(Math.min(1, p / 0.28));
  const portrait = isPortraitCanvas(width, height);

  let x = width / 2;
  let y = height / 2;
  let scale = 1;
  let opacity = 1;
  const rotation = 0;

  const visibleEnter = 0.42 + 0.58 * enter;
  const slamStart = portrait ? 1.22 : 1.36;

  if (template === 'slam') {
    scale = slamStart - (slamStart - 1) * enter;
    opacity = visibleEnter;
    y += (1 - enter) * -40;
  } else if (template === 'fire') {
    scale = 0.86 + 0.14 * enter;
    opacity = visibleEnter;
    y += Math.sin(p * Math.PI * 6) * (1 - p) * 6;
  } else if (template === 'rise') {
    y = height * 0.72 - enter * height * 0.22;
    opacity = visibleEnter;
  } else if (template === 'slideLeft') {
    x = width * 0.5 + (1 - enter) * width * 0.45;
    opacity = visibleEnter;
  } else if (template === 'slideRight') {
    x = width * 0.5 - (1 - enter) * width * 0.45;
    opacity = visibleEnter;
  }

  const fontSize = effectTypeSize(width, height, 0.078, 0.042, 52);
  const maxWidth = (width * 0.9) / Math.max(scale, 1);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(8, width * 0.006);
  ctx.strokeStyle = '#101215';
  ctx.strokeText(text, 0, 0, maxWidth);
  if (template === 'fire') {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 28 + numParam(input.params, 'glow', 0.4) * 20;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0, maxWidth);
  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.fillRect(-width * 0.08, Math.round(fontSize * 0.62), width * 0.16, 6);
  ctx.restore();
}
