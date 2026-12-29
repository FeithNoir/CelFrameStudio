import {createSeededRng, hashSeed} from '../../../shared/media/prng';
import {boolParam, clearStage, numParam, strParam, type EffectDrawInput} from '../effect-draw';

function projectFloorPoint(
  u: number,
  v: number,
  width: number,
  height: number,
  horizon: number
): {x: number; y: number; scale: number} {
  const depth = Math.max(0.04, v);
  const y = horizon + (height - horizon) * depth;
  const spread = 0.18 + depth * 0.82;
  const x = width / 2 + (u - 0.5) * width * spread;
  return {x, y, scale: spread};
}

export function drawFloorShader(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, seed} = input;
  clearStage(input, '#120E0C');
  const style = strParam(input.params, 'style', 'lava');
  const intensity = numParam(input.params, 'intensity', 1);
  const perspective = boolParam(input.params, 'perspective', true);
  const time = localMs / 1000;
  const rng = createSeededRng(seed);
  const horizon = perspective ? height * 0.42 : 0;

  ctx.save();
  if (!input.transparentBackground) {
    ctx.fillStyle = style === 'lava' ? '#1A0C08' : style === 'runes' ? '#101215' : '#0B0C12';
    ctx.fillRect(0, 0, width, height);
  }

  if (perspective) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, 'rgba(8,8,10,0)');
    sky.addColorStop(1, style === 'arcane' ? 'rgba(48, 24, 88, 0.35)' : 'rgba(20, 12, 10, 0.28)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizon);
  }

  if (style === 'lava') {
    const cells = 18;
    for (let i = 0; i < cells; i++) {
      const cellRng = createSeededRng(hashSeed(seed, i));
      const u = cellRng();
      const v = perspective ? 0.12 + cellRng() * 0.88 : cellRng();
      const point = perspective
        ? projectFloorPoint(u, v, width, height, horizon)
        : {x: u * width, y: v * height, scale: 1};
      const r = (40 + cellRng() * 90) * point.scale;
      const pulse = 0.45 + 0.55 * Math.sin(time * 1.4 + cellRng() * 6);
      ctx.fillStyle = `rgba(${180 + Math.floor(pulse * 60)}, ${40 + Math.floor(pulse * 40)}, 16, ${0.38 * intensity})`;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, r, r * 0.55, cellRng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(255, 120, 40, ${0.55 * intensity})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      let u = rng();
      let v = perspective ? 0.1 + rng() * 0.9 : rng();
      let point = perspective ? projectFloorPoint(u, v, width, height, horizon) : {x: u * width, y: v * height};
      ctx.moveTo(point.x, point.y);
      for (let s = 0; s < 6; s++) {
        u += (rng() - 0.5) * 0.12;
        v += (rng() - 0.5) * 0.1;
        point = perspective ? projectFloorPoint(u, v, width, height, horizon) : {x: u * width, y: v * height};
        ctx.lineTo(point.x, point.y);
      }
      ctx.stroke();
    }
  } else if (style === 'runes') {
    ctx.strokeStyle = `rgba(232, 196, 104, ${0.55 * intensity})`;
    ctx.lineWidth = 3;
    const cx = width / 2;
    const cy = perspective ? horizon + (height - horizon) * 0.58 : height / 2;
    for (let ring = 1; ring <= 4; ring++) {
      ctx.beginPath();
      const radius = ring * Math.min(width, height) * 0.09 + Math.sin(time + ring) * 4;
      if (perspective) {
        ctx.ellipse(cx, cy, radius * 1.35, radius * 0.42, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + time * 0.15;
      const r = Math.min(width, height) * 0.32;
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * r * (perspective ? 1.2 : 1), cy + Math.sin(angle) * r * (perspective ? 0.38 : 1));
      ctx.rotate(angle);
      ctx.strokeRect(-10, -10, 20, 20);
      ctx.restore();
    }
  } else {
    const cy = perspective ? horizon + (height - horizon) * 0.55 : height / 2;
    const gradient = ctx.createRadialGradient(width / 2, cy, 20, width / 2, cy, Math.max(width, height) * 0.55);
    gradient.addColorStop(0, `rgba(88, 48, 160, ${0.55 * intensity})`);
    gradient.addColorStop(1, input.transparentBackground ? 'rgba(11,12,18,0)' : '#0B0C12');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, perspective ? horizon : 0, width, perspective ? height - horizon : height);
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.4 * intensity})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      const radius = 40 + i * 28 + Math.sin(time + i) * 8;
      ctx.ellipse(width / 2, cy, radius * 1.4, radius * (perspective ? 0.48 : 1), time * 0.2 + i * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (perspective) {
    ctx.strokeStyle = `rgba(255, 214, 170, ${0.12 * intensity})`;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const near = projectFloorPoint(u, 1, width, height, horizon);
      ctx.beginPath();
      ctx.moveTo(width / 2, horizon);
      ctx.lineTo(near.x, near.y);
      ctx.stroke();
    }
    for (let row = 1; row <= 6; row++) {
      const v = row / 6;
      const left = projectFloorPoint(0, v, width, height, horizon);
      const right = projectFloorPoint(1, v, width, height, horizon);
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(right.x, right.y);
      ctx.stroke();
    }
  }

  ctx.restore();
}
