import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FolderOpen, Layers, Sliders, Tv} from 'lucide-react';
import type {
  AssetRecord,
  BundleExportMode,
  Clip,
  ExportOptions,
  ExportProgress,
  Project,
  StorageBackendKind,
  ThemeMode,
  TrackKind,
} from './types/studio';
import {
  DEFAULT_PROJECT_ID,
  createBuiltInAssets,
  createStarterAnimeProject,
} from './engine/defaultProject';
import {storageEngine} from './engine/storageAdapter';
import {looksLikeProjectBundleFile, sanitizeSvgMarkup, validateMediaMagicBytes} from './engine/security';
import {extractAudioPeaks, timelineAudioEngine} from './engine/audioEngine';
import {DEFAULT_TRANSFORM, parseSrtOrVtt} from './engine/keyframeMath';
import {runStudioExport} from './engine/exporter';
import {executeMcpTool} from './engine/mcpBridge';
import {TopBar, type ActiveModalKind} from './components/TopBar';
import {AssetBin} from './components/AssetBin';
import {StageViewport} from './components/StageViewport';
import {TimelinePanel} from './components/TimelinePanel';
import {InspectorPanel} from './components/InspectorPanel';
import {StudioModals} from './components/StudioModals';

type MobilePane = 'stage' | 'timeline' | 'assets' | 'inspector';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [project, setProject] = useState<Project>(() => createStarterAnimeProject());
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [storageKind, setStorageKind] = useState<StorageBackendKind>('indexeddb-only');
  const [isReady, setIsReady] = useState(false);

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip_char_talk');
  const [activeModal, setActiveModal] = useState<ActiveModalKind>('none');
  const [mobilePane, setMobilePane] = useState<MobilePane>('stage');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [projectFilePrompt, setProjectFilePrompt] = useState<string | null>(null);
  const [pendingProjectFile, setPendingProjectFile] = useState<File | null>(null);
  const [relinkTarget, setRelinkTarget] = useState<AssetRecord | null>(null);
  const [tabletInspectorOpen, setTabletInspectorOpen] = useState(false);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);

  const [historyPast, setHistoryPast] = useState<Project[]>([]);
  const [historyFuture, setHistoryFuture] = useState<Project[]>([]);

  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    status: 'idle',
    currentFrame: 0,
    totalFrames: 0,
    percent: 0,
    message: '',
  });

  const rafRef = useRef<number | null>(null);
  const playStartClockRef = useRef<number>(0);
  const playStartPosRef = useRef<number>(0);

  // Sync DORFic Light/Dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Bootstrap OPFS + IndexedDB & Starter Anime Scene
  useEffect(() => {
    let active = true;
    (async () => {
      await storageEngine.init();
      if (!active) return;
      setStorageKind(storageEngine.backendKind);

      const savedProj = await storageEngine.loadProject(DEFAULT_PROJECT_ID);
      let loadedAssets = await storageEngine.loadAllAssets();

      if (loadedAssets.length === 0) {
        loadedAssets = await createBuiltInAssets();
      } else {
        // Hydrate custom uploaded fonts via FontFace API
        for (const a of loadedAssets) {
          if (a.kind === 'font' && a.srcUrl && a.fontFamily) {
            try {
              const ff = new FontFace(a.fontFamily, `url(${a.srcUrl})`);
              await ff.load();
              document.fonts.add(ff);
            } catch {
              // ignore invalid persisted font
            }
          }
        }
      }

      const activeProj = savedProj ?? createStarterAnimeProject();
      if (!savedProj) {
        await storageEngine.saveProject(activeProj);
      }

      if (!active) return;
      setAssets(loadedAssets);
      setProject(activeProj);
      setIsReady(true);
    })();

    return () => {
      active = false;
      timelineAudioEngine.stopAll();
    };
  }, []);

  // Debounced auto-save to IndexedDB
  useEffect(() => {
    if (!isReady) return;
    const timer = setTimeout(() => {
      void storageEngine.saveProject(project);
    }, 350);
    return () => clearTimeout(timer);
  }, [project, isReady]);

  const commitProjectChange = useCallback(
    (updater: (prev: Project) => Project, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-24), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [project, ...fut]);
      setProject(previous);
      return past.slice(0, -1);
    });
  }, [project]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [...past, project]);
      setProject(next);
      return fut.slice(1);
    });
  }, [project]);

  // Playback loop synced with Web Audio Engine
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
          setCurrentTimeMs(0);
          void timelineAudioEngine.startPlayback(0, project.tracks, project.clips, assets, project.durationMs);
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setCurrentTimeMs(project.durationMs);
          setIsPlaying(false);
        }
        return;
      }

      setCurrentTimeMs((prev) => (Math.abs(prev - nextTime) >= 16 ? nextTime : prev));
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, isLooping, project.durationMs, project.tracks, project.clips, assets]);

  // Keyboard shortcuts (Space Play/Pause, Undo/Redo, Step Frame)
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
        setIsPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeMs((t) => Math.max(0, t - Math.round(1000 / project.fps)));
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeMs((t) =>
          Math.min(project.durationMs, t + Math.round(1000 / project.fps))
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, project.fps, project.durationMs]);

  const handleSeek = (timeMs: number) => {
    setIsPlaying(false);
    setCurrentTimeMs(Math.max(0, Math.min(project.durationMs, timeMs)));
  };

  const handleImportFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    let importedCount = 0;
    setImportNotice(null);
    setProjectFilePrompt(null);

    for (const file of files) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (file.name.toLowerCase().endsWith('.zip') || ext === 'zip') {
        try {
          const restored = await storageEngine.importProjectZip(file);
          setProject(restored.project);
          setAssets(restored.assets);
          setCurrentTimeMs(0);
          setSelectedClipId(null);
          setImportNotice(`Imported workspace archive "${file.name}".`);
        } catch (err) {
          setImportNotice(err instanceof Error ? err.message : 'Invalid project ZIP archive.');
        }
        continue;
      }
      if (await looksLikeProjectBundleFile(file)) {
        setPendingProjectFile(file);
        setProjectFilePrompt(
          `"${file.name}" looks like a CelFrame project file. Open it in Project JSON → Import .JSON?`
        );
        continue;
      }
      // Handle SRT/VTT direct subtitle imports
      if (ext === 'srt' || ext === 'vtt') {
        const text = await file.text();
        const cues = parseSrtOrVtt(text);
        if (cues.length > 0) {
          const res = executeMcpTool(
            'subtitle_batch_import',
            {srtText: text, fontFamily: 'Plus Jakarta Sans'},
            project
          );
          if (res.ok && res.updatedProject) {
            commitProjectChange(() => res.updatedProject!);
            setImportNotice(`Imported ${cues.length} subtitle cues from ${file.name}.`);
          }
        } else {
          setImportNotice(`No valid cues found in ${file.name}.`);
        }
        continue;
      }

      const validation = await validateMediaMagicBytes(file);
      if (!validation.ok) {
        setImportNotice(validation.reason);
        continue;
      }

      const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let width: number | undefined;
      let height: number | undefined;
      let durationMs: number | undefined;
      let waveformPeaks: number[] | undefined;
      let fontFamily: string | undefined;

      let fileToSave: Blob = file;
      if (validation.kind === 'svg') {
        const cleanSvg = sanitizeSvgMarkup(await file.text());
        fileToSave = new Blob([cleanSvg], {type: 'image/svg+xml'});
      }

      if (validation.kind === 'image' || validation.kind === 'gif' || validation.kind === 'svg') {
        const url = URL.createObjectURL(fileToSave);
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            width = img.naturalWidth;
            height = img.naturalHeight;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        });
        URL.revokeObjectURL(url);
      } else if (validation.kind === 'video') {
        const url = URL.createObjectURL(file);
        await new Promise<void>((resolve) => {
          const v = document.createElement('video');
          v.onloadedmetadata = () => {
            width = v.videoWidth;
            height = v.videoHeight;
            durationMs = Math.round(v.duration * 1000);
            resolve();
          };
          v.onerror = () => resolve();
          v.src = url;
        });
        URL.revokeObjectURL(url);
      } else if (validation.kind === 'audio') {
        try {
          const audioMeta = await extractAudioPeaks(file, 88);
          durationMs = audioMeta.durationMs;
          waveformPeaks = audioMeta.peaks;
        } catch {
          durationMs = 5000;
        }
      } else if (validation.kind === 'font') {
        fontFamily = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9 _-]/g, '');
        try {
          const buf = await file.arrayBuffer();
          const ff = new FontFace(fontFamily, buf);
          await ff.load();
          document.fonts.add(ff);
        } catch {
          setImportNotice(`Failed to register font "${file.name}".`);
          continue;
        }
      }

      const saved = await storageEngine.saveAsset(
        {
          id,
          name: file.name,
          kind: validation.kind,
          mimeType: validation.mimeType,
          sizeBytes: fileToSave.size,
          width,
          height,
          durationMs,
          waveformPeaks,
          fontFamily,
          createdAt: Date.now(),
        },
        fileToSave
      );

      setAssets((prev) => [saved, ...prev]);
      importedCount++;
    }

    if (importedCount > 0) {
      setImportNotice(`Imported ${importedCount} verified file(s) into ${storageKind === 'opfs-indexeddb' ? 'OPFS' : 'IndexedDB'}.`);
    }
  };

  const handleInsertAssetClip = (asset: AssetRecord) => {
    const targetKind: TrackKind =
      asset.kind === 'audio'
        ? 'audio'
        : asset.width && asset.width >= 1600 && asset.kind === 'image'
          ? 'background'
          : 'character';

    let track = project.tracks.find((t) => t.kind === targetKind);
    const nextTracks = [...project.tracks];
    if (!track) {
      const maxZ = nextTracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
      track = {
        id: `track_${Date.now()}`,
        name: targetKind === 'audio' ? 'Audio Layer' : 'Visual Layer',
        kind: targetKind,
        zIndex: targetKind === 'audio' ? 0 : maxZ + 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      };
      nextTracks.unshift(track);
    }

    const durationMs = asset.durationMs ?? 4000;
    const clipKind =
      asset.kind === 'svg'
        ? 'image'
        : asset.kind === 'font'
          ? 'subtitle'
          : asset.kind;

    const newClip: Clip = {
      id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      trackId: track.id,
      name: asset.name,
      kind: clipKind,
      assetId: asset.id,
      startTimeMs: Math.round(currentTimeMs),
      durationMs,
      inPointMs: 0,
      outPointMs: durationMs,
      baseTransform: {...DEFAULT_TRANSFORM},
      keyframes: [],
      cssPreset: targetKind === 'character' ? 'character-entrance' : 'none',
      cssPresetDurationMs: 420,
      blendMode: 'normal',
    };

    commitProjectChange((prev) => ({
      ...prev,
      durationMs: Math.max(prev.durationMs, newClip.startTimeMs + newClip.durationMs),
      tracks: nextTracks,
      clips: [...prev.clips, newClip],
      updatedAt: Date.now(),
    }));
    setSelectedClipId(newClip.id);
  };

  const handleAddSubtitleClip = () => {
    let subTrack = project.tracks.find((t) => t.kind === 'subtitle');
    const nextTracks = [...project.tracks];
    if (!subTrack) {
      const maxZ = nextTracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
      subTrack = {
        id: `track_sub_${Date.now()}`,
        name: 'Anime Subtitles',
        kind: 'subtitle',
        zIndex: maxZ + 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      };
      nextTracks.unshift(subTrack);
    }

    const newClip: Clip = {
      id: `clip_sub_${Date.now()}`,
      trackId: subTrack.id,
      name: 'New Subtitle Cue',
      kind: 'subtitle',
      startTimeMs: Math.round(currentTimeMs),
      durationMs: 3000,
      inPointMs: 0,
      outPointMs: 3000,
      baseTransform: {...DEFAULT_TRANSFORM, y: 390},
      keyframes: [],
      cssPreset: 'anime-subtitle-pop',
      cssPresetDurationMs: 140,
      blendMode: 'normal',
      subtitle: {
        text: 'New anime dialogue line...',
        fontFamily: 'Plus Jakarta Sans',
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
    };

    commitProjectChange((prev) => ({
      ...prev,
      durationMs: Math.max(prev.durationMs, newClip.startTimeMs + newClip.durationMs),
      tracks: nextTracks,
      clips: [...prev.clips, newClip],
      updatedAt: Date.now(),
    }));
    setSelectedClipId(newClip.id);
  };

  const handleAddHtmlClip = () => {
    let overlayTrack = project.tracks.find((t) => t.kind === 'overlay');
    const nextTracks = [...project.tracks];
    if (!overlayTrack) {
      const maxZ = nextTracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
      overlayTrack = {
        id: `track_ovr_${Date.now()}`,
        name: 'HTML/CSS Overlays',
        kind: 'overlay',
        zIndex: maxZ + 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      };
      nextTracks.unshift(overlayTrack);
    }

    const newClip: Clip = {
      id: `clip_html_${Date.now()}`,
      trackId: overlayTrack.id,
      name: 'Title Card Overlay',
      kind: 'html',
      startTimeMs: Math.round(currentTimeMs),
      durationMs: 3500,
      inPointMs: 0,
      outPointMs: 3500,
      baseTransform: {...DEFAULT_TRANSFORM, y: -320},
      keyframes: [],
      cssPreset: 'cinematic-fade',
      cssPresetDurationMs: 450,
      blendMode: 'normal',
      htmlContent:
        '<div style="letter-spacing:0.06em;font-weight:700;">EPISODE 01 · AFTER SCHOOL</div>',
    };

    commitProjectChange((prev) => ({
      ...prev,
      durationMs: Math.max(prev.durationMs, newClip.startTimeMs + newClip.durationMs),
      tracks: nextTracks,
      clips: [...prev.clips, newClip],
      updatedAt: Date.now(),
    }));
    setSelectedClipId(newClip.id);
  };

  const handleDeleteAsset = async (asset: AssetRecord) => {
    await storageEngine.deleteAsset(asset);
    setAssets((prev) => prev.filter((a) => a.id !== asset.id));
  };

  const handleUpdateClip = (
    clipId: string,
    patch: Partial<Clip>,
    recordHistory = true
  ) => {
    commitProjectChange(
      (prev) => ({
        ...prev,
        clips: prev.clips.map((c) => (c.id === clipId ? {...c, ...patch} : c)),
        updatedAt: Date.now(),
      }),
      recordHistory
    );
  };

  const handleDragStagePosition = (clipId: string, x: number, y: number) => {
    commitProjectChange(
      (prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === clipId
            ? {...c, baseTransform: {...c.baseTransform, x, y}}
            : c
        ),
      }),
      false
    );
  };

  const handleSplitClip = (clipId: string) => {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return;
    if (
      currentTimeMs <= clip.startTimeMs + 150 ||
      currentTimeMs >= clip.startTimeMs + clip.durationMs - 150
    ) {
      return;
    }
    const splitOffset = Math.round(currentTimeMs - clip.startTimeMs);
    const leftClip: Clip = {
      ...clip,
      durationMs: splitOffset,
      outPointMs: clip.inPointMs + splitOffset,
    };
    const rightClip: Clip = {
      ...clip,
      id: `clip_split_${Date.now()}`,
      startTimeMs: Math.round(currentTimeMs),
      durationMs: clip.durationMs - splitOffset,
      inPointMs: clip.inPointMs + splitOffset,
      keyframes: [],
    };
    commitProjectChange((prev) => ({
      ...prev,
      clips: prev.clips
        .filter((c) => c.id !== clipId)
        .concat([leftClip, rightClip]),
    }));
    setSelectedClipId(rightClip.id);
  };

  const handleDuplicateClip = (clipId: string) => {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return;
    const copy: Clip = {
      ...clip,
      id: `clip_dup_${Date.now()}`,
      name: `${clip.name} (Copy)`,
      startTimeMs: clip.startTimeMs + clip.durationMs,
    };
    commitProjectChange((prev) => ({
      ...prev,
      durationMs: Math.max(prev.durationMs, copy.startTimeMs + copy.durationMs),
      clips: [...prev.clips, copy],
    }));
    setSelectedClipId(copy.id);
  };

  const handleDeleteClip = (clipId: string) => {
    commitProjectChange((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== clipId),
    }));
    if (selectedClipId === clipId) setSelectedClipId(null);
  };

  const handleToggleTrackFlag = (
    trackId: string,
    flag: 'muted' | 'solo' | 'locked' | 'visible'
  ) => {
    commitProjectChange((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === trackId ? {...t, [flag]: !t[flag]} : t
      ),
    }));
  };

  const handleMoveTrackOrder = (trackId: string, direction: 'up' | 'down') => {
    commitProjectChange((prev) => {
      const target = prev.tracks.find((t) => t.id === trackId);
      if (!target || target.kind === 'audio') return prev;
      const delta = direction === 'up' ? 1 : -1;
      return {
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId
            ? {...t, zIndex: Math.max(1, t.zIndex + delta)}
            : t
        ),
      };
    });
  };

  const handleAddTrack = (kind: TrackKind) => {
    const maxZ = project.tracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
    const labelMap: Record<TrackKind, string> = {
      background: 'Background Layer',
      character: 'Character Layer',
      subtitle: 'Subtitle Layer',
      overlay: 'Overlay Layer',
      audio: 'Audio Track',
    };
    commitProjectChange((prev) => ({
      ...prev,
      tracks: [
        {
          id: `track_${Date.now()}`,
          name: `${labelMap[kind]} ${prev.tracks.length + 1}`,
          kind,
          zIndex: kind === 'audio' ? 0 : maxZ + 1,
          muted: false,
          solo: false,
          locked: false,
          visible: true,
        },
        ...prev.tracks,
      ],
    }));
  };

  const handleStartExport = async (options: ExportOptions) => {
    setIsPlaying(false);
    await runStudioExport(project, assets, options, currentTimeMs, setExportProgress);
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBundleJson = async (mode: BundleExportMode) => {
    const bundle = await storageEngine.exportProjectBundle(project, assets, mode);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    downloadBlob(
      blob,
      `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.celframe.json`
    );
    const missing = bundle.assets.filter((asset) => asset.missing && !asset.isBuiltIn);
    if (missing.length > 0) {
      setImportNotice(
        `${missing.length} asset(s) were exported as external references. Relink them after reopening the project.`
      );
    }
  };

  const handleExportBundleZip = async () => {
    const blob = await storageEngine.exportProjectZip(project, assets);
    downloadBlob(
      blob,
      `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.celframe.zip`
    );
  };

  const handleImportBundleJson = async (jsonText: string) => {
    const restored = await storageEngine.importProjectBundle(jsonText);
    setProject(restored.project);
    setAssets(restored.assets);
    setCurrentTimeMs(0);
    setSelectedClipId(null);
    const missing = restored.assets.filter((asset) => asset.missing);
    setImportNotice(
      missing.length > 0
        ? `Imported project with ${missing.length} missing asset(s). Use Relink File... to restore media.`
        : 'Imported project bundle successfully.'
    );
  };

  const handleImportBundleZip = async (blob: Blob) => {
    const restored = await storageEngine.importProjectZip(blob);
    setProject(restored.project);
    setAssets(restored.assets);
    setCurrentTimeMs(0);
    setSelectedClipId(null);
  };

  const handleAcceptProjectFile = async () => {
    if (!pendingProjectFile) return;
    try {
      const text = await pendingProjectFile.text();
      await handleImportBundleJson(text);
      setActiveModal('none');
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Invalid project JSON bundle.');
    } finally {
      setPendingProjectFile(null);
      setProjectFilePrompt(null);
    }
  };

  const handleRelinkAsset = (asset: AssetRecord) => {
    setRelinkTarget(asset);
    relinkInputRef.current?.click();
  };

  const handleResetDemoProject = async () => {
    const starter = createStarterAnimeProject();
    const builtInAssets = await createBuiltInAssets();
    await storageEngine.saveProject(starter);
    setAssets(builtInAssets);
    setProject(starter);
    setCurrentTimeMs(0);
    setSelectedClipId('clip_char_talk');
  };

  const selectedClip = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const oversizedAssets = useMemo(() => storageEngine.listOversizedAssets(assets), [assets]);

  return (
    <div
      className="h-dvh w-screen flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
    >
      <TopBar
        activeModal={activeModal}
        onOpenModal={setActiveModal}
        onFocusStage={() => setActiveModal('none')}
      />

      {/* Main Responsive Workstation Grid */}
      <main className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[276px_minmax(0,1fr)_310px] relative">
        {/* Left Asset Bin (Desktop/tablet visible or Mobile 'assets' tab) */}
        <div
          className={`${
            mobilePane === 'assets' ? 'flex' : 'hidden'
          } md:flex flex-col min-h-0 flex-1 md:flex-none`}
        >
          <AssetBin
            assets={assets}
            onImportFiles={handleImportFiles}
            onInsertAssetClip={handleInsertAssetClip}
            onAddSubtitleClip={handleAddSubtitleClip}
            onAddHtmlClip={handleAddHtmlClip}
            onDeleteAsset={handleDeleteAsset}
            onRelinkAsset={handleRelinkAsset}
            onOpenProjectJson={() => setActiveModal('bundle')}
            onDismissNotice={() => {
              setImportNotice(null);
              setProjectFilePrompt(null);
              setPendingProjectFile(null);
            }}
            importNotice={importNotice}
            projectFilePrompt={projectFilePrompt}
            onAcceptProjectFile={() => {
              void handleAcceptProjectFile();
            }}
          />
        </div>

        {/* Center Interactive Stage + Multi-Track Timeline */}
        <div
          className={`${
            mobilePane === 'stage' || mobilePane === 'timeline' ? 'flex' : 'hidden'
          } md:flex flex-col min-h-0 flex-1`}
        >
          {/* Stage (top half on desktop/tablet, or active on mobile 'stage') */}
          <div
            className={`${
              mobilePane === 'timeline' ? 'hidden md:flex' : 'flex'
            } flex-col flex-[1.15] min-h-[240px]`}
          >
            <StageViewport
              project={project}
              assets={assets}
              currentTimeMs={currentTimeMs}
              isPlaying={isPlaying}
              isLooping={isLooping}
              selectedClipId={selectedClipId}
              theme={theme}
              canUndo={historyPast.length > 0}
              canRedo={historyFuture.length > 0}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onToggleLoop={() => setIsLooping((l) => !l)}
              onSeek={handleSeek}
              onSelectClip={setSelectedClipId}
              onDragClipPosition={handleDragStagePosition}
              onToggleTheme={() =>
                setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
              }
              onUndo={handleUndo}
              onRedo={handleRedo}
            />
          </div>

          {/* Multi-Track Timeline (bottom half on desktop, or active on mobile 'timeline') */}
          <div
            className={`${
              mobilePane === 'stage' ? 'hidden md:flex' : 'flex'
            } flex-col flex-[0.95] min-h-[220px]`}
          >
            <TimelinePanel
              project={project}
              assets={assets}
              currentTimeMs={currentTimeMs}
              selectedClipId={selectedClipId}
              onSeek={handleSeek}
              onSelectClip={setSelectedClipId}
              onUpdateClip={handleUpdateClip}
              onSplitClip={handleSplitClip}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onToggleTrackFlag={handleToggleTrackFlag}
              onMoveTrackOrder={handleMoveTrackOrder}
              onAddTrack={handleAddTrack}
              onExtendDuration={(durationMs) =>
                commitProjectChange((prev) => ({...prev, durationMs}))
              }
            />
          </div>
        </div>

        {/* Right Property & Keyframe Inspector */}
        <div
          className={`${
            mobilePane === 'inspector' ? 'flex' : 'hidden'
          } ${
            tabletInspectorOpen ? 'md:flex' : 'md:hidden'
          } lg:flex flex-col min-h-0 flex-1 lg:flex-none md:absolute md:right-0 md:top-0 md:bottom-0 md:z-20 md:w-[min(100%,320px)] lg:static lg:w-auto`}
        >
          <InspectorPanel
            project={project}
            assets={assets}
            selectedClip={selectedClip}
            currentTimeMs={currentTimeMs}
            onUpdateProject={(patch) =>
              commitProjectChange((prev) => ({...prev, ...patch}))
            }
            onUpdateClip={handleUpdateClip}
            onOpenModal={setActiveModal}
          />
        </div>
      </main>

      {/* Mobile Bottom Thumb-Accessible Tab Switcher (<= 10% viewport height) */}
      <nav
        aria-label="Mobile workspace tabs"
        className="grid grid-cols-4 border-t md:hidden shrink-0"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {(
          [
            {id: 'stage', label: 'Stage', icon: Tv},
            {id: 'timeline', label: 'Timeline', icon: Layers},
            {id: 'assets', label: 'Assets', icon: FolderOpen},
            {id: 'inspector', label: 'Inspector', icon: Sliders},
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobilePane === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobilePane(tab.id)}
              className="flex flex-col items-center justify-center gap-1 py-2 min-h-11 text-[11px] font-medium cursor-pointer"
              style={{
                color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
              }}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Dialog Modals (Export, Batch Subtitles, Project JSON, MCP Server) */}
      <StudioModals
        activeModal={activeModal}
        project={project}
        assets={assets}
        storageKind={storageKind}
        exportProgress={exportProgress}
        onClose={() => setActiveModal('none')}
        onStartExport={handleStartExport}
        onUpdateProject={(nextProj) => commitProjectChange(() => nextProj)}
        onImportBundleJson={handleImportBundleJson}
        onExportBundleJson={handleExportBundleJson}
        onExportBundleZip={handleExportBundleZip}
        onImportBundleZip={handleImportBundleZip}
        oversizedAssets={oversizedAssets}
        onResetDemoProject={handleResetDemoProject}
      />

      <input
        ref={relinkInputRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file || !relinkTarget) return;
          const saved = await storageEngine.relinkAsset(relinkTarget, file, file.name);
          setAssets((prev) => prev.map((asset) => (asset.id === saved.id ? saved : asset)));
          setImportNotice(`Relinked "${saved.name}".`);
          setRelinkTarget(null);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => setTabletInspectorOpen((open) => !open)}
        className="hidden md:flex lg:hidden fixed right-3 bottom-16 z-30 min-h-11 px-3 rounded border text-xs font-medium cursor-pointer"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        {tabletInspectorOpen ? 'Hide Inspector' : 'Inspector'}
      </button>
    </div>
  );
}
