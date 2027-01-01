import type {AssetRecord, Clip, Project} from '@core/models/studio.model';

const CONTIGUOUS_GAP_MS = 2;

export function resolveClipAssetId(clip: Clip, timeMs: number): string | undefined {
  if (!clip.poseKeys?.length) return clip.assetId;
  const localMs = Math.max(0, timeMs - clip.startTimeMs);
  let chosen = clip.poseKeys[0];
  for (const key of clip.poseKeys) {
    if (key.timeMs <= localMs) chosen = key;
    else break;
  }
  return chosen.assetId || clip.assetId;
}

export function collectClipAssetIds(clip: Clip): string[] {
  const ids = new Set<string>();
  if (clip.assetId) ids.add(clip.assetId);
  if (clip.effect?.sourceAssetId) ids.add(clip.effect.sourceAssetId);
  for (const key of clip.poseKeys ?? []) {
    if (key.assetId) ids.add(key.assetId);
  }
  return [...ids];
}

function clipsAreContiguous(left: Clip, right: Clip): boolean {
  return Math.abs(right.startTimeMs - (left.startTimeMs + left.durationMs)) <= CONTIGUOUS_GAP_MS;
}

function samePoseFamily(left: Clip, right: Clip): boolean {
  return (
    left.trackId === right.trackId &&
    (left.kind === 'image' || left.kind === 'gif') &&
    left.kind === right.kind &&
    left.blendMode === right.blendMode &&
    Boolean(left.assetId) &&
    Boolean(right.assetId)
  );
}

export function collapseTrackPoses(project: Project, trackId: string): Project | null {
  const trackClips = project.clips
    .filter((clip) => clip.trackId === trackId && (clip.kind === 'image' || clip.kind === 'gif') && clip.assetId)
    .sort((a, b) => a.startTimeMs - b.startTimeMs);
  if (trackClips.length < 2) return null;

  for (let i = 1; i < trackClips.length; i++) {
    if (!samePoseFamily(trackClips[i - 1], trackClips[i]) || !clipsAreContiguous(trackClips[i - 1], trackClips[i])) {
      return null;
    }
  }

  const first = trackClips[0];
  const last = trackClips[trackClips.length - 1];
  const startTimeMs = first.startTimeMs;
  const durationMs = last.startTimeMs + last.durationMs - startTimeMs;
  const poseKeys = trackClips.flatMap((clip) => {
    const keys = clip.poseKeys?.length
      ? clip.poseKeys.map((key) => ({
          timeMs: clip.startTimeMs - startTimeMs + key.timeMs,
          assetId: key.assetId,
        }))
      : [{timeMs: clip.startTimeMs - startTimeMs, assetId: clip.assetId!}];
    return keys;
  });

  const collapsed: Clip = {
    ...first,
    id: `clip_pose_${Date.now()}`,
    name: first.name.replace(/\s+\d+$/, '').replace(/_\d+$/, '') || first.name,
    startTimeMs,
    durationMs,
    inPointMs: 0,
    outPointMs: durationMs,
    poseKeys,
    assetId: poseKeys[0]?.assetId ?? first.assetId,
  };

  const removed = new Set(trackClips.map((clip) => clip.id));
  return {
    ...project,
    clips: project.clips.filter((clip) => !removed.has(clip.id)).concat(collapsed),
    updatedAt: Date.now(),
  };
}

export function mergeClipWithNext(project: Project, clipId: string): Project | null {
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) return null;
  const next = project.clips
    .filter((item) => item.trackId === clip.trackId && item.id !== clip.id)
    .sort((a, b) => a.startTimeMs - b.startTimeMs)
    .find((item) => item.startTimeMs >= clip.startTimeMs);
  if (!next) return null;
  if (clip.kind !== next.kind || clip.blendMode !== next.blendMode) return null;
  if (!clipsAreContiguous(clip, next)) return null;

  const sameAsset = (clip.assetId ?? '') === (next.assetId ?? '') && !clip.poseKeys?.length && !next.poseKeys?.length;
  const bothPoses =
    (clip.kind === 'image' || clip.kind === 'gif') &&
    Boolean(clip.assetId) &&
    Boolean(next.assetId);
  if (!sameAsset && !bothPoses) return null;

  const durationMs = next.startTimeMs + next.durationMs - clip.startTimeMs;
  const poseKeys =
    bothPoses && !sameAsset
      ? [
          ...(clip.poseKeys?.length
            ? clip.poseKeys
            : [{timeMs: 0, assetId: clip.assetId!}]),
          ...(next.poseKeys?.length
            ? next.poseKeys.map((key) => ({
                timeMs: next.startTimeMs - clip.startTimeMs + key.timeMs,
                assetId: key.assetId,
              }))
            : [{timeMs: next.startTimeMs - clip.startTimeMs, assetId: next.assetId!}]),
        ]
      : clip.poseKeys;

  const merged: Clip = {
    ...clip,
    durationMs,
    outPointMs: clip.inPointMs + durationMs,
    poseKeys,
    keyframes: [
      ...clip.keyframes,
      ...next.keyframes.map((keyframe) => ({
        ...keyframe,
        id: `${keyframe.id}_m`,
        timeMs: keyframe.timeMs + (next.startTimeMs - clip.startTimeMs),
      })),
    ],
  };

  return {
    ...project,
    clips: project.clips.filter((item) => item.id !== next.id).map((item) => (item.id === clip.id ? merged : item)),
    updatedAt: Date.now(),
  };
}

export function poseAssetLabel(assetId: string, assets: AssetRecord[]): string {
  return assets.find((asset) => asset.id === assetId)?.name ?? assetId;
}
