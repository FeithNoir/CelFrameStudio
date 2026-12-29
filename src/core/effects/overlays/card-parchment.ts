import {easeOutCubic, progressOver} from '../../../shared/media/easing';
import {clearStage, strParam, type EffectDrawInput} from '../effect-draw';

export function drawCardParchment(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  clearStage(input);
  const title = strParam(input.params, 'title', 'The Duel');
  const body = strParam(input.params, 'body', 'Two blades. One manuscript.');
  const enter = easeOutCubic(Math.min(1, progressOver(localMs, durationMs) / 0.35));
  const cardW = Math.min(860, width * 0.62);
  const cardH = Math.min(420, height * 0.42);
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2 + (1 - enter) * 36;

  ctx.save();
  ctx.globalAlpha = 0.45 + 0.55 * enter;
  ctx.fillStyle = '#E8D7B0';
  ctx.strokeStyle = '#8A6232';
  ctx.lineWidth = 6;
  ctx.fillRect(x, y, cardW, cardH);
  ctx.strokeRect(x + 10, y + 10, cardW - 20, cardH - 20);
  ctx.fillStyle = '#3A2412';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(width * 0.038)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(title, width / 2, y + cardH * 0.38, cardW - 64);
  ctx.font = `500 ${Math.round(width * 0.02)}px "DM Sans", sans-serif`;
  ctx.fillText(body, width / 2, y + cardH * 0.62, cardW - 80);
  ctx.restore();
}
