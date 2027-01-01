import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import type {AssetRecord, Clip, Project, ThemeMode} from '@core/models/studio.model';
import {timelineAudioEngine} from '@core/services/audio.service';
import {StageViewport} from './stage-viewport/StageViewport';
import {TimelinePanel} from './timeline-panel/TimelinePanel';
import {InspectorPanel} from './inspector-panel/InspectorPanel';
import type {ActiveModalKind} from './top-toolbar/TopBar';

export type MobilePane = 'stage' | 'timeline' | 'assets' | 'inspector';

export interface PlaybackWorkspaceHandle {
  seek: (timeMs: number) => void;
  pause: () => void;
  getTime: () => number;
}

interface PlaybackWorkspaceProps {
  project: Project;
  assets: AssetRecord[];
  theme: ThemeMode;
  selectedClipId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  mobilePane: MobilePane;
  tabletInspectorOpen: boolean;
  playheadRef: MutableRefObject<number>;
  onSelectClip: (clipId: string | null) => void;
  onDragClipPosition: (clipId: string, x: number, y: number) => void;
  onToggleTheme: () => void;
  onUndo: () => void;
  onRedo: () => void;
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
  onAddTrack: (kind: Project['tracks'][number]['kind']) => void;
  onExtendDuration: (durationMs: number) => void;
  onUpdateProject: (patch: Partial<Project>) => void;
  onOpenModal: (modal: ActiveModalKind) => void;
}

