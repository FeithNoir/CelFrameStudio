import {z} from 'zod';
import type {AssetRecord, Clip, Project, TrackKind} from '@core/models/studio.model';
import {DEFAULT_TRANSFORM, parseSrtOrVtt, upsertKeyframe} from './keyframe.service';

export const MCP_RESOURCES = [
  {
    uri: 'studio://project/current',
    name: 'Active Project Graph',
    description: 'Returns active resolution, FPS, duration, track hierarchy, and clips.',
  },
  {
    uri: 'studio://assets/catalog',
    name: 'Imported Asset Catalog',
    description: 'Lists imported images, SVGs, audio tracks, video clips, and custom fonts.',
  },
  {
    uri: 'studio://presets/css-animations',
    name: 'CSS Keyframe Presets',
    description: 'Deterministic entrance and loop presets bound to timeline frame time.',
  },
] as const;

export const McpAddLayerSchema = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(['background', 'character', 'subtitle', 'overlay', 'audio']),
});

export const McpInsertSubtitleBatchSchema = z.object({
  trackId: z.string().optional(),
  srtText: z.string().min(5),
  fontFamily: z.string().default('Plus Jakarta Sans'),
});

export const McpSetKeyframeSchema = z.object({
  clipId: z.string().min(1),
  timeMs: z.number().min(0),
  easing: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut', 'step']).default('easeOut'),
  x: z.number().optional(),
  y: z.number().optional(),
  scale: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
  rotation: z.number().optional(),
});

export interface McpToolExecutionResult {
  ok: boolean;
  message: string;
  updatedProject?: Project;
  payload?: unknown;
}

export function readMcpResource(
  uri: string,
  project: Project,
  assets: AssetRecord[]
): unknown {
  switch (uri) {
    case 'studio://project/current':
      return {
        id: project.id,
        name: project.name,
        width: project.width,
        height: project.height,
        fps: project.fps,
        durationMs: project.durationMs,
        tracks: project.tracks,
        clipCount: project.clips.length,
        clips: project.clips,
      };
    case 'studio://assets/catalog':
      return assets.map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
        durationMs: a.durationMs,
      }));
    case 'studio://presets/css-animations':
      return [
        {id: 'anime-subtitle-pop', durationMs: 140, description: 'Crisp anime subtitle entrance pop'},
        {id: 'character-entrance', durationMs: 420, description: 'Slide up + fade in for character sprites'},
        {id: 'character-bounce', durationMs: 2400, description: 'Gentle breathing/idle bounce loop'},
        {id: 'slow-zoom', durationMs: 8000, description: 'Cinematic 1.00 -> 1.06 background push'},
        {id: 'parallax-drift', durationMs: 8000, description: 'Horizontal scenic drift'},
        {id: 'cinematic-fade', durationMs: 600, description: 'Linear opacity fade-in'},
        {id: 'shake-impact', durationMs: 400, description: 'Decaying camera shake impact'},
      ];
    default:
      return {error: `Unknown resource URI: ${uri}`};
  }
}

