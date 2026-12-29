import {easeOutCubic, progressOver} from '../../../shared/media/easing';
import {clearStage, numParam, strParam, type EffectDrawInput} from '../effect-draw';

export function drawTitleImpact(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  clearStage(input);
  const text = strParam(input.params, 'text', 'IMPACT');
  const template = strParam(input.params, 'template', 'slam');
  const color = strParam(input.params, 'color', '#F4F3EF');
  const accent = strParam(input.params, 'accent', '#FF6B35');
  const p = progressOver(localMs, durationMs);
  const enter = easeOutCubic(Math.min(1, p / 0.28));

  let x = width / 2;
  let y = height / 2;
  let scale = 1;
  let opacity = 1;
  let rotation = 0;

  const visibleEnter = 0.42 + 0.58 * enter;

  if (template === 'slam') {
    scale = 1.55 - 0.55 * enter;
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

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(width * 0.078)}px "Plus Jakarta Sans", sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(8, width * 0.006);
  ctx.strokeStyle = '#101215';
  ctx.strokeText(text, 0, 0, width * 0.86);
  if (template === 'fire') {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 28 + numParam(input.params, 'glow', 0.4) * 20;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0, width * 0.86);
  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.fillRect(-width * 0.08, Math.round(width * 0.05), width * 0.16, 6);
  ctx.restore();
}