export const PlaybackWorkspace = forwardRef<PlaybackWorkspaceHandle, PlaybackWorkspaceProps>(
  function PlaybackWorkspace(
    {
      project,
      assets,
      theme,
      selectedClipId,
      canUndo,
      canRedo,
      mobilePane,
      tabletInspectorOpen,
      playheadRef,
      onSelectClip,
      onDragClipPosition,
      onToggleTheme,
      onUndo,
      onRedo,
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
      onUpdateProject,
      onOpenModal,
    },
    ref
  ) {
    const [currentTimeMs, setCurrentTimeMs] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isLooping, setIsLooping] = useState(true);

    const rafRef = useRef<number | null>(null);
    const playStartClockRef = useRef<number>(0);
    const playStartPosRef = useRef<number>(0);
    const selectedClip = project.clips.find((clip) => clip.id === selectedClipId) ?? null;

    const publishTime = (timeMs: number) => {
      const clamped = Math.max(0, Math.min(project.durationMs, timeMs));
      playheadRef.current = clamped;
      setCurrentTimeMs(clamped);
    };

    useImperativeHandle(ref, () => ({
      seek(timeMs: number) {
        setIsPlaying(false);
        publishTime(timeMs);
      },
      pause() {
        setIsPlaying(false);
      },
      getTime() {
        return playheadRef.current;
      },
    }));

    useEffect(() => {
      playheadRef.current = currentTimeMs;
    }, [currentTimeMs, playheadRef]);

    useEffect(() => {
      if (currentTimeMs > project.durationMs) {
        publishTime(project.durationMs);
      }
    }, [project.durationMs]);

    useEffect(() => {
      if (!isPlaying) {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        timelineAudioEngine.stopAll();
        return;
      }

      playStartClockRef.current = performance.now();
      playStartPosRef.current = currentTimeMs >= project.durationMs ? 0 : currentTimeMs;
      void timelineAudioEngine.startPlayback(
        playStartPosRef.current,
        project.tracks,
        project.clips,
        assets,
        project.durationMs
      );

      const tick = (now: number) => {
        const elapsed = now - playStartClockRef.current;
        const nextTime = playStartPosRef.current + elapsed;

        if (nextTime >= project.durationMs) {
          if (isLooping) {
            playStartClockRef.current = now;
            playStartPosRef.current = 0;
            publishTime(0);
            void timelineAudioEngine.startPlayback(0, project.tracks, project.clips, assets, project.durationMs);
            rafRef.current = requestAnimationFrame(tick);
          } else {
            publishTime(project.durationMs);
            setIsPlaying(false);
          }
          return;
        }

        playheadRef.current = nextTime;
        setCurrentTimeMs((prev) => (Math.abs(prev - nextTime) >= 16 ? nextTime : prev));
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
      return () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      };
    }, [isPlaying, isLooping, project.durationMs, project.tracks, project.clips, assets, playheadRef]);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT')
        ) {
          return;
        }
        if (e.code === 'Space') {
          e.preventDefault();
          setIsPlaying((playing) => !playing);
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) onRedo();
          else onUndo();
        } else if (e.code === 'ArrowLeft') {
          e.preventDefault();
          setIsPlaying(false);
          setCurrentTimeMs((time) => {
            const next = Math.max(0, time - Math.round(1000 / project.fps));
            playheadRef.current = next;
            return next;
          });
        } else if (e.code === 'ArrowRight') {
          e.preventDefault();
          setIsPlaying(false);
          setCurrentTimeMs((time) => {
            const next = Math.min(project.durationMs, time + Math.round(1000 / project.fps));
            playheadRef.current = next;
            return next;
          });
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [onUndo, onRedo, project.fps, project.durationMs, playheadRef]);

    const handleSeek = (timeMs: number) => {
      setIsPlaying(false);
      publishTime(timeMs);
    };

    return (
      <>
        <div
          className={`${
            mobilePane === 'stage' || mobilePane === 'timeline' ? 'flex' : 'hidden'
          } md:flex flex-col min-h-0 min-w-0 flex-1`}
        >
          <div
            className={`${
              mobilePane === 'timeline' ? 'hidden md:flex' : 'flex'
            } flex-col flex-[1.15] min-h-[240px] min-w-0`}
          >
            <StageViewport
              project={project}
              assets={assets}
              currentTimeMs={currentTimeMs}
              isPlaying={isPlaying}
              isLooping={isLooping}
              selectedClipId={selectedClipId}
              theme={theme}
              canUndo={canUndo}
              canRedo={canRedo}
              onTogglePlay={() => setIsPlaying((playing) => !playing)}
              onToggleLoop={() => setIsLooping((looping) => !looping)}
              onSeek={handleSeek}
              onSelectClip={onSelectClip}
              onDragClipPosition={onDragClipPosition}
              onToggleTheme={onToggleTheme}
              onUndo={onUndo}
              onRedo={onRedo}
            />
          </div>

          <div
            className={`${
              mobilePane === 'stage' ? 'hidden md:flex' : 'flex'
            } flex-col flex-[0.95] min-h-[220px] min-w-0`}
          >
            <TimelinePanel
              project={project}
              assets={assets}
              currentTimeMs={currentTimeMs}
              selectedClipId={selectedClipId}
              onSeek={handleSeek}
              onSelectClip={onSelectClip}
              onUpdateClip={onUpdateClip}
              onSplitClip={onSplitClip}
              onDuplicateClip={onDuplicateClip}
              onDeleteClip={onDeleteClip}
              onMergeClip={onMergeClip}
              onCollapsePoses={onCollapsePoses}
              onToggleTrackFlag={onToggleTrackFlag}
              onMoveTrackOrder={onMoveTrackOrder}
              onAddTrack={onAddTrack}
              onExtendDuration={onExtendDuration}
            />
          </div>
        </div>

        <div
          className={`${
            mobilePane === 'inspector' ? 'flex' : 'hidden'
          } ${
            tabletInspectorOpen ? 'md:flex' : 'md:hidden'
          } lg:flex flex-col min-h-0 min-w-0 flex-1 lg:flex-none md:absolute md:right-0 md:top-0 md:bottom-0 md:z-20 md:w-[min(100%,320px)] lg:static lg:w-auto`}
        >
          <InspectorPanel
            project={project}
            assets={assets}
            selectedClip={selectedClip}
            currentTimeMs={currentTimeMs}
            onUpdateProject={onUpdateProject}
            onUpdateClip={onUpdateClip}
            onOpenModal={onOpenModal}
          />
        </div>
      </>
    );
  }
);
