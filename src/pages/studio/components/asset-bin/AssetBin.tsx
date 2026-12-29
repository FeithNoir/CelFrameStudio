import React, {useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileAudio,
  FileCode2,
  Film,
  FolderPlus,
  Image as ImageIcon,
  Link2,
  Plus,
  Search,
  Sparkles,
  Subtitles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type {AssetGroup} from '@core/models/asset-bin.model';
import {UNGROUPED_GROUP_ID} from '@core/models/asset-bin.model';
import type {AssetKind, AssetRecord} from '@core/models/studio.model';
import type {EffectKind} from '@core/models/effect.model';
import {listEffectKinds} from '@core/effects/effect-registry';
import {formatShortSeconds} from '@core/services/keyframe.service';
import {ASSET_DRAG_MIME, GROUP_DRAG_MIME} from '@shared/utils/drag';

interface AssetBinProps {
  assets: AssetRecord[];
  groups: AssetGroup[];
  onImportFiles: (files: FileList) => Promise<void>;
  onInsertAssetClip: (asset: AssetRecord) => void;
  onAddSubtitleClip: () => void;
  onAddHtmlClip: () => void;
  onAddEffectClip: (kind: EffectKind) => void;
  onDeleteAsset: (asset: AssetRecord) => void;
  onRelinkAsset: (asset: AssetRecord) => void;
  onOpenProjectJson: () => void;
  onDismissNotice: () => void;
  importNotice: string | null;
  projectFilePrompt: string | null;
  onAcceptProjectFile: () => void;
  onCreateGroup: () => void;
  onRenameGroup: (groupId: string, name: string) => void;
  onToggleGroup: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onMoveGroup: (groupId: string, direction: 'up' | 'down') => void;
  onReorderGroup: (fromGroupId: string, toGroupId: string) => void;
  onAssignAssetGroup: (assetId: string, groupId: string | undefined) => void;
}

type AssetFilter = 'all' | 'visual' | 'audio' | 'font';

export const AssetBin: React.FC<AssetBinProps> = ({
  assets,
  groups,
  onImportFiles,
  onInsertAssetClip,
  onAddSubtitleClip,
  onAddHtmlClip,
  onAddEffectClip,
  onDeleteAsset,
  onRelinkAsset,
  onOpenProjectJson,
  onDismissNotice,
  importNotice,
  projectFilePrompt,
  onAcceptProjectFile,
  onCreateGroup,
  onRenameGroup,
  onToggleGroup,
  onDeleteGroup,
  onMoveGroup,
  onReorderGroup,
  onAssignAssetGroup,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [effectKind, setEffectKind] = useState<EffectKind>('title-impact');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const filteredAssets = assets.filter((asset) => {
    const matchesSearch = asset.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'all') return true;
    if (filter === 'visual') {
      return (
        asset.kind === 'image' ||
        asset.kind === 'gif' ||
        asset.kind === 'svg' ||
        asset.kind === 'video'
      );
    }
    return asset.kind === filter;
  });

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.order - b.order),
    [groups]
  );

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    setDropTargetId(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportFiles(e.dataTransfer.files);
    }
  };

  const renderAssetIcon = (kind: AssetKind) => {
    switch (kind) {
      case 'audio':
        return <FileAudio className="w-4 h-4 shrink-0" />;
      case 'video':
        return <Film className="w-4 h-4 shrink-0" />;
      case 'font':
        return <Type className="w-4 h-4 shrink-0" />;
      default:
        return <ImageIcon className="w-4 h-4 shrink-0" />;
    }
  };

  const renderAssetRow = (asset: AssetRecord) => {
    const isVisualThumb =
      (asset.kind === 'image' || asset.kind === 'gif' || asset.kind === 'svg') && asset.srcUrl;
    const metaLine = [
      asset.kind.toUpperCase(),
      asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
      asset.durationMs ? formatShortSeconds(asset.durationMs) : null,
      `${Math.max(1, Math.round(asset.sizeBytes / 1024))} KB`,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div
        key={asset.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(ASSET_DRAG_MIME, asset.id);
          e.dataTransfer.setData('text/plain', asset.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        className="flex flex-col gap-2 p-2 rounded border transition-colors"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-2.5">
        <div
          className="w-12 h-10 rounded overflow-hidden flex items-center justify-center shrink-0 border"
          style={{
            backgroundColor: 'var(--bg-well)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-muted)',
          }}
        >
          {isVisualThumb ? (
            <img
              src={asset.srcUrl}
              alt={asset.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            renderAssetIcon(asset.kind)
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span
            className="text-xs font-medium truncate"
            style={{color: 'var(--text-primary)'}}
            title={asset.name}
          >
            {asset.name}
          </span>
          <span
            className="text-[11px] font-mono-tabular truncate"
            style={{color: asset.missing ? 'var(--accent-primary)' : 'var(--text-muted)'}}
          >
            {asset.missing ? 'Missing Asset' : metaLine}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {asset.missing && (
            <button
              type="button"
              onClick={() => onRelinkAsset(asset)}
              title="Relink File..."
              aria-label={`Relink ${asset.name}`}
              className="p-1.5 min-h-11 min-w-11 rounded border cursor-pointer transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--accent-primary)',
                color: 'var(--accent-primary)',
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          )}
          {asset.kind !== 'font' && !asset.missing && (
            <button
              type="button"
              onClick={() => onInsertAssetClip(asset)}
              title="Insert onto timeline at playhead"
              aria-label={`Insert ${asset.name} onto timeline`}
              className="p-1.5 min-h-11 min-w-11 rounded border cursor-pointer transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--accent-primary)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
          {!asset.isBuiltIn && (
            <button
              type="button"
              onClick={() => onDeleteAsset(asset)}
              title="Remove asset"
              aria-label={`Remove ${asset.name}`}
              className="p-1.5 min-h-11 min-w-11 rounded border cursor-pointer transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        </div>
        <label className="sr-only" htmlFor={`move-${asset.id}`}>
          Move {asset.name} to group
        </label>
        <select
          id={`move-${asset.id}`}
          aria-label={`Move ${asset.name} to group`}
          value={asset.groupId ?? UNGROUPED_GROUP_ID}
          onChange={(e) =>
            onAssignAssetGroup(
              asset.id,
              e.target.value === UNGROUPED_GROUP_ID ? undefined : e.target.value
            )
          }
          className="w-full px-2 py-1.5 min-h-11 rounded border text-[11px] outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-secondary)',
          }}
        >
          <option value={UNGROUPED_GROUP_ID}>Ungrouped</option>
          {sortedGroups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const bindGroupDrop = (groupId: string | undefined) => ({
    onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDropTargetId(groupId ?? UNGROUPED_GROUP_ID);
    },
    onDragLeave: () => setDropTargetId(null),
    onDrop: (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDropTargetId(null);
      setIsDraggingOver(false);
      const draggedGroupId = e.dataTransfer.getData(GROUP_DRAG_MIME);
      if (draggedGroupId && groupId && draggedGroupId !== groupId) {
        onReorderGroup(draggedGroupId, groupId);
        return;
      }
      const assetId = e.dataTransfer.getData(ASSET_DRAG_MIME) || e.dataTransfer.getData('text/plain');
      if (assetId && assets.some((asset) => asset.id === assetId)) {
        onAssignAssetGroup(assetId, groupId);
        return;
      }
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        void onImportFiles(e.dataTransfer.files);
      }
    },
  });

  const ungroupedAssets = filteredAssets.filter(
    (asset) => !asset.groupId || !groups.some((group) => group.id === asset.groupId)
  );

  return (
    <aside
      aria-label="Media and asset bin"
      className="flex flex-col h-full min-h-0 border-r"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
    >
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        <h2
          className="font-display text-xs font-semibold tracking-wide"
          style={{color: 'var(--text-primary)'}}
        >
          Media &amp; Font Bin
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCreateGroup}
            title="Create group"
            aria-label="Create group"
            className="flex items-center justify-center min-h-11 min-w-11 rounded border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.avif,.gif,.svg,.mp4,.webm,.mov,.m4a,.mp3,.wav,.ogg,.flac,.woff2,.woff,.ttf,.otf,.srt,.vtt,.json,.celframe.json,.zip"
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await onImportFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>

      <div
        className="grid grid-cols-2 gap-2 p-3 border-b shrink-0"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        <button
          type="button"
          onClick={onAddSubtitleClip}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap transition-colors"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
          }}
        >
          <Subtitles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--accent-primary)'}} />
          <span>Add Subtitle</span>
        </button>
        <button
          type="button"
          onClick={onAddHtmlClip}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap transition-colors"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
          }}
        >
          <FileCode2 className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--accent-secondary)'}} />
          <span>HTML Layer</span>
        </button>
        <div className="col-span-2 flex items-center gap-2">
          <select
            aria-label="Effect kind"
            value={effectKind}
            onChange={(e) => setEffectKind(e.target.value as EffectKind)}
            className="flex-1 min-h-11 px-2 py-2 rounded border text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {listEffectKinds().map((item) => (
              <option key={item.kind} value={item.kind}>
                {item.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onAddEffectClip(effectKind)}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-11 text-xs font-medium rounded border cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--accent-primary)'}} />
            <span>Add Effect</span>
          </button>
        </div>
      </div>

      <div
        className="flex flex-col gap-2 p-3 border-b shrink-0"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1.5 rounded border"
          style={{
            backgroundColor: 'var(--bg-well)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--text-muted)'}} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter assets..."
            aria-label="Filter assets"
            className="w-full bg-transparent text-xs outline-none"
            style={{color: 'var(--text-primary)'}}
          />
        </div>

        <div
          className="grid grid-cols-4 gap-1 p-1 rounded border"
          style={{
            backgroundColor: 'var(--bg-well)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {(['all', 'visual', 'audio', 'font'] as AssetFilter[]).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className="px-1.5 py-1 min-h-11 text-[11px] font-medium rounded cursor-pointer capitalize whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {projectFilePrompt && (
        <div
          className="px-3 py-2 text-xs border-b shrink-0 flex items-start justify-between gap-2"
          style={{
            backgroundColor: 'var(--bg-well)',
            borderColor: 'var(--accent-secondary)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex flex-col gap-2 min-w-0">
            <span>{projectFilePrompt}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAcceptProjectFile}
                className="px-2.5 py-1.5 min-h-11 rounded text-xs font-semibold text-white cursor-pointer"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                Open in Project Loader
              </button>
              <button
                type="button"
                onClick={onOpenProjectJson}
                className="px-2.5 py-1.5 min-h-11 rounded border text-xs cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                Project JSON
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss project file notice"
            className="p-1.5 min-h-11 min-w-11 rounded cursor-pointer"
            style={{color: 'var(--text-muted)'}}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {importNotice && (
        <div
          className="px-3 py-2 text-xs border-b shrink-0 flex items-start justify-between gap-2"
          style={{
            backgroundColor: 'var(--bg-well)',
            borderColor: 'var(--accent-primary)',
            color: 'var(--text-primary)',
          }}
        >
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss import notice"
            className="p-1 min-h-11 min-w-11 rounded cursor-pointer shrink-0"
            style={{color: 'var(--text-muted)'}}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div
        className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 min-h-0"
        style={{
          outline: isDraggingOver ? '2px dashed var(--accent-primary)' : 'none',
          outlineOffset: '-4px',
        }}
      >
        {sortedGroups.map((group) => {
          const groupAssets = filteredAssets.filter((asset) => asset.groupId === group.id);
          const highlighted = dropTargetId === group.id;
          return (
            <div
              key={group.id}
              className="flex flex-col gap-2 rounded border p-2"
              style={{
                borderColor: highlighted ? 'var(--accent-primary)' : 'var(--border-hairline)',
                backgroundColor: highlighted ? 'var(--bg-well)' : 'transparent',
              }}
              {...bindGroupDrop(group.id)}
            >
              <div
                className="flex flex-col gap-1"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(GROUP_DRAG_MIME, group.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleGroup(group.id)}
                    aria-label={group.collapsed ? `Expand ${group.name}` : `Collapse ${group.name}`}
                    className="p-1.5 min-h-11 min-w-11 rounded cursor-pointer"
                    style={{color: 'var(--text-primary)'}}
                  >
                    {group.collapsed ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {renamingId === group.id ? (
                    <input
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => {
                        onRenameGroup(group.id, renameValue);
                        setRenamingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          onRenameGroup(group.id, renameValue);
                          setRenamingId(null);
                        }
                      }}
                      aria-label={`Rename ${group.name}`}
                      className="flex-1 min-h-11 px-2 rounded border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={() => {
                        setRenamingId(group.id);
                        setRenameValue(group.name);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          onMoveGroup(group.id, 'up');
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          onMoveGroup(group.id, 'down');
                        }
                      }}
                      className="flex-1 min-h-11 text-left text-xs font-semibold cursor-pointer"
                      style={{color: 'var(--text-primary)'}}
                      title="Double-click to rename. Arrow keys reorder."
                    >
                      {group.name} · {groupAssets.length}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteGroup(group.id)}
                    aria-label={`Delete ${group.name}`}
                    className="p-1.5 min-h-11 min-w-11 rounded cursor-pointer"
                    style={{color: 'var(--text-muted)'}}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {!group.collapsed &&
                (groupAssets.length === 0 ? (
                  <p className="text-[11px] px-2" style={{color: 'var(--text-muted)'}}>
                    Drop assets here.
                  </p>
                ) : (
                  groupAssets.map(renderAssetRow)
                ))}
            </div>
          );
        })}

        <div
          className="flex flex-col gap-2 rounded border p-2"
          style={{
            borderColor: dropTargetId === UNGROUPED_GROUP_ID ? 'var(--accent-primary)' : 'var(--border-hairline)',
            backgroundColor: dropTargetId === UNGROUPED_GROUP_ID ? 'var(--bg-well)' : 'transparent',
          }}
          {...bindGroupDrop(undefined)}
        >
          <span className="text-xs font-semibold px-1 min-h-11 flex items-center" style={{color: 'var(--text-secondary)'}}>
            Ungrouped · {ungroupedAssets.length}
          </span>
          {filteredAssets.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center gap-2 p-6 text-center rounded border border-dashed"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-muted)',
              }}
            >
              <Upload className="w-5 h-5" />
              <p className="text-xs">
                Drop PNG, GIF, SVG, MP4, M4A, WAV, MP3, WOFF2, or SRT files here.
              </p>
            </div>
          ) : (
            ungroupedAssets.map(renderAssetRow)
          )}
        </div>
      </div>
    </aside>
  );
};
