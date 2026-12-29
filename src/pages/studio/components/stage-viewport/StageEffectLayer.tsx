import {useEffect, useRef} from 'react';
import type {AssetRecord, Clip} from '@core/models/studio.model';
import {effectLocalTimeMs, renderEffect} from '@core/effects/effect-renderer';

const imageCache = new Map<string, HTMLImageElement>();

function loadCachedImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached?.complete) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    const image = cached ?? new Image();
    imageCache.set(src, image);
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load effect source'));
    if (!cached) image.src = src;
  });
}

interface StageEffectLayerProps {
  clip: Clip;
  assets: AssetRecord[];
  currentTimeMs: number;
  width: number;
  height: number;
}

export function StageEffectLayer({
  clip,
  assets,
  currentTimeMs,
  width,
  height,
}: StageEffectLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const generationRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', {alpha: true});
    if (!ctx) return;

    const generation = ++generationRef.current;
    const sourceId = clip.effect?.sourceAssetId || clip.assetId;
    const asset = sourceId ? assets.find((item) => item.id === sourceId) : undefined;
    const sourceMissing = Boolean(sourceId && (!asset || asset.missing || !asset.srcUrl));

    const draw = (source: CanvasImageSource | null) => {
      if (generation !== generationRef.current) return;
      void renderEffect(ctx, clip, effectLocalTimeMs(clip, currentTimeMs), clip.durationMs, source, {
        width,
        height,
        sourceMissing,
      });
    };

    if (!sourceId || sourceMissing || !asset?.srcUrl) {
      draw(null);
      return () => {
        generationRef.current += 1;
      };
    }

    if (asset.kind === 'video') {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.src = asset.srcUrl;
      video.onloadeddata = () => draw(video);
      return () => {
        generationRef.current += 1;
        video.removeAttribute('src');
        video.load();
      };
    }

    void loadCachedImage(asset.srcUrl)
      .then((image) => draw(image))
      .catch(() => draw(null));

    return () => {
      generationRef.current += 1;
    };
  }, [
    assets,
    clip,
    currentTimeMs,
    height,
    width,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{width: `${width}px`, height: `${height}px`, display: 'block'}}
    />
  );
}
