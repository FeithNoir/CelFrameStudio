import React from 'react';

export type ActiveModalKind = 'none' | 'export' | 'subtitles' | 'bundle' | 'mcp';

interface TopBarProps {
  activeModal: ActiveModalKind;
  onOpenModal: (modal: ActiveModalKind) => void;
  onFocusStage: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeModal,
  onOpenModal,
  onFocusStage,
}) => {
  return (
    <header
      className="flex items-center justify-between gap-3 sm:gap-8 px-3 sm:px-5 py-2.5 sm:py-3 border-b shrink-0"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={onFocusStage}
        className="font-display text-base font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer hover:opacity-85 transition-opacity"
        style={{color: 'var(--text-primary)'}}
      >
        CelFrame Studio
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        aria-label="Workspace sections"
        className="hidden md:flex items-center gap-6 text-sm font-medium"
        style={{color: 'var(--text-secondary)'}}
      >
        <button
          type="button"
          onClick={onFocusStage}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4 transition-colors"
          style={{
            color:
              activeModal === 'none'
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
          }}
        >
          Stage
        </button>
        <button
          type="button"
          onClick={() => onOpenModal('subtitles')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4 transition-colors"
          style={{
            color:
              activeModal === 'subtitles'
                ? 'var(--accent-primary)'
                : 'var(--text-secondary)',
          }}
        >
          Subtitles
        </button>
        <button
          type="button"
          onClick={() => onOpenModal('bundle')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4 transition-colors"
          style={{
            color:
              activeModal === 'bundle'
                ? 'var(--accent-primary)'
                : 'var(--text-secondary)',
          }}
        >
          Project JSON
        </button>
        <button
          type="button"
          onClick={() => onOpenModal('mcp')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4 transition-colors"
          style={{
            color:
              activeModal === 'mcp'
                ? 'var(--accent-primary)'
                : 'var(--text-secondary)',
          }}
        >
          MCP Server
        </button>
      </nav>

      {/* Zone 3: Single primary action CTA */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onOpenModal('export')}
          className="px-4 py-2 min-h-11 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{backgroundColor: 'var(--accent-primary)'}}
        >
          <span className="sm:hidden">Export</span>
          <span className="hidden sm:inline">Export Video</span>
        </button>
      </div>
    </header>
  );
};
