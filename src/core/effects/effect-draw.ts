export type DrawCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface EffectDrawInput {
  ctx: DrawCtx;
  width: number;
  height: number;
  localMs: number;
  durationMs: number;
  seed: number;
  params: Record<string, number | string | boolean>;
  transparentBackground: boolean;
  source?: CanvasImageSource | null;
  sourceMissing?: boolean;
}

export function strParam(params: EffectDrawInput['params'], key: string, fallback: string): string {
  const value = params[key];
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export function numParam(params: EffectDrawInput['params'], key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function boolParam(params: EffectDrawInput['params'], key: string, fallback: boolean): boolean {
  const value = params[key];
  return typeof value === 'boolean' ? value : fallback;
}

export function isPortraitCanvas(width: number, height: number): boolean {
  return height > width;
}

/** Type size that stays readable on both 16:9 and 9:16 canvases. */
export function effectTypeSize(
  width: number,
  height: number,
  widthRatio: number,
  heightRatio: number,
  minPx: number
): number {
  return Math.max(minPx, Math.round(Math.max(width * widthRatio, height * heightRatio)));
}

export function wrapCanvasText(
  ctx: DrawCtx,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

export function clearStage(input: EffectDrawInput, fill?: string): void {
  const {ctx, width, height, transparentBackground} = input;
  ctx.clearRect(0, 0, width, height);
  if (!transparentBackground && fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
  }
}

export function drawMissingSource(ctx: DrawCtx, width: number, height: number): void {
  ctx.save();
  ctx.strokeStyle = '#FF6B35';
  ctx.fillStyle = 'rgba(16,18,22,0.72)';
  ctx.lineWidth = 3;
  const boxW = Math.min(420, width * 0.4);
  const boxH = 88;
  const x = (width - boxW) / 2;
  const y = (height - boxH) / 2;
  ctx.fillRect(x, y, boxW, boxH);
  ctx.strokeRect(x, y, boxW, boxH);
  ctx.fillStyle = '#FF6B35';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Missing Asset', width / 2, height / 2);
  ctx.restore();
}
