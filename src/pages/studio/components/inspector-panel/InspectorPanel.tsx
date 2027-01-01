import React, {useState} from 'react';
import {Diamond, Plus, Sparkles, Trash2} from 'lucide-react';
import type {
  AssetRecord,
  BlendModeKind,
  Clip,
  CssAnimationPreset,
  EasingKind,
  FramingPreset,
  Project,
  SubtitleStyle,
} from '@core/models/studio.model';
import type {EffectParamValue} from '@core/models/effect.model';
import {
  defaultEffectSpec,
  effectNeedsSource,
  effectParamFields,
  effectSupportsTransparency,
} from '@core/effects/effect-registry';
import {computeFramingTransform, defaultNameplate, FRAMING_PRESET_LABELS} from '@core/services/framing.service';
import {interpolateClipState, upsertKeyframe} from '@core/services/keyframe.service';

import type {ActiveModalKind} from '../top-toolbar/TopBar';

interface InspectorPanelProps {
  project: Project;
  assets: AssetRecord[];
  selectedClip: Clip | null;
  currentTimeMs: number;
  onUpdateProject: (patch: Partial<Project>) => void;
  onUpdateClip: (clipId: string, patch: Partial<Clip>, recordHistory?: boolean) => void;
  onOpenModal?: (modal: ActiveModalKind) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  assets,
  selectedClip,
  currentTimeMs,
  onUpdateProject,
  onUpdateClip,
  onOpenModal,
}) => {
  const [kfEasing, setKfEasing] = useState<EasingKind>('easeOut');
  const loadedFonts = assets.filter((a) => a.kind === 'font' && a.fontFamily);

  if (!selectedClip) {
    return (
      <aside
        aria-label="Project properties inspector"
        className="flex flex-col h-full min-h-0 border-l overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div
          className="px-4 py-3 border-b shrink-0"
          style={{borderColor: 'var(--border-hairline)'}}
        >
          <h2
            className="font-display text-xs font-semibold tracking-wide"
            style={{color: 'var(--text-primary)'}}
          >
            Composition Settings
          </h2>
        </div>

        <div className="p-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="proj-name"
              className="text-xs font-medium"
              style={{color: 'var(--text-secondary)'}}
            >
              Project Title
            </label>
            <input
              id="proj-name"
              type="text"
              value={project.name}
              onChange={(e) => onUpdateProject({name: e.target.value})}
              className="px-2.5 py-2 rounded border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="proj-res"
                className="text-xs font-medium"
                style={{color: 'var(--text-secondary)'}}
              >
                Canvas Size
              </label>
              <select
                id="proj-res"
                value={`${project.width}x${project.height}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  onUpdateProject({width: w, height: h});
                }}
                className="px-2 py-2 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="1920x1080">1920×1080 (16:9)</option>
                <option value="1280x720">1280×720 (HD)</option>
                <option value="1080x1920">1080×1920 (9:16)</option>
                <option value="1080x1080">1080×1080 (1:1)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="proj-fps"
                className="text-xs font-medium"
                style={{color: 'var(--text-secondary)'}}
              >
                Frame Rate
              </label>
              <select
                id="proj-fps"
                value={project.fps}
                onChange={(e) => onUpdateProject({fps: Number(e.target.value)})}
                className="px-2 py-2 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value={24}>24 fps (Anime)</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 py-2 border-t border-b" style={{borderColor: 'var(--border-hairline)'}}>
            <span className="text-xs font-medium" style={{color: 'var(--text-secondary)'}}>
              Transparent Stage (WebM Alpha)
            </span>
            <input
              type="checkbox"
              checked={project.transparentStage}
              onChange={(e) => onUpdateProject({transparentStage: e.target.checked})}
              aria-label="Transparent Stage"
              className="accent-[#FF6B35] w-4 h-4 cursor-pointer"
            />
          </div>

          <p className="text-xs leading-relaxed" style={{color: 'var(--text-muted)'}}>
            Select any clip on the stage or timeline to edit transform coordinates, CSS animation presets, keyframe curves, or anime subtitle typography.
          </p>

          {onOpenModal && (
            <div
              className="flex flex-col gap-2 pt-3 border-t"
              style={{borderColor: 'var(--border-hairline)'}}
            >
              <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
                Studio Tools
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenModal('subtitles')}
                  className="px-2 py-1.5 rounded border text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Batch SRT
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal('bundle')}
                  className="px-2 py-1.5 rounded border text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal('mcp')}
                  className="px-2 py-1.5 rounded border text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  MCP
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }

  const currentTransform = interpolateClipState(selectedClip, currentTimeMs);
  const localTimeMs = Math.max(
    0,
    Math.round(currentTimeMs - selectedClip.startTimeMs)
  );
  const isPlayheadInsideClip =
    currentTimeMs >= selectedClip.startTimeMs &&
    currentTimeMs <= selectedClip.startTimeMs + selectedClip.durationMs;

  const updateBaseTransform = (
    prop: keyof Clip['baseTransform'],
    val: number
  ) => {
    onUpdateClip(selectedClip.id, {
      baseTransform: {...selectedClip.baseTransform, [prop]: val},
    });
  };

  const updateSubtitle = (patch: Partial<SubtitleStyle>) => {
    if (!selectedClip.subtitle) return;
    onUpdateClip(selectedClip.id, {
      subtitle: {...selectedClip.subtitle, ...patch},
    });
  };

  const addKeyframeAtPlayhead = () => {
    const targetMs = isPlayheadInsideClip ? localTimeMs : 0;
    const values =
      selectedClip.kind === 'audio'
        ? {volume: currentTransform.volume}
        : {
            x: Math.round(currentTransform.x),
            y: Math.round(currentTransform.y),
            scale: Number(currentTransform.scale.toFixed(2)),
            rotation: Math.round(currentTransform.rotation),
            opacity: Number(currentTransform.opacity.toFixed(2)),
          };
    const nextKeyframes = upsertKeyframe(
      selectedClip.keyframes,
      targetMs,
      values,
      kfEasing
    );
    onUpdateClip(selectedClip.id, {keyframes: nextKeyframes});
  };

  const deleteKeyframe = (kfId: string) => {
    onUpdateClip(selectedClip.id, {
      keyframes: selectedClip.keyframes.filter((k) => k.id !== kfId),
    });
  };

  return (
    <aside
      aria-label="Clip property and keyframe inspector"
      className="flex flex-col h-full min-h-0 border-l overflow-y-auto"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        <h2
          className="font-display text-xs font-semibold truncate"
          style={{color: 'var(--text-primary)'}}
          title={selectedClip.name}
        >
          {selectedClip.name}
        </h2>
        <span
          className="text-[11px] font-mono-tabular uppercase shrink-0"
          style={{color: 'var(--accent-primary)'}}
        >
          {selectedClip.kind}
        </span>
      </div>

      <div className="p-4 flex flex-col gap-5">
        {/* Timing */}
        <div className="flex flex-col gap-2">
          <span
            className="text-xs font-semibold"
            style={{color: 'var(--text-primary)'}}
          >
            Timing
          </span>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
              <span>Start (ms)</span>
              <input
                type="number"
                step={100}
                min={0}
                value={selectedClip.startTimeMs}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    startTimeMs: Math.max(0, Number(e.target.value)),
                  })
                }
                className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
              <span>Duration (ms)</span>
              <input
                type="number"
                step={100}
                min={200}
                value={selectedClip.durationMs}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    durationMs: Math.max(200, Number(e.target.value)),
                  })
                }
                className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          </div>
          {selectedClip.kind === 'effect' && (
            <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
              <span>In Point (ms)</span>
              <input
                type="number"
                min={0}
                step={40}
                value={selectedClip.inPointMs}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    inPointMs: Math.max(0, Number(e.target.value)),
                  })
                }
                className="px-2 py-1.5 min-h-11 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          )}
        </div>

        {selectedClip.kind === 'effect' && selectedClip.effect && (
          <div
            className="flex flex-col gap-2.5 pt-3 border-t"
            style={{borderColor: 'var(--border-hairline)'}}
          >
            <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
              Effect Parameters
            </span>
            {effectParamFields(selectedClip.effect.effect).map((field) => {
              const value = selectedClip.effect?.params[field.key];
              const updateParam = (next: EffectParamValue) => {
                onUpdateClip(selectedClip.id, {
                  effect: {
                    ...selectedClip.effect!,
                    params: {...selectedClip.effect!.params, [field.key]: next},
                  },
                });
              };
              if (field.control === 'select') {
                return (
                  <label key={field.key} className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                    <span>{field.label}</span>
                    <select
                      value={String(value ?? '')}
                      onChange={(e) => updateParam(e.target.value)}
                      className="px-2 py-1.5 min-h-11 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {field.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }
              if (field.control === 'color') {
                return (
                  <label key={field.key} className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                    <span>{field.label}</span>
                    <input
                      type="color"
                      value={typeof value === 'string' ? value : '#F4F3EF'}
                      onChange={(e) => updateParam(e.target.value)}
                      className="h-11 w-full rounded border cursor-pointer"
                      style={{borderColor: 'var(--border-hairline)'}}
                    />
                  </label>
                );
              }
              if (field.control === 'boolean') {
                return (
                  <label
                    key={field.key}
                    className="flex items-center justify-between gap-3 text-xs cursor-pointer min-h-11"
                    style={{color: 'var(--text-muted)'}}
                  >
                    <span>{field.label}</span>
                    <input
                      type="checkbox"
                      checked={
                        typeof value === 'boolean'
                          ? value
                          : Boolean(defaultEffectSpec(selectedClip.effect!.effect).params[field.key])
                      }
                      onChange={(e) => updateParam(e.target.checked)}
                      className="accent-[#FF6B35] w-4 h-4"
                    />
                  </label>
                );
              }
              if (field.control === 'number') {
                return (
                  <label key={field.key} className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                    <span>{field.label}</span>
                    <input
                      type="number"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={typeof value === 'number' ? value : 0}
                      onChange={(e) => updateParam(Number(e.target.value))}
                      className="px-2 py-1.5 min-h-11 rounded border text-xs font-mono-tabular outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                );
              }
              return (
                <label key={field.key} className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>{field.label}</span>
                  <input
                    type="text"
                    value={typeof value === 'string' ? value : ''}
                    onChange={(e) => updateParam(e.target.value)}
                    className="px-2 py-1.5 min-h-11 rounded border text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              );
            })}
            <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
              <span>Seed</span>
              <input
                type="number"
                value={selectedClip.effect.seed ?? 18427}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    effect: {...selectedClip.effect!, seed: Math.max(1, Number(e.target.value) || 1)},
                  })
                }
                className="px-2 py-1.5 min-h-11 rounded border text-xs font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
            {effectSupportsTransparency(selectedClip.effect.effect) && (
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer min-h-11">
                <span>Transparent background</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedClip.effect.transparentBackground)}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      effect: {...selectedClip.effect!, transparentBackground: e.target.checked},
                    })
                  }
                  className="accent-[#FF6B35] w-4 h-4"
                />
              </label>
            )}
            {effectNeedsSource(selectedClip.effect.effect) && (
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Source PNG</span>
                <select
                  value={selectedClip.effect.sourceAssetId ?? ''}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      effect: {
                        ...selectedClip.effect!,
                        sourceAssetId: e.target.value || undefined,
                      },
                      assetId: e.target.value || undefined,
                    })
                  }
                  className="px-2 py-1.5 min-h-11 rounded border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">Procedural emblem</option>
                  {assets
                    .filter((asset) => asset.kind === 'image' || asset.kind === 'svg' || asset.kind === 'gif')
                    .map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.missing ? `Missing · ${asset.name}` : asset.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
        )}

        {/* Audio Volume or Visual Transform */}
        {selectedClip.kind === 'audio' ? (
          <div className="flex flex-col gap-2.5 pt-3 border-t" style={{borderColor: 'var(--border-hairline)'}}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold" style={{color: 'var(--text-primary)'}}>
                Audio Gain
              </span>
              <span className="font-mono-tabular" style={{color: 'var(--text-muted)'}}>
                {Math.round(selectedClip.baseTransform.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={selectedClip.baseTransform.volume}
              onChange={(e) => updateBaseTransform('volume', Number(e.target.value))}
              aria-label="Audio volume"
              className="w-full accent-[#FF6B35] cursor-pointer"
            />
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <span>Loop to sequence end</span>
              <input
                type="checkbox"
                checked={Boolean(selectedClip.loopToSequenceEnd)}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    loopToSequenceEnd: e.target.checked,
                    durationMs: e.target.checked
                      ? Math.max(selectedClip.durationMs, project.durationMs - selectedClip.startTimeMs)
                      : selectedClip.durationMs,
                  })
                }
                className="accent-[#FF6B35] w-4 h-4"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Fade In (ms)</span>
                <input
                  type="number"
                  min={0}
                  step={20}
                  value={selectedClip.fadeInMs ?? 0}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {fadeInMs: Math.max(0, Number(e.target.value))})
                  }
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Fade Out (ms)</span>
                <input
                  type="number"
                  min={0}
                  step={20}
                  value={selectedClip.fadeOutMs ?? 0}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {fadeOutMs: Math.max(0, Number(e.target.value))})
                  }
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Crossfade (ms)</span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={selectedClip.loopCrossfadeMs ?? 0}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      loopCrossfadeMs: Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
            </div>
          </div>
        ) : (
          <>
            <div
              className="flex flex-col gap-2.5 pt-3 border-t"
              style={{borderColor: 'var(--border-hairline)'}}
            >
              <span
                className="text-xs font-semibold"
                style={{color: 'var(--text-primary)'}}
              >
                Transform &amp; Compositing
              </span>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>X (px)</span>
                  <input
                    type="number"
                    value={Math.round(selectedClip.baseTransform.x)}
                    onChange={(e) => updateBaseTransform('x', Number(e.target.value))}
                    className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Y (px)</span>
                  <input
                    type="number"
                    value={Math.round(selectedClip.baseTransform.y)}
                    onChange={(e) => updateBaseTransform('y', Number(e.target.value))}
                    className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Scale</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.1}
                    max={4}
                    value={Number(selectedClip.baseTransform.scale.toFixed(2))}
                    onChange={(e) =>
                      updateBaseTransform('scale', Math.max(0.05, Number(e.target.value)))
                    }
                    className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Rotation (°)</span>
                  <input
                    type="number"
                    value={Math.round(selectedClip.baseTransform.rotation)}
                    onChange={(e) => updateBaseTransform('rotation', Number(e.target.value))}
                    className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Opacity</span>
                  <span className="font-mono-tabular">
                    {Math.round(selectedClip.baseTransform.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedClip.baseTransform.opacity}
                  onChange={(e) => updateBaseTransform('opacity', Number(e.target.value))}
                  aria-label="Opacity"
                  className="w-full accent-[#FF6B35] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Blur (px)</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    value={selectedClip.baseTransform.blur}
                    onChange={(e) =>
                      updateBaseTransform('blur', Math.max(0, Number(e.target.value)))
                    }
                    className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                  <span>Blend Mode</span>
                  <select
                    value={selectedClip.blendMode}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        blendMode: e.target.value as BlendModeKind,
                      })
                    }
                    className="px-2 py-1.5 rounded border text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="normal">Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                  </select>
                </label>
              </div>
            </div>

            {selectedClip.poseKeys && selectedClip.poseKeys.length > 0 && (
              <div
                className="flex flex-col gap-1.5 pt-3 border-t"
                style={{borderColor: 'var(--border-hairline)'}}
              >
                <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
                  Pose Sequence
                </span>
                <p className="text-[11px]" style={{color: 'var(--text-secondary)'}}>
                  {selectedClip.poseKeys.length} pose changes on this clip. Preview and export switch
                  images from these timed keys.
                </p>
              </div>
            )}

            {(selectedClip.kind === 'image' || selectedClip.kind === 'gif') && (
              <div
                className="flex flex-col gap-2.5 pt-3 border-t"
                style={{borderColor: 'var(--border-hairline)'}}
              >
                <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
                  Character Framing
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(FRAMING_PRESET_LABELS) as FramingPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        const asset = assets.find((a) => a.id === selectedClip.assetId);
                        onUpdateClip(selectedClip.id, {
                          framingPreset: preset,
                          baseTransform: computeFramingTransform(
                            preset,
                            project,
                            asset,
                            selectedClip.baseTransform
                          ),
                        });
                      }}
                      className="px-2.5 py-1.5 min-h-11 rounded border text-[11px] font-medium text-left cursor-pointer"
                      style={{
                        backgroundColor:
                          selectedClip.framingPreset === preset
                            ? 'var(--bg-well)'
                            : 'var(--bg-canvas)',
                        borderColor:
                          selectedClip.framingPreset === preset
                            ? 'var(--accent-primary)'
                            : 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {FRAMING_PRESET_LABELS[preset]}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span>Lower-third nameplate</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.nameplate?.enabled)}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        nameplate: {
                          ...defaultNameplate(selectedClip),
                          enabled: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#FF6B35] w-4 h-4"
                  />
                </label>
                {selectedClip.nameplate?.enabled && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={selectedClip.nameplate.title}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, {
                          nameplate: {...selectedClip.nameplate!, title: e.target.value},
                        })
                      }
                      aria-label="Nameplate title"
                      className="px-2 py-1.5 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="text"
                      value={selectedClip.nameplate.role}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, {
                          nameplate: {...selectedClip.nameplate!, role: e.target.value},
                        })
                      }
                      aria-label="Nameplate role"
                      className="px-2 py-1.5 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <select
                      value={selectedClip.nameplate.side}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, {
                          nameplate: {
                            ...selectedClip.nameplate!,
                            side: e.target.value as 'left' | 'right',
                          },
                        })
                      }
                      aria-label="Nameplate side"
                      className="col-span-2 px-2 py-1.5 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="left">Left lower third</option>
                      <option value="right">Right lower third</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* CSS Animation Preset */}
            <div
              className="flex flex-col gap-2.5 pt-3 border-t"
              style={{borderColor: 'var(--border-hairline)'}}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
                <Sparkles className="w-3.5 h-3.5" style={{color: 'var(--accent-secondary)'}} />
                <span>CSS Motion Preset</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="CSS animation preset"
                  value={selectedClip.cssPreset}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      cssPreset: e.target.value as CssAnimationPreset,
                    })
                  }
                  className="col-span-2 px-2 py-1.5 rounded border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="none">None</option>
                  <option value="anime-subtitle-pop">Anime Subtitle Pop</option>
                  <option value="character-entrance">Character Slide-In</option>
                  <option value="character-bounce">Character Idle Bounce</option>
                  <option value="slow-zoom">Slow Zoom (1.06×)</option>
                  <option value="parallax-drift">Parallax Drift</option>
                  <option value="cinematic-fade">Cinematic Fade</option>
                  <option value="shake-impact">Impact Shake</option>
                </select>
                <input
                  type="number"
                  min={80}
                  step={50}
                  value={selectedClip.cssPresetDurationMs}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      cssPresetDurationMs: Math.max(80, Number(e.target.value)),
                    })
                  }
                  aria-label="Preset duration ms"
                  title="Preset duration (ms)"
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
          </>
        )}

        {/* Keyframe Controls */}
        <div
          className="flex flex-col gap-2.5 pt-3 border-t"
          style={{borderColor: 'var(--border-hairline)'}}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
              Keyframes ({selectedClip.keyframes.length})
            </span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Keyframe easing"
                value={kfEasing}
                onChange={(e) => setKfEasing(e.target.value as EasingKind)}
                className="px-1.5 py-1 rounded border text-[11px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="linear">Linear</option>
                <option value="easeOut">Ease Out</option>
                <option value="easeIn">Ease In</option>
                <option value="easeInOut">Ease In-Out</option>
                <option value="step">Step</option>
              </select>
              <button
                type="button"
                onClick={addKeyframeAtPlayhead}
                className="flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--accent-secondary)',
                  color: 'var(--accent-secondary)',
                }}
              >
                <Plus className="w-3 h-3" />
                <span>Pin</span>
              </button>
            </div>
          </div>

          {selectedClip.keyframes.length === 0 ? (
            <p className="text-[11px]" style={{color: 'var(--text-muted)'}}>
              Move playhead and click Pin to record keyframe snapshots.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {selectedClip.keyframes.map((kf) => (
                <div
                  key={kf.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Diamond
                      className="w-3 h-3 shrink-0"
                      style={{color: 'var(--accent-secondary)'}}
                    />
                    <span className="font-mono-tabular" style={{color: 'var(--text-primary)'}}>
                      {kf.timeMs}ms
                    </span>
                    <span className="truncate" style={{color: 'var(--text-muted)'}}>
                      {kf.easing}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteKeyframe(kf.id)}
                    aria-label={`Delete keyframe at ${kf.timeMs}ms`}
                    className="p-0.5 cursor-pointer hover:opacity-75"
                    style={{color: 'var(--text-muted)'}}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Anime Subtitle Editor */}
        {selectedClip.kind === 'subtitle' && selectedClip.subtitle && (
          <div
            className="flex flex-col gap-2.5 pt-3 border-t"
            style={{borderColor: 'var(--border-hairline)'}}
          >
            <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
              Anime Subtitle Typography
            </span>

            <textarea
              rows={3}
              value={selectedClip.subtitle.text}
              onChange={(e) => updateSubtitle({text: e.target.value})}
              aria-label="Subtitle text"
              className="p-2.5 rounded border text-xs outline-none resize-y"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />

            <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
              <span>Font Family</span>
              <select
                value={selectedClip.subtitle.fontFamily}
                onChange={(e) => updateSubtitle({fontFamily: e.target.value})}
                className="px-2 py-1.5 rounded border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="DM Sans">DM Sans</option>
                <option value="JetBrains Mono">JetBrains Mono</option>
                <option value="system-ui">System Rounded Sans</option>
                {loadedFonts.map((f) => (
                  <option key={f.id} value={f.fontFamily}>
                    {f.fontFamily} (Custom)
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Size (px)</span>
                <input
                  type="number"
                  min={18}
                  max={160}
                  value={selectedClip.subtitle.fontSize}
                  onChange={(e) =>
                    updateSubtitle({fontSize: Math.max(12, Number(e.target.value))})
                  }
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Stroke Width</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={selectedClip.subtitle.strokeWidth}
                  onChange={(e) =>
                    updateSubtitle({strokeWidth: Math.max(0, Number(e.target.value))})
                  }
                  className="px-2 py-1.5 rounded border text-xs font-mono-tabular outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Text Fill</span>
                <input
                  type="color"
                  value={selectedClip.subtitle.color}
                  onChange={(e) => updateSubtitle({color: e.target.value})}
                  className="h-8 w-full rounded border cursor-pointer"
                  style={{borderColor: 'var(--border-hairline)'}}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{color: 'var(--text-muted)'}}>
                <span>Outer Stroke</span>
                <input
                  type="color"
                  value={selectedClip.subtitle.strokeColor}
                  onChange={(e) => updateSubtitle({strokeColor: e.target.value})}
                  className="h-8 w-full rounded border cursor-pointer"
                  style={{borderColor: 'var(--border-hairline)'}}
                />
              </label>
            </div>
          </div>
        )}

        {/* Sanitized HTML Overlay Editor */}
        {selectedClip.kind === 'html' && (
          <div
            className="flex flex-col gap-2 pt-3 border-t"
            style={{borderColor: 'var(--border-hairline)'}}
          >
            <span className="text-xs font-semibold" style={{color: 'var(--text-primary)'}}>
              HTML/CSS Overlay Markup
            </span>
            <textarea
              rows={4}
              value={selectedClip.htmlContent || ''}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, {htmlContent: e.target.value})
              }
              aria-label="HTML overlay markup"
              className="p-2.5 rounded border text-xs font-mono-tabular outline-none resize-y"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
            <p className="text-[11px]" style={{color: 'var(--text-muted)'}}>
              Sanitized with DOMPurify allowlist before mounting. Scripts and external CSS URLs are stripped.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
