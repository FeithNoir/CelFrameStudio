import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
} from '@core/models/studio.model';
import type {EffectKind} from '@core/models/effect.model';
import {
  DEFAULT_PROJECT_ID,
  createBuiltInAssets,
  createBuiltInAssetsInMemory,
  createStarterAnimeProject,
} from '@core/entities/project.entity';
import {createAssetGroup, defaultStarterGroups, starterGroupIdForAsset} from '@core/entities/asset-group.entity';
import {createEffectClip} from '@core/entities/clip.entity';
import {applyThemeClass} from '@core/services/theme.service';
import {storageEngine} from '@core/services/storage.service';
import {looksLikeProjectBundleFile, sanitizeSvgMarkup, validateMediaMagicBytes} from '@core/services/security.service';
import {extractAudioPeaks, timelineAudioEngine} from '@core/services/audio.service';
import {collapseTrackPoses, mergeClipWithNext} from '@core/services/pose.service';
import {DEFAULT_TRANSFORM, parseSrtOrVtt} from '@core/services/keyframe.service';
import {TopBar, type ActiveModalKind} from '@pages/studio/components/top-toolbar/TopBar';
import {AssetBin} from '@pages/studio/components/asset-bin/AssetBin';
import {
  PlaybackWorkspace,
  type MobilePane,
  type PlaybackWorkspaceHandle,
} from '@pages/studio/components/PlaybackWorkspace';

const StudioModals = lazy(() => import('./components/export-modal/StudioModals'));