export function executeMcpTool(
  toolName: string,
  rawArgs: unknown,
  project: Project
): McpToolExecutionResult {
  try {
    if (toolName === 'timeline_add_layer') {
      const args = McpAddLayerSchema.parse(rawArgs);
      const maxZ = project.tracks.reduce((acc, t) => Math.max(acc, t.zIndex), 0);
      const newTrack = {
        id: `track_${Date.now()}`,
        name: args.name,
        kind: args.kind as TrackKind,
        zIndex: args.kind === 'audio' ? 0 : maxZ + 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      };
      const updatedProject: Project = {
        ...project,
        tracks: [newTrack, ...project.tracks],
        updatedAt: Date.now(),
      };
      return {
        ok: true,
        message: `Added ${args.kind} track "${args.name}".`,
        updatedProject,
        payload: newTrack,
      };
    }

    if (toolName === 'subtitle_batch_import') {
      const args = McpInsertSubtitleBatchSchema.parse(rawArgs);
      const cues = parseSrtOrVtt(args.srtText);
      if (cues.length === 0) {
        return {
          ok: false,
          message: 'No valid SRT/VTT cue blocks found (expected "00:00:00,000 --> 00:00:02,000").',
        };
      }
      let targetTrack = project.tracks.find((t) => t.id === args.trackId || t.kind === 'subtitle');
      const tracks = [...project.tracks];
      if (!targetTrack) {
        targetTrack = {
          id: `track_sub_${Date.now()}`,
          name: 'Anime Subtitles',
          kind: 'subtitle',
          zIndex: 5,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
        };
        tracks.unshift(targetTrack);
      }

      const newClips: Clip[] = cues.map((cue, idx) => ({
        id: `clip_sub_imp_${Date.now()}_${idx}`,
        trackId: targetTrack!.id,
        name: `Subtitle ${idx + 1}`,
        kind: 'subtitle',
        startTimeMs: cue.startTimeMs,
        durationMs: Math.max(300, cue.endTimeMs - cue.startTimeMs),
        inPointMs: 0,
        outPointMs: Math.max(300, cue.endTimeMs - cue.startTimeMs),
        baseTransform: {...DEFAULT_TRANSFORM, y: 390},
        keyframes: [],
        cssPreset: 'anime-subtitle-pop',
        cssPresetDurationMs: 140,
        blendMode: 'normal',
        subtitle: {
          text: cue.text,
          fontFamily: args.fontFamily,
          fontSize: 50,
          fontWeight: 700,
          color: '#FFFFFF',
          strokeColor: '#101828',
          strokeWidth: 7,
          shadowColor: 'rgba(10, 14, 24, 0.85)',
          shadowBlur: 12,
          shadowOffsetY: 5,
          backgroundColor: 'transparent',
          textAlign: 'center',
          letterSpacing: 0.3,
          lineHeight: 1.28,
        },
      }));

      const maxEndMs = Math.max(
        project.durationMs,
        ...newClips.map((c) => c.startTimeMs + c.durationMs)
      );

      return {
        ok: true,
        message: `Imported ${newClips.length} anime subtitle cues.`,
        updatedProject: {
          ...project,
          durationMs: maxEndMs,
          tracks,
          clips: [...project.clips, ...newClips],
          updatedAt: Date.now(),
        },
        payload: {insertedCount: newClips.length},
      };
    }

    if (toolName === 'timeline_set_keyframes') {
      const args = McpSetKeyframeSchema.parse(rawArgs);
      const target = project.clips.find((c) => c.id === args.clipId);
      if (!target) {
        return {ok: false, message: `Clip "${args.clipId}" not found.`};
      }
      const values: Record<string, number> = {};
      if (args.x !== undefined) values.x = args.x;
      if (args.y !== undefined) values.y = args.y;
      if (args.scale !== undefined) values.scale = args.scale;
      if (args.opacity !== undefined) values.opacity = args.opacity;
      if (args.rotation !== undefined) values.rotation = args.rotation;

      const updatedClips = project.clips.map((c) =>
        c.id === args.clipId
          ? {
              ...c,
              keyframes: upsertKeyframe(c.keyframes, args.timeMs, values, args.easing),
            }
          : c
      );

      return {
        ok: true,
        message: `Set keyframe at ${args.timeMs}ms on "${target.name}".`,
        updatedProject: {...project, clips: updatedClips, updatedAt: Date.now()},
      };
    }

    return {ok: false, message: `Unsupported tool "${toolName}".`};
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Invalid MCP tool payload.',
    };
  }
}

export const SQLITE_LOCAL_SCHEMA_SQL = `PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 1920,
  height INTEGER NOT NULL DEFAULT 1080,
  fps INTEGER NOT NULL DEFAULT 30,
  duration_ms INTEGER NOT NULL,
  background_color TEXT NOT NULL DEFAULT '#101215',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('background','character','subtitle','overlay','audio')),
  z_index INTEGER NOT NULL,
  muted INTEGER NOT NULL DEFAULT 0,
  solo INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  duration_ms INTEGER
);

CREATE TABLE IF NOT EXISTS clips (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  start_time_ms INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  in_point_ms INTEGER NOT NULL DEFAULT 0,
  out_point_ms INTEGER NOT NULL,
  config_json TEXT NOT NULL
);`;
