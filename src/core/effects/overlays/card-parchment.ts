import {easeOutCubic, progressOver} from '../../../shared/media/easing';
import {
  clearStage,
  effectTypeSize,
  isPortraitCanvas,
  strParam,
  wrapCanvasText,
  type EffectDrawInput,
} from '../effect-draw';

export function drawCardParchment(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs} = input;
  clearStage(input);
  const title = strParam(input.params, 'title', 'The Duel');
  const body = strParam(input.params, 'body', 'Two blades. One manuscript.');
  const enter = easeOutCubic(Math.min(1, progressOver(localMs, durationMs) / 0.35));
  const portrait = isPortraitCanvas(width, height);
  const cardW = Math.min(portrait ? width * 0.86 : 860, width * (portrait ? 0.86 : 0.62));
  const cardH = Math.min(portrait ? height * 0.28 : 420, height * (portrait ? 0.28 : 0.42));
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2 + (1 - enter) * 36;
  const titleSize = effectTypeSize(width, height, 0.038, 0.024, 32);
  const bodySize = effectTypeSize(width, height, 0.022, 0.016, 24);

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
  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(title, width / 2, y + cardH * 0.32, cardW - 64);
  ctx.font = `500 ${bodySize}px "DM Sans", sans-serif`;
  const lines = wrapCanvasText(ctx, body, cardW - 80, 3);
  const lineH = bodySize * 1.28;
  const blockTop = y + cardH * 0.58 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, blockTop + index * lineH, cardW - 80);
  });
  ctx.restore();
}
