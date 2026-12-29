import {clearStage, numParam, strParam, type EffectDrawInput} from '../effect-draw';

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
  const manuscript = style === 'manuscript';
  const accent = manuscript ? '#C9A36A' : '#FF6B35';
  const secondary = manuscript ? '#8A6232' : '#38BDF8';

  ctx.save();
  ctx.font = `700 ${Math.round(width * 0.018)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F4F3EF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(leftName, 48, 52);
  ctx.textAlign = 'right';
  ctx.fillText(rightName, width - 48, 52);

  drawBar(ctx, 48, 72, width * 0.36, 22, healthLeft, accent);
  drawBar(ctx, width - 48 - width * 0.36, 72, width * 0.36, 22, healthRight, secondary, true);

  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(width * 0.028)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = accent;
  ctx.fillText(`${Math.round(scoreLeft)}  ·  ${Math.round(scoreRight)}`, width / 2, 64);
  ctx.font = `600 ${Math.round(width * 0.016)}px "DM Sans", sans-serif`;
  ctx.fillStyle = '#C8CCD4';
  ctx.fillText(`ROUND ${Math.round(round)}`, width / 2, 104);
  ctx.restore();
}
