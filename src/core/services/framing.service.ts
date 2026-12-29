import type {AssetRecord, Clip, FramingPreset, NameplateOverlay, Project, TransformState} from '@core/models/studio.model';
import {DEFAULT_TRANSFORM} from './keyframe.service';

export const FRAMING_PRESET_LABELS: Record<FramingPreset, string> = {
  'full-body-center': 'Full Body (Centered)',
  'half-body-left': 'Half Body — Bottom Left',
  'half-body-center': 'Half Body — Bottom Center',
  'half-body-right': 'Half Body — Bottom Right',
  'bust-bottom': 'Bust / Close-Up — Bottom',
};

function spriteSize(asset: AssetRecord | undefined, project: Project): {width: number; height: number} {
  return {
    width: asset?.width && asset.width > 0 ? asset.width : Math.round(project.width * 0.28),
    height: asset?.height && asset.height > 0 ? asset.height : Math.round(project.height * 0.62),
  };
}

function containFitScale(project: Project, width: number, height: number, maxRatio: number): number {
  return Math.min((project.width * maxRatio) / width, (project.height * maxRatio) / height, 1.8);
}

/**
 * Computes a stage-space transform that anchors a character sprite using a
 * named framing preset. Coordinates stay in the project's native pixel space.
 */
export function computeFramingTransform(
  preset: FramingPreset,
  project: Project,
  asset: AssetRecord | undefined,
  current: TransformState = DEFAULT_TRANSFORM
): TransformState {
  const {width, height} = spriteSize(asset, project);
  const next: TransformState = {...current, rotation: 0};

  if (preset === 'full-body-center') {
    const scale = containFitScale(project, width, height, 0.92);
    next.scale = Number(scale.toFixed(3));
    next.x = 0;
    next.y = Math.round(project.height / 2 - (height * scale) / 2 - 24);
    return next;
  }

  if (preset === 'bust-bottom') {
    const scale = containFitScale(project, width, height, 1.35);
    next.scale = Number(scale.toFixed(3));
    next.x = 0;
    next.y = Math.round(project.height / 2 - (height * scale) * 0.28);
    return next;
  }

  const scale = containFitScale(project, width, height, 1.18);
  next.scale = Number(scale.toFixed(3));
  const drawnW = width * scale;
  const drawnH = height * scale;
  const bottomY = Math.round(project.height / 2 - drawnH / 2 + 8);

  if (preset === 'half-body-left') {
    next.x = Math.round(-project.width / 2 + drawnW / 2 + 48);
    next.y = bottomY;
  } else if (preset === 'half-body-right') {
    next.x = Math.round(project.width / 2 - drawnW / 2 - 48);
    next.y = bottomY;
  } else {
    next.x = 0;
    next.y = bottomY;
  }

  return next;
}

export function defaultNameplate(clip: Clip): NameplateOverlay {
  return (
    clip.nameplate ?? {
      enabled: false,
      title: clip.name.replace(/\.[^.]+$/, ''),
      role: 'Character',
      side: 'left',
    }
  );
}

export function nameplateBox(
  project: Project,
  plate: NameplateOverlay
): {x: number; y: number; width: number; height: number} {
  const width = Math.min(520, Math.round(project.width * 0.32));
  const height = 92;
  const x = plate.side === 'right' ? project.width - width - 64 : 64;
  const y = project.height - height - 168;
  return {x, y, width, height};
}