export default function StudioPage() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [project, setProject] = useState<Project>(() => createStarterAnimeProject());
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [storageKind, setStorageKind] = useState<StorageBackendKind>('indexeddb-only');
  const [isReady, setIsReady] = useState(false);

  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip_char_talk');
  const [activeModal, setActiveModal] = useState<ActiveModalKind>('none');
  const [mobilePane, setMobilePane] = useState<MobilePane>('stage');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [projectFilePrompt, setProjectFilePrompt] = useState<string | null>(null);
  const [pendingProjectFile, setPendingProjectFile] = useState<File | null>(null);
  const [relinkTarget, setRelinkTarget] = useState<AssetRecord | null>(null);
  const [tabletInspectorOpen, setTabletInspectorOpen] = useState(false);
  const [modalsMounted, setModalsMounted] = useState(false);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);
  const playbackRef = useRef<PlaybackWorkspaceHandle | null>(null);
  const playheadRef = useRef(0);
  const persistenceRef = useRef(true);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [historyPast, setHistoryPast] = useState<Project[]>([]);
  const [historyFuture, setHistoryFuture] = useState<Project[]>([]);

  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    status: 'idle',
    currentFrame: 0,
    totalFrames: 0,
    percent: 0,
    message: '',
  });

  useEffect(() => {
    if (activeModal !== 'none') setModalsMounted(true);
  }, [activeModal]);

  // Sync DORFic Light/Dark class on <html>
  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  // Bootstrap OPFS + IndexedDB & Starter Anime Scene
  useEffect(() => {
    let active = true;
    (async () => {
      try {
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

        let activeProj = {
          ...(savedProj ?? createStarterAnimeProject()),
          groups: (savedProj ?? createStarterAnimeProject()).groups ?? [],
        };
        if (activeProj.id === DEFAULT_PROJECT_ID && activeProj.groups.length === 0) {
          activeProj = {...activeProj, groups: defaultStarterGroups()};
          loadedAssets = loadedAssets.map((asset) => ({
            ...asset,
            groupId: asset.groupId ?? starterGroupIdForAsset(asset.id),
          }));
          for (const asset of loadedAssets) {
            if (asset.groupId) {
              try {
                await storageEngine.saveAsset(asset);
              } catch {
                // Keep in-memory grouping if persistence fails.
              }
            }
          }
        }
        if (!savedProj || activeProj.groups.length > 0) {
          await storageEngine.saveProject(activeProj);
        }

        if (!active) return;
        persistenceRef.current = true;
        setAssets(loadedAssets);
        setProject(activeProj);
        setIsReady(true);
      } catch {
        persistenceRef.current = false;
        let memoryAssets: AssetRecord[] = [];
        try {
          memoryAssets = await createBuiltInAssetsInMemory();
        } catch {
          memoryAssets = [];
        }
        if (!active) return;
        setAssets(memoryAssets);
        setProject({...createStarterAnimeProject(), groups: createStarterAnimeProject().groups ?? []});
        setImportNotice(
          'Browser storage is unavailable. The demo is running in memory and will reset when this tab reloads.'
        );
        setIsReady(true);
      }
    })();

    return () => {
      active = false;
      timelineAudioEngine.stopAll();
    };
  }, []);

  // Debounced auto-save to IndexedDB
  useEffect(() => {
    if (!isReady || !persistenceRef.current) return;
    const timer = setTimeout(() => {
      void storageEngine.saveProject(project).catch(() => {
        persistenceRef.current = false;
        setImportNotice(
          'Browser storage stopped responding. Further edits stay in memory until this tab reloads.'
        );
      });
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

  const handleImportFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    let importedCount = 0;
    setImportNotice(null);
    setProjectFilePrompt(null);

    for (const file of files) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (file.name.toLowerCase().endsWith('.zip') || ext === 'zip') {
        if (!persistenceRef.current) {
          setImportNotice('Workspace import needs browser storage. This demo session is running in memory.');
          continue;
        }
        try {
          const restored = await storageEngine.importProjectZip(file);
      setProject({...restored.project, groups: restored.project.groups ?? []});
      setAssets(restored.assets);
      playbackRef.current?.seek(0);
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
          const {executeMcpTool} = await import('@core/services/mcp-bridge.service');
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

      const incomingAsset: AssetRecord = {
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
      };

      let saved: AssetRecord;
      try {
        saved = persistenceRef.current
          ? await storageEngine.saveAsset(incomingAsset, fileToSave)
          : {...incomingAsset, srcUrl: URL.createObjectURL(fileToSave)};
      } catch {
        persistenceRef.current = false;
        saved = {...incomingAsset, srcUrl: URL.createObjectURL(fileToSave)};
        setImportNotice(
          'Browser storage is unavailable. Imported files stay in memory for this demo session.'
        );
      }

      setAssets((prev) => [saved, ...prev]);
      importedCount++;
    }

    if (importedCount > 0) {
      setImportNotice(
        persistenceRef.current
          ? `Imported ${importedCount} verified file(s) into ${storageKind === 'opfs-indexeddb' ? 'OPFS' : 'IndexedDB'}.`
          : `Imported ${importedCount} verified file(s) into memory for this demo session.`
      );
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
      startTimeMs: Math.round(playheadRef.current),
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
      startTimeMs: Math.round(playheadRef.current),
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
      startTimeMs: Math.round(playheadRef.current),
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

  const handleAddEffectClip = (kind: EffectKind) => {
    let overlayTrack = project.tracks.find((t) => t.kind === 'overlay');
    const nextTracks = [...project.tracks];
    if (!overlayTrack) {
      const maxZ = nextTracks.reduce((m, t) => Math.max(m, t.zIndex), 0);
      overlayTrack = {
        id: `track_ovr_${Date.now()}`,
        name: 'Effects & Overlays',
        kind: 'overlay',
        zIndex: maxZ + 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      };
      nextTracks.unshift(overlayTrack);
    }

    const newClip = createEffectClip(overlayTrack.id, kind, Math.round(playheadRef.current));
    commitProjectChange((prev) => ({
      ...prev,
      durationMs: Math.max(prev.durationMs, newClip.startTimeMs + newClip.durationMs),
      tracks: nextTracks,
      clips: [...prev.clips, newClip],
      updatedAt: Date.now(),
    }));
    setSelectedClipId(newClip.id);
  };

  const persistAsset = async (asset: AssetRecord) => {
    if (!persistenceRef.current) return asset;
    try {
      return await storageEngine.saveAsset(asset);
    } catch {
      persistenceRef.current = false;
      return asset;
    }
  };

  const handleAssignAssetGroup = async (assetId: string, groupId: string | undefined) => {
    const current = assets.find((asset) => asset.id === assetId);
    if (!current) return;
    const next = {...current, groupId};
    const saved = await persistAsset(next);
    setAssets((prev) => prev.map((asset) => (asset.id === assetId ? {...saved, srcUrl: asset.srcUrl} : asset)));
  };

  const handleCreateGroup = () => {
    commitProjectChange((prev) => {
      const order = (prev.groups ?? []).reduce((max, group) => Math.max(max, group.order), -1) + 1;
      return {
        ...prev,
        groups: [...(prev.groups ?? []), createAssetGroup(`Group ${order + 1}`, order)],
        updatedAt: Date.now(),
      };
    });
  };

  const handleRenameGroup = (groupId: string, name: string) => {
    commitProjectChange((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((group) =>
        group.id === groupId ? {...group, name: name.trim() || group.name} : group
      ),
      updatedAt: Date.now(),
    }));
  };

  const handleToggleGroup = (groupId: string) => {
    commitProjectChange((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((group) =>
        group.id === groupId ? {...group, collapsed: !group.collapsed} : group
      ),
      updatedAt: Date.now(),
    }));
  };

  const handleDeleteGroup = async (groupId: string) => {
    const affected = assets.filter((asset) => asset.groupId === groupId);
    for (const asset of affected) {
      const saved = await persistAsset({...asset, groupId: undefined});
      setAssets((prev) =>
        prev.map((item) => (item.id === asset.id ? {...saved, srcUrl: item.srcUrl, groupId: undefined} : item))
      );
    }
    commitProjectChange((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).filter((group) => group.id !== groupId),
      updatedAt: Date.now(),
    }));
  };

  const handleReorderGroup = (fromGroupId: string, toGroupId: string) => {
    commitProjectChange((prev) => {
      const sorted = [...(prev.groups ?? [])].sort((a, b) => a.order - b.order);
      const fromIndex = sorted.findIndex((group) => group.id === fromGroupId);
      const toIndex = sorted.findIndex((group) => group.id === toGroupId);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return prev;
      const next = [...sorted];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return {
        ...prev,
        groups: next.map((group, order) => ({...group, order})),
        updatedAt: Date.now(),
      };
    });
  };

  const handleMoveGroup = (groupId: string, direction: 'up' | 'down') => {
    commitProjectChange((prev) => {
      const sorted = [...(prev.groups ?? [])].sort((a, b) => a.order - b.order);
      const index = sorted.findIndex((group) => group.id === groupId);
      const swapWith = direction === 'up' ? index - 1 : index + 1;
      if (index < 0 || swapWith < 0 || swapWith >= sorted.length) return prev;
      const current = sorted[index];
      const other = sorted[swapWith];
      return {
        ...prev,
        groups: sorted.map((group) => {
          if (group.id === current.id) return {...group, order: other.order};
          if (group.id === other.id) return {...group, order: current.order};
          return group;
        }),
        updatedAt: Date.now(),
      };
    });
  };

  const handleDeleteAsset = async (asset: AssetRecord) => {
    if (persistenceRef.current) {
      try {
        await storageEngine.deleteAsset(asset);
      } catch {
        persistenceRef.current = false;
      }
    }
    if (asset.srcUrl?.startsWith('blob:')) URL.revokeObjectURL(asset.srcUrl);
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
      playheadRef.current <= clip.startTimeMs + 150 ||
      playheadRef.current >= clip.startTimeMs + clip.durationMs - 150
    ) {
      return;
    }
    const splitOffset = Math.round(playheadRef.current - clip.startTimeMs);
    const leftClip: Clip = {
      ...clip,
      durationMs: splitOffset,
      outPointMs: clip.inPointMs + splitOffset,
    };
    const rightClip: Clip = {
      ...clip,
      id: `clip_split_${Date.now()}`,
      startTimeMs: Math.round(playheadRef.current),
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

  const handleMergeClip = (clipId: string) => {
    const merged = mergeClipWithNext(project, clipId);
    if (!merged) {
      setImportNotice('Merge needs a contiguous clip of the same kind on this track.');
      return;
    }
    commitProjectChange(() => merged);
    setImportNotice('Merged the selected clip with the next contiguous clip.');
  };

  const handleCollapsePoses = (clipId: string) => {
    const clip = project.clips.find((item) => item.id === clipId);
    if (!clip) return;
    const collapsed = collapseTrackPoses(project, clip.trackId);
    if (!collapsed) {
      setImportNotice('Collapse poses needs contiguous image clips on the same track.');
      return;
    }
    const poseClip = collapsed.clips.find((item) => item.poseKeys?.length);
    commitProjectChange(() => collapsed);
    if (poseClip) setSelectedClipId(poseClip.id);
    setImportNotice('Collapsed contiguous pose clips into one pose sequence.');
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
    playbackRef.current?.pause();
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    const {runStudioExport} = await import('@core/services/exporter.service');
    await runStudioExport(project, assets, options, playheadRef.current, setExportProgress, controller.signal);
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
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
    if (!persistenceRef.current) {
      setImportNotice('Project files need browser storage. This demo session is running in memory.');
      return;
    }
    try {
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
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Could not export the project JSON bundle.');
    }
  };

  const handleExportBundleZip = async () => {
    if (!persistenceRef.current) {
      setImportNotice('ZIP workspaces need browser storage. This demo session is running in memory.');
      return;
    }
    try {
      const blob = await storageEngine.exportProjectZip(project, assets);
      downloadBlob(
        blob,
        `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.celframe.zip`
      );
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Could not export the ZIP workspace.');
    }
  };

  const handleImportBundleJson = async (jsonText: string) => {
    if (!persistenceRef.current) {
      setImportNotice('Project import needs browser storage. This demo session is running in memory.');
      return;
    }
    try {
      const restored = await storageEngine.importProjectBundle(jsonText);
      setProject({...restored.project, groups: restored.project.groups ?? []});
      setAssets(restored.assets);
      playbackRef.current?.seek(0);
      setSelectedClipId(null);
      const missing = restored.assets.filter((asset) => asset.missing);
      setImportNotice(
        missing.length > 0
          ? `Imported project with ${missing.length} missing asset(s). Use Relink File... to restore media.`
          : 'Imported project bundle successfully.'
      );
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Invalid project JSON bundle.');
    }
  };

  const handleImportBundleZip = async (blob: Blob) => {
    if (!persistenceRef.current) {
      setImportNotice('Workspace import needs browser storage. This demo session is running in memory.');
      return;
    }
    try {
      const restored = await storageEngine.importProjectZip(blob);
      setProject({...restored.project, groups: restored.project.groups ?? []});
      setAssets(restored.assets);
      playbackRef.current?.seek(0);
      setSelectedClipId(null);
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : 'Invalid project ZIP archive.');
    }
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
    let builtInAssets: AssetRecord[];
    try {
      builtInAssets = persistenceRef.current
        ? await createBuiltInAssets()
        : await createBuiltInAssetsInMemory();
      if (persistenceRef.current) await storageEngine.saveProject(starter);
    } catch {
      persistenceRef.current = false;
      builtInAssets = await createBuiltInAssetsInMemory();
      setImportNotice(
        'Browser storage is unavailable. The starter scene was restored in memory for this demo session.'
      );
    }
    setAssets(builtInAssets);
    setProject({...starter, groups: starter.groups ?? []});
    playbackRef.current?.seek(0);
    setSelectedClipId('clip_char_talk');
  };

  const oversizedAssets = useMemo(() => storageEngine.listOversizedAssets(assets), [assets]);

  return (
    <div
      className="h-dvh w-screen flex flex-col overflow-clip"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <TopBar
        activeModal={activeModal}
        onOpenModal={setActiveModal}
        onFocusStage={() => setActiveModal('none')}
      />

      {/* Main Responsive Workstation Grid */}
      <main className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)_310px] relative">
        {/* Left Asset Bin (Desktop/tablet visible or Mobile 'assets' tab) */}
        <div
          className={`${
            mobilePane === 'assets' ? 'flex' : 'hidden'
          } md:flex flex-col min-h-0 min-w-0 flex-1 md:flex-none`}
        >
          <AssetBin
            assets={assets}
            groups={project.groups ?? []}
            onImportFiles={handleImportFiles}
            onInsertAssetClip={handleInsertAssetClip}
            onAddSubtitleClip={handleAddSubtitleClip}
            onAddHtmlClip={handleAddHtmlClip}
            onAddEffectClip={handleAddEffectClip}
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
            onCreateGroup={handleCreateGroup}
            onRenameGroup={handleRenameGroup}
            onToggleGroup={handleToggleGroup}
            onDeleteGroup={(groupId) => {
              void handleDeleteGroup(groupId);
            }}
            onMoveGroup={handleMoveGroup}
            onReorderGroup={handleReorderGroup}
            onAssignAssetGroup={(assetId, groupId) => {
              void handleAssignAssetGroup(assetId, groupId);
            }}
          />
        </div>

        <PlaybackWorkspace
          ref={playbackRef}
          project={project}
          assets={assets}
          theme={theme}
          selectedClipId={selectedClipId}
          canUndo={historyPast.length > 0}
          canRedo={historyFuture.length > 0}
          mobilePane={mobilePane}
          tabletInspectorOpen={tabletInspectorOpen}
          playheadRef={playheadRef}
          onSelectClip={setSelectedClipId}
          onDragClipPosition={handleDragStagePosition}
          onToggleTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onUpdateClip={handleUpdateClip}
          onSplitClip={handleSplitClip}
          onDuplicateClip={handleDuplicateClip}
          onDeleteClip={handleDeleteClip}
          onMergeClip={handleMergeClip}
          onCollapsePoses={handleCollapsePoses}
          onToggleTrackFlag={handleToggleTrackFlag}
          onMoveTrackOrder={handleMoveTrackOrder}
          onAddTrack={handleAddTrack}
          onExtendDuration={(durationMs) =>
            commitProjectChange((prev) => ({...prev, durationMs}))
          }
          onUpdateProject={(patch) =>
            commitProjectChange((prev) => ({...prev, ...patch}))
          }
          onOpenModal={setActiveModal}
        />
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
      {modalsMounted && (
        <Suspense fallback={null}>
          <StudioModals
            activeModal={activeModal}
            project={project}
            assets={assets}
            storageKind={storageKind}
            exportProgress={exportProgress}
            onClose={() => setActiveModal('none')}
            onStartExport={handleStartExport}
            onCancelExport={handleCancelExport}
            onUpdateProject={(nextProj) => commitProjectChange(() => nextProj)}
            onImportBundleJson={handleImportBundleJson}
            onExportBundleJson={handleExportBundleJson}
            onExportBundleZip={handleExportBundleZip}
            onImportBundleZip={handleImportBundleZip}
            oversizedAssets={oversizedAssets}
            onResetDemoProject={handleResetDemoProject}
          />
        </Suspense>
      )}

      <input
        ref={relinkInputRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file || !relinkTarget) return;
          let saved: AssetRecord;
          try {
            saved = persistenceRef.current
              ? await storageEngine.relinkAsset(relinkTarget, file, file.name)
              : {
                  ...relinkTarget,
                  name: file.name || relinkTarget.name,
                  mimeType: file.type || relinkTarget.mimeType,
                  sizeBytes: file.size,
                  missing: false,
                  srcUrl: URL.createObjectURL(file),
                };
          } catch {
            persistenceRef.current = false;
            saved = {
              ...relinkTarget,
              name: file.name || relinkTarget.name,
              mimeType: file.type || relinkTarget.mimeType,
              sizeBytes: file.size,
              missing: false,
              srcUrl: URL.createObjectURL(file),
            };
          }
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
