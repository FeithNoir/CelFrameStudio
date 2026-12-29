import {createSeededRng, hashSeed} from '../../../shared/media/prng';
import {progressOver} from '../../../shared/media/easing';
import {clearStage, numParam, strParam, type EffectDrawInput} from '../effect-draw';

export function drawParticles(input: EffectDrawInput): void {
  const {ctx, width, height, localMs, durationMs, seed} = input;
  clearStage(input);
  const style = strParam(input.params, 'style', 'sparks');
  const count = Math.max(8, Math.min(96, Math.round(numParam(input.params, 'count', 48))));
  const intensity = numParam(input.params, 'intensity', 1);
  const p = progressOver(localMs, durationMs);
  const time = localMs / 1000;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let i = 0; i < count; i++) {
    const rng = createSeededRng(hashSeed(seed, i));
    const originX = rng() * width;
    const originY = rng() * height;
    const speed = 18 + rng() * 70;
    const size = (1.4 + rng() * 4.2) * intensity;
    let x = originX;
    let y = originY;
    let color = '#FFB089';

    if (style === 'sparks') {
      x = originX + Math.sin(time * 1.4 + rng() * 6) * 40;
      y = ((originY - time * speed) % (height + 40) + (height + 40)) % (height + 40);
      color = rng() > 0.5 ? '#FF6B35' : '#FFD27A';
    } else if (style === 'embers') {
      x = originX + Math.sin(time * 0.8 + i) * 18;
      y = height - ((time * speed * 0.55 + rng() * height) % height);
      color = '#FF8A3D';
    } else if (style === 'aura') {
      const angle = rng() * Math.PI * 2 + time * 0.6;
      const radius = 80 + rng() * Math.min(width, height) * 0.28;
      x = width / 2 + Math.cos(angle) * radius;
      y = height / 2 + Math.sin(angle) * radius * 0.72;
      color = '#7DD3FC';
    } else {
      const angle = time * (0.8 + rng()) + rng() * Math.PI * 2;
      const radius = 40 + rng() * Math.min(width, height) * 0.32 * (0.4 + p);
      x = width / 2 + Math.cos(angle) * radius;
      y = height / 2 + Math.sin(angle) * radius;
      color = '#C084FC';
    }

    ctx.fillStyle = color;
    ctx.globalAlpha = 0.35 + rng() * 0.55;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
