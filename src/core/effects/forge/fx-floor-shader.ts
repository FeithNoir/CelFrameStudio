import {createSeededRng, hashSeed} from '../../../shared/media/prng';
import {progressOver} from '../../../shared/media/easing';
import {clearStage, numParam, strParam, type EffectDrawInput} from '../effect-draw';

export function drawFloorShader(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs, seed} = input;
  clearStage(input, '#120E0C');
  const style = strParam(input.params, 'style', 'lava');
  const intensity = numParam(input.params, 'intensity', 1);
  const p = progressOver(localMs, durationMs);
  const time = localMs / 1000;
  const rng = createSeededRng(seed);

  ctx.save();
  if (style === 'lava') {
    ctx.fillStyle = '#1A0C08';
    ctx.fillRect(0, 0, width, height);
    const cells = 18;
    for (let i = 0; i < cells; i++) {
      const cellRng = createSeededRng(hashSeed(seed, i));
      const x = cellRng() * width;
      const y = cellRng() * height;
      const r = 40 + cellRng() * 90;
      const pulse = 0.45 + 0.55 * Math.sin(time * 1.4 + cellRng() * 6);
      ctx.fillStyle = `rgba(${180 + Math.floor(pulse * 60)}, ${40 + Math.floor(pulse * 40)}, 16, ${0.18 * intensity})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.55, cellRng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(255, 120, 40, ${0.35 * intensity})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      let x = rng() * width;
      let y = rng() * height;
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rng() - 0.5) * 90;
        y += (rng() - 0.5) * 70;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (style === 'runes') {
    ctx.fillStyle = '#101215';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = `rgba(232, 196, 104, ${0.55 * intensity})`;
    ctx.lineWidth = 3;
    const cx = width / 2;
    const cy = height / 2;
    for (let ring = 1; ring <= 4; ring++) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring * Math.min(width, height) * 0.09 + Math.sin(time + ring) * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + time * 0.15;
      const r = Math.min(width, height) * 0.32;
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      ctx.rotate(angle);
      ctx.strokeRect(-10, -10, 20, 20);
      ctx.restore();
    }
  } else {
    const gradient = ctx.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, Math.max(width, height) * 0.55);
    gradient.addColorStop(0, `rgba(88, 48, 160, ${0.55 * intensity})`);
    gradient.addColorStop(1, '#0B0C12');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.4 * intensity})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      const radius = 40 + i * 28 + Math.sin(time + i) * 8;
      ctx.ellipse(width / 2, height / 2, radius * 1.4, radius, time * 0.2 + i * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
    void p;
  }
  ctx.restore();
}
