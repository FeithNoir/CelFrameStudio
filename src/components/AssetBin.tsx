import React, {useRef, useState} from 'react';
import {
  FileAudio,
  FileCode2,
  Film,
  Image as ImageIcon,
  Link2,
  Plus,
  Search,
  Subtitles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type {AssetKind, AssetRecord} from '../types/studio';
import {formatShortSeconds} from '../engine/keyframeMath';

interface AssetBinProps {
  assets: AssetRecord[];
  onImportFiles: (files: FileList) => Promise<void>;
  onInsertAssetClip: (asset: AssetRecord) => void;
  onAddSubtitleClip: () => void;
  onAddHtmlClip: () => void;
  onDeleteAsset: (asset: AssetRecord) => void;
  onRelinkAsset: (asset: AssetRecord) => void;
  onOpenProjectJson: () => void;
  onDismissNotice: () => void;
  importNotice: string | null;
  projectFilePrompt: string | null;
  onAcceptProjectFile: () => void;
}

type AssetFilter = 'all' | 'visual' | 'audio' | 'font';

export const AssetBin: React.FC<AssetBinProps> = ({
  assets,
  onImportFiles,
  onInsertAssetClip,
  onAddSubtitleClip,
  onAddHtmlClip,
  onDeleteAsset,
  onRelinkAsset,
  onOpenProjectJson,
  onDismissNotice,
  importNotice,
  projectFilePrompt,
  onAcceptProjectFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const filteredAssets = assets.filter((asset) => {
    const matchesSearch = asset.name
      .toLowerCase()
      .includes(searchQuery.trim().toLowerCase());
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

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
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
      {/* Header */}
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

      {/* Quick Layer Generators */}
      <div
        className="grid grid-cols-2 gap-2 p-3 border-b shrink-0"
        style={{borderColor: 'var(--border-hairline)'}}
      >
        <button
          type="button"
          onClick={onAddSubtitleClip}
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded border cursor-pointer whitespace-nowrap transition-colors"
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
          className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded border cursor-pointer whitespace-nowrap transition-colors"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
          }}
        >
          <FileCode2 className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--accent-secondary)'}} />
          <span>HTML Layer</span>
        </button>
      </div>

      {/* Search & Filter */}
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
                className="px-1.5 py-1 text-[11px] font-medium rounded cursor-pointer capitalize whitespace-nowrap transition-colors"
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

      {/* Import Validation Banner */}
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

      {/* Dropzone & Asset List */}
      <div
        className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 min-h-0"
        style={{
          outline: isDraggingOver ? '2px dashed var(--accent-primary)' : 'none',
          outlineOffset: '-4px',
        }}
      >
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
          filteredAssets.map((asset) => {
            const isVisualThumb =
              (asset.kind === 'image' ||
                asset.kind === 'gif' ||
                asset.kind === 'svg') &&
              asset.srcUrl;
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
                className="flex items-center gap-2.5 p-2 rounded border transition-colors"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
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
                      className="p-1.5 rounded border cursor-pointer transition-colors hover:opacity-85"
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
                      className="p-1.5 rounded border cursor-pointer transition-colors hover:opacity-85"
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
            );
          })
        )}
      </div>
    </aside>
  );
};
