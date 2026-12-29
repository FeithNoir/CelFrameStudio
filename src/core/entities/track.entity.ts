import type {Track, TrackKind} from '../models/studio.model';

const TRACK_LABELS: Record<TrackKind, string> = {
  background: 'Background Layer',
  character: 'Character Layer',
  subtitle: 'Subtitle Layer',
  overlay: 'Overlay Layer',
  audio: 'Audio Track',
};

export function createTrack(kind: TrackKind, zIndex: number, index: number): Track {
  return {
    id: `track_${Date.now()}`,
    name: `${TRACK_LABELS[kind]} ${index}`,
    kind,
    zIndex: kind === 'audio' ? 0 : zIndex,
    muted: false,
    solo: false,
    locked: false,
    visible: true,
  };
}
