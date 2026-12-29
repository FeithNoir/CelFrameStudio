import {
  boolParam,
  clearStage,
  effectTypeSize,
  isPortraitCanvas,
  numParam,
  strParam,
  type EffectDrawInput,
} from '../effect-draw';

function drawBar(
  ctx: EffectDrawInput['ctx'],
  x: number,
  y: number,
  w: number,
  h: number,
  value: number,
  fill: string,
  alignRight = false
) {
  ctx.fillStyle = 'rgba(16,18,22,0.72)';
  ctx.fillRect(x, y, w, h);
  const filled = Math.max(0, Math.min(1, value / 100)) * w;
  ctx.fillStyle = fill;
  if (alignRight) {
    ctx.fillRect(x + w - filled, y, filled, h);
  } else {
    ctx.fillRect(x, y, filled, h);
  }
}

export function drawFightHud(input: EffectDrawInput): void {
  const {ctx, width, height} = input;
  clearStage(input);
  const style = strParam(input.params, 'style', 'arcade');
  const leftName = strParam(input.params, 'leftName', 'AKA');
  const rightName = strParam(input.params, 'rightName', 'AO');
  const scoreLeft = numParam(input.params, 'scoreLeft', 0);
  const scoreRight = numParam(input.params, 'scoreRight', 0);
  const healthLeft = numParam(input.params, 'healthLeft', 100);
  const healthRight = numParam(input.params, 'healthRight', 100);
  const round = numParam(input.params, 'round', 1);
  const safeArea = boolParam(input.params, 'safeArea', true);
  const manuscript = style === 'manuscript';
  const accent = manuscript ? '#C9A36A' : '#FF6B35';
  const secondary = manuscript ? '#8A6232' : '#38BDF8';
  const portrait = isPortraitCanvas(width, height);
  const insetX = Math.round(Math.max(36, width * 0.045));
  const top = safeArea
    ? Math.round(height * (portrait ? 0.115 : 0.055))
    : Math.round(height * 0.04);
  const nameSize = effectTypeSize(width, height, 0.022, 0.016, 28);
  const scoreSize = effectTypeSize(width, height, 0.032, 0.02, 32);
  const roundSize = effectTypeSize(width, height, 0.018, 0.014, 22);
  const barH = Math.max(22, Math.round(height * (portrait ? 0.016 : 0.02)));
  const barW = width * 0.36;
  const nameY = top + nameSize * 0.7;
  const barY = nameY + nameSize * 0.7;
  const scoreY = nameY + 8;
  const roundY = barY + barH + roundSize * 0.9;

  ctx.save();
  ctx.font = `700 ${nameSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F4F3EF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(leftName, insetX, nameY, width * 0.32);
  ctx.textAlign = 'right';
  ctx.fillText(rightName, width - insetX, nameY, width * 0.32);

  drawBar(ctx, insetX, barY, barW, barH, healthLeft, accent);
  drawBar(ctx, width - insetX - barW, barY, barW, barH, healthRight, secondary, true);

  ctx.textAlign = 'center';
  ctx.font = `700 ${scoreSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = accent;
  ctx.fillText(`${Math.round(scoreLeft)}  ·  ${Math.round(scoreRight)}`, width / 2, scoreY);
  ctx.font = `600 ${roundSize}px "DM Sans", sans-serif`;
  ctx.fillStyle = '#C8CCD4';
  ctx.fillText(`ROUND ${Math.round(round)}`, width / 2, roundY);
  ctx.restore();
}
