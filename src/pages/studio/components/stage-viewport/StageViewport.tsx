import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Frame,
  Moon,
  Pause,
  Play,
  Redo2,
  Repeat,
  SkipBack,
  Sun,
  Undo2,
} from 'lucide-react';
import type {AssetRecord, Clip, Project, ThemeMode} from '@core/models/studio.model';
import {nameplateBox} from '@core/services/framing.service';
import {formatTimecode, interpolateClipState} from '@core/services/keyframe.service';
import {resolveClipAssetId} from '@core/services/pose.service';
import {sanitizeHtmlOverlay} from '@core/services/security.service';
import {disposeForgeRenderer, projectHasThreeDEffect} from '@core/effects/forge/emblem-3d';
import {StageEffectLayer} from './StageEffectLayer';

interface StageViewportProps {
  project: Project;
  assets: AssetRecord[];
  currentTimeMs: number;
  isPlaying: boolean;
  isLooping: boolean;
  selectedClipId: string | null;
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onSeek: (timeMs: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onDragClipPosition: (clipId: string, x: number, y: number) => void;
  onToggleTheme: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export const StageViewport: React.FC<StageViewportProps> = ({
  project,
  assets,
  currentTimeMs,
  isPlaying,
  isLooping,
  selectedClipId,
  theme,
  canUndo,
  canRedo,
  onTogglePlay,
  onToggleLoop,
  onSeek,
  onSelectClip,
  onDragClipPosition,
  onToggleTheme,
  onUndo,
  onRedo,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [stageScale, setStageScale] = useState(0.42);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const dragRef = useRef<{
    clipId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  // Measure available stage container to scale 1920x1080 proportionally without clipping
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(200, rect.width - 24);
      const availH = Math.max(140, rect.height - 20);
      const next = Math.min(availW / project.width, availH / project.height, 1);
      setStageScale(next);
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [project.width, project.height]);

  useEffect(() => {
    if (!projectHasThreeDEffect(project.clips)) {
      disposeForgeRenderer();
    }
  }, [project.clips]);

  useEffect(() => {
    return () => {
      disposeForgeRenderer();
    };
  }, []);

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const trackMap = useMemo(
    () => new Map(project.tracks.map((t) => [t.id, t])),
    [project.tracks]
  );

  const activeVisualClips = useMemo(
    () =>
      project.clips
        .filter((clip) => {
          if (clip.kind === 'audio') return false;
          const track = trackMap.get(clip.trackId);
          if (!track || !track.visible) return false;
          return (
            currentTimeMs >= clip.startTimeMs &&
            currentTimeMs < clip.startTimeMs + clip.durationMs
          );
        })
        .sort((a, b) => {
          const za = trackMap.get(a.trackId)?.zIndex ?? 0;
          const zb = trackMap.get(b.trackId)?.zIndex ?? 0;
          return za - zb;
        }),
    [project.clips, trackMap, currentTimeMs]
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startClientX) / stageScale;
    const dy = (e.clientY - dragRef.current.startClientY) / stageScale;
    onDragClipPosition(
      dragRef.current.clipId,
      Math.round(dragRef.current.originX + dx),
      Math.round(dragRef.current.originY + dy)
    );
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const frameStepMs = Math.round(1000 / Math.max(1, project.fps));
  const selectedClip = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedTransform = selectedClip
    ? interpolateClipState(selectedClip, currentTimeMs)
    : null;

  return (
    <section
      aria-label="Interactive stage viewport"
      className="flex flex-col h-full min-h-0"
      style={{backgroundColor: 'var(--bg-well)'}}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Workspace Utility Toolbar */}
      <div
        className="flex items-center justify-between gap-3 px-4 py-2 border-b shrink-0 overflow-x-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="text-xs font-medium truncate max-w-[240px]"
            style={{color: 'var(--text-primary)'}}
            title={project.name}
          >
            {project.name}
          </span>
          <span
            className="hidden sm:inline text-xs font-mono-tabular whitespace-nowrap shrink-0"
            style={{color: 'var(--text-muted)'}}
          >
            {project.width}×{project.height} · {project.fps} fps
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
            aria-label="Undo"
            className="p-1.5 min-h-11 min-w-11 rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
            aria-label="Redo"
            className="p-1.5 min-h-11 min-w-11 rounded border cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSafeZones((v) => !v)}
            title="Toggle action & title safe guides"
            aria-label="Toggle safe guides"
            className="flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-11 min-w-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: showSafeZones ? 'var(--bg-well)' : 'var(--bg-canvas)',
              borderColor: showSafeZones
                ? 'var(--accent-secondary)'
                : 'var(--border-hairline)',
              color: showSafeZones ? 'var(--accent-secondary)' : 'var(--text-secondary)',
            }}
          >
            <Frame className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Guides</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={
              theme === 'dark'
                ? 'Switch to Daylight DORFic'
                : 'Switch to Studio Nocturne'
            }
            aria-label="Toggle Light or Dark theme"
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-11 min-w-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
            ) : (
              <Moon className="w-3.5 h-3.5" style={{color: 'var(--accent-secondary)'}} />
            )}
            <span className="hidden sm:inline">
              {theme === 'dark' ? 'Daylight' : 'Nocturne'}
            </span>
          </button>
        </div>
      </div>

      {/* Stage Canvas Well */}
      <div
        ref={containerRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelectClip(null);
        }}
        className="flex-1 flex items-center justify-center p-3 overflow-hidden min-h-0 relative"
      >
        <div
          style={{
            width: `${Math.round(project.width * stageScale)}px`,
            height: `${Math.round(project.height * stageScale)}px`,
          }}
          className="relative overflow-hidden border shadow-sm shrink-0"
          aria-label="Composition canvas"
        >
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) onSelectClip(null);
            }}
            style={{
              width: `${project.width}px`,
              height: `${project.height}px`,
              transform: `scale(${stageScale})`,
              transformOrigin: 'top left',
              backgroundColor: project.transparentStage
                ? 'transparent'
                : project.backgroundColor,
              backgroundImage: project.transparentStage
                ? 'linear-gradient(45deg, #252932 25%, transparent 25%), linear-gradient(-45deg, #252932 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #252932 75%), linear-gradient(-45deg, transparent 75%, #252932 75%)'
                : undefined,
              backgroundSize: project.transparentStage ? '40px 40px' : undefined,
              backgroundPosition: project.transparentStage
                ? '0 0, 0 20px, 20px -20px, -20px 0'
                : undefined,
            }}
            className="relative overflow-hidden select-none"
          >
            {activeVisualClips.map((clip) => {
              const st = interpolateClipState(clip, currentTimeMs);
              const track = trackMap.get(clip.trackId);
              const resolvedAssetId = resolveClipAssetId(clip, currentTimeMs);
              const asset = resolvedAssetId ? assetMap.get(resolvedAssetId) : undefined;
              const isSelected = clip.id === selectedClipId;
              const filterCss = [
                st.blur > 0.1 ? `blur(${st.blur.toFixed(1)}px)` : '',
                Math.abs(st.brightness - 1) > 0.01
                  ? `brightness(${st.brightness.toFixed(2)})`
                  : '',
                Math.abs(st.contrast - 1) > 0.01
                  ? `contrast(${st.contrast.toFixed(2)})`
                  : '',
                Math.abs(st.saturate - 1) > 0.01
                  ? `saturate(${st.saturate.toFixed(2)})`
                  : '',
              ]
                .filter(Boolean)
                .join(' ');

              const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
                e.stopPropagation();
                onSelectClip(clip.id);
                if (track?.locked) return;
                dragRef.current = {
                  clipId: clip.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  originX: clip.baseTransform.x,
                  originY: clip.baseTransform.y,
                };
              };

              return (
                <div
                  key={clip.id}
                  onPointerDown={startDrag}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: `translate(-50%, -50%) translate(${st.x}px, ${st.y}px) rotate(${st.rotation}deg) scale(${st.scale})`,
                    opacity: st.opacity,
                    filter: filterCss || undefined,
                    mixBlendMode: clip.blendMode,
                    cursor: track?.locked ? 'default' : 'move',
                    outline: isSelected ? '3px solid #FF6B35' : 'none',
                    outlineOffset: '4px',
                  }}
                >
                  {clip.kind === 'subtitle' && clip.subtitle && (
                    <div
                      style={{
                        width: `${Math.round(project.width * 0.86)}px`,
                        fontFamily: `"${clip.subtitle.fontFamily}", "Plus Jakarta Sans", sans-serif`,
                        fontSize: `${clip.subtitle.fontSize}px`,
                        fontWeight: clip.subtitle.fontWeight,
                        color: clip.subtitle.color,
                        textAlign: clip.subtitle.textAlign,
                        letterSpacing: `${clip.subtitle.letterSpacing}px`,
                        lineHeight: clip.subtitle.lineHeight,
                        backgroundColor: clip.subtitle.backgroundColor,
                        padding:
                          clip.subtitle.backgroundColor !== 'transparent'
                            ? '14px 24px'
                            : '0px',
                        borderRadius: '12px',
                        whiteSpace: 'pre-wrap',
                        paintOrder: 'stroke fill',
                        WebkitTextStroke:
                          clip.subtitle.strokeWidth > 0
                            ? `${clip.subtitle.strokeWidth * 2}px ${clip.subtitle.strokeColor}`
                            : undefined,
                        textShadow:
                          clip.subtitle.shadowBlur > 0 ||
                          clip.subtitle.shadowOffsetY !== 0
                            ? `0px ${clip.subtitle.shadowOffsetY}px ${clip.subtitle.shadowBlur}px ${clip.subtitle.shadowColor}`
                            : undefined,
                      }}
                    >
                      {clip.subtitle.text}
                    </div>
                  )}

                  {clip.kind === 'html' && (
                    <div
                      style={{
                        minWidth: '420px',
                        maxWidth: `${Math.round(project.width * 0.8)}px`,
                        textAlign: 'center',
                        color: '#F4F3EF',
                        fontSize: '44px',
                        fontWeight: 700,
                        fontFamily: 'Plus Jakarta Sans, sans-serif',
                        textShadow: '0 4px 16px rgba(0,0,0,0.75)',
                      }}
                      dangerouslySetInnerHTML={{
                        __html: sanitizeHtmlOverlay(clip.htmlContent || ''),
                      }}
                    />
                  )}

                  {(clip.kind === 'image' || clip.kind === 'gif' || clip.kind === 'video') &&
                    asset?.missing && (
                      <div
                        className="flex items-center justify-center px-6 py-4 rounded border text-sm font-semibold"
                        style={{
                          minWidth: '240px',
                          minHeight: '80px',
                          borderColor: '#FF6B35',
                          color: '#FF6B35',
                          backgroundColor: 'rgba(16,18,22,0.72)',
                        }}
                      >
                        Missing Asset
                      </div>
                    )}

                  {(clip.kind === 'image' || clip.kind === 'gif') && asset?.srcUrl && !asset.missing && (
                    <img
                      src={asset.srcUrl}
                      alt={clip.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      style={{
                        width:
                          track?.kind === 'background'
                            ? `${project.width}px`
                            : asset.width
                              ? `${asset.width}px`
                              : 'auto',
                        height:
                          track?.kind === 'background'
                            ? `${project.height}px`
                            : asset.height
                              ? `${asset.height}px`
                              : 'auto',
                        maxWidth:
                          track?.kind === 'background'
                            ? 'none'
                            : `${Math.round(project.width * 0.85)}px`,
                        maxHeight:
                          track?.kind === 'background'
                            ? 'none'
                            : `${Math.round(project.height * 0.85)}px`,
                        objectFit:
                          track?.kind === 'background' ? 'cover' : 'contain',
                        display: 'block',
                      }}
                    />
                  )}

                  {clip.kind === 'video' && asset?.srcUrl && !asset.missing && (
                    <StageVideoLayer
                      srcUrl={asset.srcUrl}
                      clip={clip}
                      currentTimeMs={currentTimeMs}
                      isPlaying={isPlaying}
                      width={project.width}
                      height={project.height}
                    />
                  )}

                  {clip.kind === 'effect' && (
                    <StageEffectLayer
                      clip={clip}
                      assets={assets}
                      currentTimeMs={currentTimeMs}
                      width={project.width}
                      height={project.height}
                    />
                  )}
                </div>
              );
            })}

            {activeVisualClips.map((clip) => {
              if (!clip.nameplate?.enabled || !clip.nameplate.title) return null;
              const box = nameplateBox(project, clip.nameplate);
              return (
                <div
                  key={`${clip.id}_nameplate`}
                  className="absolute pointer-events-none"
                  style={{
                    left: `${box.x}px`,
                    top: `${box.y}px`,
                    width: `${box.width}px`,
                    minHeight: `${box.height}px`,
                    backgroundColor: 'rgba(16, 18, 22, 0.82)',
                    color: '#F4F3EF',
                    padding: '12px 16px 12px 20px',
                    borderLeft: '6px solid #FF6B35',
                    borderRadius: '10px',
                  }}
                >
                  <div style={{fontWeight: 700, fontSize: '28px'}}>{clip.nameplate.title}</div>
                  <div style={{fontSize: '18px', color: '#C8CCD4'}}>{clip.nameplate.role}</div>
                </div>
              );
            })}

            {/* Safe Action & Title Guides */}
            {showSafeZones && (
              <div className="pointer-events-none absolute inset-0">
                <div
                  className="absolute border border-dashed"
                  style={{
                    inset: '5%',
                    borderColor: 'rgba(56, 189, 248, 0.65)',
                  }}
                />
                <div
                  className="absolute border border-dashed"
                  style={{
                    inset: '10%',
                    borderColor: 'rgba(255, 107, 53, 0.7)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Selected Clip Coordinate Readout */}
        {selectedClip && selectedTransform && (
          <div
            className="absolute bottom-3 left-3 px-2.5 py-1 rounded border text-[11px] font-mono-tabular pointer-events-none"
            style={{
              backgroundColor: 'var(--bg-surface-elevated)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {selectedClip.name} · x:{Math.round(selectedTransform.x)} y:
            {Math.round(selectedTransform.y)} · {(selectedTransform.scale * 100).toFixed(0)}%
          </div>
        )}
      </div>

      {/* Transport & Timecode Bar */}
      <div
        className="flex flex-col gap-2 px-3 py-2 border-t shrink-0 lg:flex-row lg:items-center lg:justify-between lg:gap-3 sm:px-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Tabular Timecode */}
        <div className="flex items-center justify-center gap-2 font-mono-tabular text-[11px] sm:text-xs shrink-0 lg:justify-start">
          <span style={{color: 'var(--accent-primary)', fontWeight: 600}}>
            {formatTimecode(currentTimeMs, project.fps)}
          </span>
          <span style={{color: 'var(--text-muted)'}}>/</span>
          <span style={{color: 'var(--text-secondary)'}}>
            {formatTimecode(project.durationMs, project.fps)}
          </span>
        </div>

        <div className="flex items-center justify-center gap-2 lg:contents">
        {/* Playback Controls */}
        <div className="flex items-center justify-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            aria-label="Jump to start"
            className="p-2 min-h-11 min-w-11 rounded border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTimeMs - frameStepMs))}
            title="Step back 1 frame"
            aria-label="Step back 1 frame"
            className="p-2 min-h-11 min-w-11 rounded border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex items-center gap-1.5 px-4 py-2 min-h-11 rounded text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            style={{backgroundColor: 'var(--accent-primary)'}}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span className="hidden lg:inline">{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onSeek(Math.min(project.durationMs, currentTimeMs + frameStepMs))
            }
            title="Step forward 1 frame"
            aria-label="Step forward 1 frame"
            className="p-2 min-h-11 min-w-11 rounded border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Loop & Frame Index */}
        <div className="flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLoop}
            title="Toggle loop playback"
            aria-label="Toggle loop playback"
            className="flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-11 min-w-11 rounded border text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: isLooping ? 'var(--bg-well)' : 'var(--bg-canvas)',
              borderColor: isLooping
                ? 'var(--accent-primary)'
                : 'var(--border-hairline)',
              color: isLooping ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Loop</span>
          </button>
          <span
            className="hidden lg:inline text-xs font-mono-tabular"
            style={{color: 'var(--text-muted)'}}
          >
            F{Math.floor((currentTimeMs / 1000) * project.fps)}
          </span>
        </div>
        </div>
      </div>
    </section>
  );
};

interface StageVideoLayerProps {
  srcUrl: string;
  clip: Clip;
  currentTimeMs: number;
  isPlaying: boolean;
  width: number;
  height: number;
}

const StageVideoLayer: React.FC<StageVideoLayerProps> = ({
  srcUrl,
  clip,
  currentTimeMs,
  isPlaying,
  width,
  height,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const targetSec = Math.max(
      0,
      (currentTimeMs - clip.startTimeMs + clip.inPointMs) / 1000
    );
    if (isPlaying) {
      if (Math.abs(v.currentTime - targetSec) > 0.25) {
        v.currentTime = targetSec;
      }
      if (v.paused) {
        void v.play().catch(() => undefined);
      }
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - targetSec) > 0.03) {
        v.currentTime = targetSec;
      }
    }
  }, [currentTimeMs, isPlaying, clip.startTimeMs, clip.inPointMs]);

  return (
    <video
      ref={videoRef}
      src={srcUrl}
      muted
      playsInline
      style={{
        maxWidth: `${Math.round(width * 0.9)}px`,
        maxHeight: `${Math.round(height * 0.9)}px`,
        display: 'block',
      }}
    />
  );
};
