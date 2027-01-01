import React, {useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Combine,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Magnet,
  Maximize2,
  Plus,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {AssetRecord, Clip, Project, Track, TrackKind} from '@core/models/studio.model';
import {
  SEQUENCE_DURATION_PRESETS,
  clamp,
  formatSequenceDuration,
  formatShortSeconds,
} from '@core/services/keyframe.service';

interface TimelinePanelProps {
  project: Project;
  assets: AssetRecord[];
  currentTimeMs: number;
  selectedClipId: string | null;
  onSeek: (timeMs: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onUpdateClip: (clipId: string, patch: Partial<Clip>, recordHistory?: boolean) => void;
  onSplitClip: (clipId: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onMergeClip: (clipId: string) => void;
  onCollapsePoses: (clipId: string) => void;
  onToggleTrackFlag: (
    trackId: string,
    flag: 'muted' | 'solo' | 'locked' | 'visible'
  ) => void;
  onMoveTrackOrder: (trackId: string, direction: 'up' | 'down') => void;
  onAddTrack: (kind: TrackKind) => void;
  onExtendDuration: (durationMs: number) => void;
}

const TRACK_HEADER_WIDTH = 196;
const TRACK_HEIGHT = 64;

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  assets,
  currentTimeMs,
  selectedClipId,
  onSeek,
  onSelectClip,
  onUpdateClip,
  onSplitClip,
  onDuplicateClip,
  onDeleteClip,
  onMergeClip,
  onCollapsePoses,
  onToggleTrackFlag,
  onMoveTrackOrder,
  onAddTrack,
  onExtendDuration,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [pxPerSec, setPxPerSec] = useState(90);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1100);
  const [newTrackKind, setNewTrackKind] = useState<TrackKind>('overlay');
  const durationIsPreset = SEQUENCE_DURATION_PRESETS.includes(
    project.durationMs as (typeof SEQUENCE_DURATION_PRESETS)[number]
  );

  const dragStateRef = useRef<{
    mode: 'move' | 'trim-left' | 'trim-right' | 'scrub';
    clipId?: string;
    startClientX: number;
    originStartMs: number;
    originDurationMs: number;
    originInPointMs: number;
    locked: boolean;
  } | null>(null);

  const assetMap = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets]
  );

  const sortedTracks = useMemo(() => {
    const visual = project.tracks
      .filter((t) => t.kind !== 'audio')
      .sort((a, b) => b.zIndex - a.zIndex);
    const audio = project.tracks.filter((t) => t.kind === 'audio');
    return [...visual, ...audio];
  }, [project.tracks]);

  const totalWidthPx = Math.max(
    900,
    Math.ceil((project.durationMs / 1000) * pxPerSec) + 120
  );

  const msToPx = (ms: number) => (ms / 1000) * pxPerSec;
  const pxToMs = (px: number) => Math.max(0, Math.round((px / pxPerSec) * 1000));

  // Virtualized horizontal viewport window for long-form timelines (10m-60m+)
  const visibleWindowStartMs = pxToMs(Math.max(0, scrollLeft - 360));
  const visibleWindowEndMs = pxToMs(scrollLeft + viewportWidth + 360);

  // Ruler tick spacing dynamically adapts to zoom level
  const tickStepMs = useMemo(() => {
    if (pxPerSec >= 120) return 500;
    if (pxPerSec >= 55) return 1000;
    if (pxPerSec >= 20) return 5000;
    if (pxPerSec >= 6) return 15000;
    return 60000;
  }, [pxPerSec]);

  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    const startTick =
      Math.floor(visibleWindowStartMs / tickStepMs) * tickStepMs;
    const endTick = Math.min(project.durationMs, visibleWindowEndMs + tickStepMs);
    for (let t = Math.max(0, startTick); t <= endTick; t += tickStepMs) {
      ticks.push(t);
    }
    return ticks;
  }, [visibleWindowStartMs, visibleWindowEndMs, tickStepMs, project.durationMs]);

  const snapTime = (candidateMs: number, ignoreClipId?: string): number => {
    if (!snapEnabled) return Math.max(0, candidateMs);
    const snapThresholdMs = Math.round((10 / pxPerSec) * 1000);
    const targets = [0, currentTimeMs];
    for (const c of project.clips) {
      if (c.id === ignoreClipId) continue;
      targets.push(c.startTimeMs, c.startTimeMs + c.durationMs);
    }
    for (const target of targets) {
      if (Math.abs(candidateMs - target) <= snapThresholdMs) {
        return target;
      }
    }
    return Math.max(0, candidateMs);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    onSeek(clamp(pxToMs(x), 0, project.durationMs));
    dragStateRef.current = {
      mode: 'scrub',
      startClientX: e.clientX,
      originStartMs: 0,
      originDurationMs: 0,
      originInPointMs: 0,
      locked: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;

    if (drag.mode === 'scrub') {
      const container = scrollContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left + container.scrollLeft - TRACK_HEADER_WIDTH;
      onSeek(clamp(pxToMs(x), 0, project.durationMs));
      return;
    }

    if (drag.locked || !drag.clipId) return;
    const deltaMs = Math.round(((e.clientX - drag.startClientX) / pxPerSec) * 1000);

    if (drag.mode === 'move') {
      const rawStart = Math.max(0, drag.originStartMs + deltaMs);
      const snapped = snapTime(rawStart, drag.clipId);
      onUpdateClip(drag.clipId, {startTimeMs: snapped}, false);
    } else if (drag.mode === 'trim-left') {
      const maxDelta = drag.originDurationMs - 200;
      const clampedDelta = clamp(deltaMs, -drag.originStartMs, maxDelta);
      onUpdateClip(
        drag.clipId,
        {
          startTimeMs: drag.originStartMs + clampedDelta,
          durationMs: drag.originDurationMs - clampedDelta,
          inPointMs: Math.max(0, drag.originInPointMs + clampedDelta),
        },
        false
      );
    } else if (drag.mode === 'trim-right') {
      const nextDuration = Math.max(200, drag.originDurationMs + deltaMs);
      onUpdateClip(drag.clipId, {durationMs: nextDuration}, false);
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const getClipAccent = (kind: Clip['kind']): string => {
    switch (kind) {
      case 'subtitle':
        return '#38BDF8';
      case 'audio':
        return '#10B981';
      case 'html':
        return '#A855F7';
      case 'effect':
        return '#F59E0B';
      default:
        return 'var(--accent-primary)';
    }
  };

  return (
    <section
      aria-label="Multi-track timeline"
      className="flex flex-col h-full min-h-0 border-t"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Timeline Action Toolbar */}
      <div
        className="flex items-center justify-between gap-3 px-3 sm:px-4 py-2 border-b shrink-0 overflow-x-auto flex-wrap"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        {/* Left: Edit Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => selectedClipId && onSplitClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Split selected clip at playhead"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={() => selectedClipId && onDuplicateClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Duplicate selected clip"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Duplicate</span>
          </button>
          <button
            type="button"
            onClick={() => selectedClipId && onDeleteClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Delete selected clip"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Delete</span>
          </button>
          <button
            type="button"
            onClick={() => selectedClipId && onMergeClip(selectedClipId)}
            disabled={!selectedClipId}
            title="Merge selected clip with the next contiguous clip"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Combine className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Merge</span>
          </button>
          <button
            type="button"
            onClick={() => selectedClipId && onCollapsePoses(selectedClipId)}
            disabled={!selectedClipId}
            title="Collapse contiguous pose clips on this track"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Collapse Poses</span>
          </button>
        </div>

        {/* Center: Add Layer + Timeline Length */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center gap-1 p-0.5 rounded border"
            style={{
              backgroundColor: 'var(--bg-well)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <select
              aria-label="New track type"
              value={newTrackKind}
              onChange={(e) => setNewTrackKind(e.target.value as TrackKind)}
              className="bg-transparent px-2 py-1 text-xs outline-none cursor-pointer"
              style={{color: 'var(--text-primary)'}}
            >
              <option value="background">Background</option>
              <option value="character">Character</option>
              <option value="subtitle">Subtitle</option>
              <option value="overlay">Overlay</option>
              <option value="audio">Audio</option>
            </select>
            <button
              type="button"
              onClick={() => onAddTrack(newTrackKind)}
              className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--accent-primary)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Track</span>
            </button>
          </div>

          <select
            aria-label="Sequence duration"
            value={project.durationMs}
            onChange={(e) => onExtendDuration(Number(e.target.value))}
            className="px-2 py-1.5 min-h-11 rounded border text-xs font-mono-tabular outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {!durationIsPreset && (
              <option value={project.durationMs}>
                Length: {formatSequenceDuration(project.durationMs)} (Custom)
              </option>
            )}
            <option value={10000}>Length: 10s</option>
            <option value={30000}>Length: 30s</option>
            <option value={60000}>Length: 1m</option>
            <option value={300000}>Length: 5m</option>
            <option value={1800000}>Length: 30m (Long-Form)</option>
          </select>
        </div>

        {/* Right: Snap & Zoom */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            title="Toggle magnetic snapping"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: snapEnabled ? 'var(--bg-well)' : 'var(--bg-canvas)',
              borderColor: snapEnabled
                ? 'var(--accent-secondary)'
                : 'var(--border-hairline)',
              color: snapEnabled ? 'var(--accent-secondary)' : 'var(--text-muted)',
            }}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.max(4, Math.round(z * 0.75)))}
              aria-label="Zoom out timeline"
              className="p-1.5 rounded border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={4}
              max={200}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              aria-label="Timeline zoom"
              className="w-20 accent-[#FF6B35] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.min(200, Math.round(z * 1.3)))}
              aria-label="Zoom in timeline"
              className="p-1.5 rounded border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const usable = Math.max(240, viewportWidth - TRACK_HEADER_WIDTH - 48);
                const next = Math.max(4, Math.min(200, usable / Math.max(1, project.durationMs / 1000)));
                setPxPerSec(Math.round(next));
              }}
              title="Fit sequence in view"
              aria-label="Fit sequence"
              className="flex items-center gap-1 px-2 py-1.5 min-h-11 rounded border text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fit Sequence</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Virtualized Track Grid */}
      <div
        ref={(el) => {
          scrollContainerRef.current = el;
          if (el && el.clientWidth !== viewportWidth) {
            setViewportWidth(el.clientWidth);
          }
        }}
        onScroll={(e) => {
          setScrollLeft(e.currentTarget.scrollLeft);
          setViewportWidth(e.currentTarget.clientWidth);
        }}
        className="flex-1 overflow-auto relative min-h-0"
        style={{backgroundColor: 'var(--bg-well)'}}
      >
        <div
          style={{
            width: `${TRACK_HEADER_WIDTH + totalWidthPx}px`,
            minHeight: '100%',
          }}
          className="relative flex flex-col"
        >
          {/* Sticky Ruler Row */}
          <div
            className="sticky top-0 z-20 flex border-b"
            style={{
              height: '28px',
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div
              className="sticky left-0 z-30 flex items-center justify-between px-3 border-r text-[11px] font-mono-tabular shrink-0"
              style={{
                width: `${TRACK_HEADER_WIDTH}px`,
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              <span>Tracks ({sortedTracks.length})</span>
              <span>z-order</span>
            </div>

            <div
              className="relative flex-1 cursor-ew-resize select-none"
              style={{width: `${totalWidthPx}px`}}
              onPointerDown={handleRulerPointerDown}
            >
              {rulerTicks.map((tMs) => (
                <div
                  key={tMs}
                  className="absolute top-0 bottom-0 border-l flex items-end pb-1 pl-1 text-[10px] font-mono-tabular pointer-events-none"
                  style={{
                    left: `${msToPx(tMs)}px`,
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {formatShortSeconds(tMs)}
                </div>
              ))}
            </div>
          </div>

          {/* Tracks & Virtualized Clips */}
          <div className="relative flex flex-col">
            {sortedTracks.map((track) => {
              const visibleClips = project.clips.filter(
                (c) =>
                  c.trackId === track.id &&
                  c.startTimeMs + c.durationMs >= visibleWindowStartMs &&
                  c.startTimeMs <= visibleWindowEndMs
              );

              return (
                <div
                  key={track.id}
                  className="flex border-b"
                  style={{
                    height: `${TRACK_HEIGHT}px`,
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {/* Sticky Track Header */}
                  <div
                    className="sticky left-0 z-10 flex flex-col justify-center gap-1 px-3 border-r shrink-0"
                    style={{
                      width: `${TRACK_HEADER_WIDTH}px`,
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-xs font-medium truncate"
                        style={{color: 'var(--text-primary)'}}
                        title={track.name}
                      >
                        {track.name}
                      </span>
                      <span
                        className="text-[10px] font-mono-tabular shrink-0"
                        style={{color: 'var(--text-muted)'}}
                      >
                        {track.kind === 'audio' ? 'AUD' : `Z${track.zIndex}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        {track.kind !== 'audio' && (
                          <button
                            type="button"
                            onClick={() => onToggleTrackFlag(track.id, 'visible')}
                            title="Toggle track visibility"
                            aria-label={`Toggle visibility for ${track.name}`}
                            className="p-1 rounded cursor-pointer hover:opacity-80"
                            style={{
                              color: track.visible
                                ? 'var(--text-secondary)'
                                : 'var(--accent-primary)',
                            }}
                          >
                            {track.visible ? (
                              <Eye className="w-3 h-3" />
                            ) : (
                              <EyeOff className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleTrackFlag(track.id, 'muted')}
                          title="Mute track"
                          aria-label={`Mute ${track.name}`}
                          className="p-1 rounded cursor-pointer hover:opacity-80"
                          style={{
                            color: track.muted
                              ? 'var(--accent-primary)'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {track.muted ? (
                            <VolumeX className="w-3 h-3" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleTrackFlag(track.id, 'solo')}
                          title="Solo track"
                          aria-label={`Solo ${track.name}`}
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer"
                          style={{
                            backgroundColor: track.solo
                              ? 'var(--accent-secondary)'
                              : 'transparent',
                            color: track.solo ? '#141619' : 'var(--text-muted)',
                          }}
                        >
                          S
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleTrackFlag(track.id, 'locked')}
                          title="Lock track"
                          aria-label={`Lock ${track.name}`}
                          className="p-1 rounded cursor-pointer hover:opacity-80"
                          style={{
                            color: track.locked
                              ? 'var(--accent-primary)'
                              : 'var(--text-muted)',
                          }}
                        >
                          {track.locked ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                        </button>
                      </div>

                      {track.kind !== 'audio' && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onMoveTrackOrder(track.id, 'up')}
                            title="Move layer up"
                            aria-label={`Move ${track.name} up`}
                            className="p-0.5 rounded cursor-pointer"
                            style={{color: 'var(--text-muted)'}}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveTrackOrder(track.id, 'down')}
                            title="Move layer down"
                            aria-label={`Move ${track.name} down`}
                            className="p-0.5 rounded cursor-pointer"
                            style={{color: 'var(--text-muted)'}}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Track Clip Lane */}
                  <div
                    className="relative flex-1"
                    style={{
                      width: `${totalWidthPx}px`,
                      backgroundColor: 'var(--bg-well)',
                      opacity: track.visible ? 1 : 0.45,
                    }}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) onSelectClip(null);
                    }}
                  >
                    {visibleClips.map((clip) => {
                      const leftPx = msToPx(clip.startTimeMs);
                      const widthPx = Math.max(24, msToPx(clip.durationMs));
                      const isSelected = clip.id === selectedClipId;
                      const accent = getClipAccent(clip.kind);
                      const asset = clip.assetId ? assetMap.get(clip.assetId) : undefined;

                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                            dragStateRef.current = {
                              mode: 'move',
                              clipId: clip.id,
                              startClientX: e.clientX,
                              originStartMs: clip.startTimeMs,
                              originDurationMs: clip.durationMs,
                              originInPointMs: clip.inPointMs,
                              locked: track.locked,
                            };
                          }}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            top: '6px',
                            bottom: '6px',
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: isSelected
                              ? 'var(--accent-primary)'
                              : 'var(--border-strong)',
                            boxShadow: isSelected
                              ? '0 0 0 1px var(--accent-primary)'
                              : undefined,
                          }}
                          className="absolute rounded border select-none overflow-hidden cursor-grab active:cursor-grabbing flex flex-col justify-between"
                        >
                          {/* Top color stripe */}
                          <div
                            style={{
                              height: '3px',
                              backgroundColor: accent,
                            }}
                            className="w-full shrink-0"
                          />

                          {/* Waveform background for audio clips */}
                          {clip.kind === 'audio' && asset?.waveformPeaks && (
                            <div className="absolute inset-x-1 bottom-1 top-3 flex items-end gap-[1px] pointer-events-none opacity-45">
                              {asset.waveformPeaks.map((peak, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    height: `${Math.round(peak * 100)}%`,
                                    backgroundColor: accent,
                                  }}
                                  className="flex-1 min-w-[1px] rounded-t-[1px]"
                                />
                              ))}
                            </div>
                          )}

                          {/* Clip label */}
                          <div
                            className="relative z-10 px-2 py-0.5 flex items-start justify-between gap-1 pointer-events-none"
                            title={clip.subtitle ? clip.subtitle.text : clip.name}
                          >
                            <span
                              className="text-[11px] font-medium leading-tight line-clamp-2"
                              style={{color: asset?.missing ? 'var(--accent-primary)' : 'var(--text-primary)'}}
                            >
                              {asset?.missing
                                ? `Missing Asset · ${clip.name}`
                                : clip.kind === 'effect'
                                  ? `FX · ${clip.name}`
                                  : clip.subtitle
                                    ? clip.subtitle.text
                                    : clip.name}
                            </span>
                            <span
                              className="text-[10px] font-mono-tabular shrink-0"
                              style={{color: 'var(--text-muted)'}}
                            >
                              {(clip.durationMs / 1000).toFixed(1)}s
                              {clip.loopToSequenceEnd ? ' ∞' : ''}
                            </span>
                          </div>

                          {/* Keyframe diamonds */}
                          <div className="relative z-10 h-3 w-full pointer-events-none">
                            {clip.keyframes.map((kf) => {
                              const kfLeftPct = clamp(
                                (kf.timeMs / Math.max(1, clip.durationMs)) * 100,
                                2,
                                98
                              );
                              return (
                                <button
                                  key={kf.id}
                                  type="button"
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    onSelectClip(clip.id);
                                    onSeek(clip.startTimeMs + kf.timeMs);
                                  }}
                                  title={`Keyframe @ ${kf.timeMs}ms (${kf.easing})`}
                                  style={{
                                    left: `${kfLeftPct}%`,
                                    backgroundColor: 'var(--accent-secondary)',
                                    borderColor: 'var(--bg-canvas)',
                                  }}
                                  className="pointer-events-auto absolute bottom-0.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border cursor-pointer"
                                />
                              );
                            })}
                          </div>

                          {/* Left trim handle */}
                          {!track.locked && (
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                dragStateRef.current = {
                                  mode: 'trim-left',
                                  clipId: clip.id,
                                  startClientX: e.clientX,
                                  originStartMs: clip.startTimeMs,
                                  originDurationMs: clip.durationMs,
                                  originInPointMs: clip.inPointMs,
                                  locked: track.locked,
                                };
                              }}
                              className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#FF6B35]/40 z-20"
                            />
                          )}

                          {/* Right trim handle */}
                          {!track.locked && (
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                dragStateRef.current = {
                                  mode: 'trim-right',
                                  clipId: clip.id,
                                  startClientX: e.clientX,
                                  originStartMs: clip.startTimeMs,
                                  originDurationMs: clip.durationMs,
                                  originInPointMs: clip.inPointMs,
                                  locked: track.locked,
                                };
                              }}
                              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#FF6B35]/40 z-20"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Playhead Needle spanning all tracks */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30"
              style={{
                left: `${TRACK_HEADER_WIDTH + msToPx(currentTimeMs)}px`,
                width: '2px',
                backgroundColor: 'var(--accent-primary)',
              }}
            >
              <div
                style={{backgroundColor: 'var(--accent-primary)'}}
                className="w-3 h-3 -translate-x-[5px] -translate-y-1 rotate-45"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
