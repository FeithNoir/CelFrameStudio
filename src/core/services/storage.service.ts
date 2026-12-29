import {z} from 'zod';
import type {
  AssetRecord,
  BundleExportMode,
  OversizedAssetInfo,
  PortableProjectBundle,
  Project,
  StorageBackendKind,
} from '@core/models/studio.model';
import {EMBED_ASSET_THRESHOLD_BYTES} from '@core/models/studio.model';
import {createZipArchive, readZipArchive} from './zip-archive.service';
import {sanitizeEffectSpec, sanitizeProjectEffects} from '../effects/effect-params';
import type {EffectSpec} from '../models/effect.model';

const DB_NAME = 'celframe_studio_v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const STORE_BLOBS = 'blobs_fallback';
const OPFS_DIR = 'celframe_assets';

const TransformSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number(),
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  blur: z.number().min(0),
  brightness: z.number(),
  contrast: z.number(),
  saturate: z.number(),
  volume: z.number().min(0).max(2),
});

const KeyframeSchema = z.object({
  id: z.string(),
  timeMs: z.number().min(0),
  easing: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut', 'step']),
  values: TransformSchema.partial(),
});

const SubtitleStyleSchema = z.object({
  text: z.string(),
  fontFamily: z.string(),
  fontSize: z.number().positive(),
  fontWeight: z.number(),
  color: z.string(),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0),
  shadowColor: z.string(),
  shadowBlur: z.number().min(0),
  shadowOffsetY: z.number(),
  backgroundColor: z.string(),
  textAlign: z.enum(['left', 'center', 'right']),
  letterSpacing: z.number(),
  lineHeight: z.number(),
});

const NameplateSchema = z.object({
  enabled: z.boolean(),
  title: z.string(),
  role: z.string(),
  side: z.enum(['left', 'right']),
});

const EffectSpecSchema = z.object({
  effect: z.enum([
    'emblem-3d',
    'fx-particles',
    'fx-floor-shader',
    'fx-backdrop',
    'title-impact',
    'title-fire-sweep',
    'card-parchment',
    'ornament-parchment',
    'overlay-fight-hud',
  ]),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  seed: z.number().optional(),
  sourceAssetId: z.string().optional(),
  transparentBackground: z.boolean().optional(),
}).transform((spec) => sanitizeEffectSpec(spec as EffectSpec));

const AssetGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  collapsed: z.boolean(),
  order: z.number(),
});

const ClipSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  name: z.string(),
  kind: z.enum(['image', 'gif', 'video', 'audio', 'subtitle', 'html', 'effect']),
  assetId: z.string().optional(),
  startTimeMs: z.number().min(0),
  durationMs: z.number().positive(),
  inPointMs: z.number().min(0),
  outPointMs: z.number().min(0),
  baseTransform: TransformSchema,
  keyframes: z.array(KeyframeSchema),
  cssPreset: z.enum([
    'none',
    'anime-subtitle-pop',
    'character-entrance',
    'character-bounce',
    'slow-zoom',
    'parallax-drift',
    'cinematic-fade',
    'shake-impact',
  ]),
  cssPresetDurationMs: z.number().positive(),
  blendMode: z.enum(['normal', 'multiply', 'screen', 'overlay']),
  subtitle: SubtitleStyleSchema.optional(),
  htmlContent: z.string().optional(),
  cssFilterCustom: z.string().optional(),
  loopToSequenceEnd: z.boolean().optional(),
  loopCount: z.number().int().min(0).optional(),
  fadeInMs: z.number().min(0).optional(),
  fadeOutMs: z.number().min(0).optional(),
  loopCrossfadeMs: z.number().min(0).optional(),
  framingPreset: z
    .enum(['full-body-center', 'half-body-left', 'half-body-center', 'half-body-right', 'bust-bottom'])
    .optional(),
  nameplate: NameplateSchema.optional(),
  effect: EffectSpecSchema.optional(),
});

const TrackSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['background', 'character', 'subtitle', 'overlay', 'audio']),
  zIndex: z.number(),
  muted: z.boolean(),
  solo: z.boolean(),
  locked: z.boolean(),
  visible: z.boolean(),
});

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().int().positive(),
  durationMs: z.number().positive(),
  backgroundColor: z.string(),
  transparentStage: z.boolean(),
  tracks: z.array(TrackSchema),
  clips: z.array(ClipSchema),
  groups: z.array(AssetGroupSchema).default([]),
  updatedAt: z.number(),
});

export const PortableBundleSchema = z.object({
  schemaVersion: z.union([z.literal('1.0.0'), z.literal('1.1.0'), z.literal('1.2.0')]),
  exportedAt: z.string(),
  project: ProjectSchema,
  assets: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(['image', 'gif', 'video', 'audio', 'font', 'svg']),
      mimeType: z.string(),
      sizeBytes: z.number(),
      width: z.number().optional(),
      height: z.number().optional(),
      durationMs: z.number().optional(),
      opfsPath: z.string().optional(),
      waveformPeaks: z.array(z.number()).optional(),
      fontFamily: z.string().optional(),
      isBuiltIn: z.boolean().optional(),
      missing: z.boolean().optional(),
      createdAt: z.number(),
      groupId: z.string().optional(),
      embeddedDataUrl: z.string().optional(),
      srcUrl: z.string().optional(),
      archivePath: z.string().optional(),
    })
  ),
  largeAssetManifest: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        sizeBytes: z.number(),
        reason: z.enum(['exceeds-inline-threshold', 'external-reference']),
      })
    )
    .optional(),
});

export interface StorageEngineAdapter {
  readonly backendKind: StorageBackendKind;
  init(): Promise<void>;
  saveProject(project: Project): Promise<void>;
  loadProject(projectId: string): Promise<Project | null>;
  saveAsset(asset: AssetRecord, blob?: Blob): Promise<AssetRecord>;
  loadAllAssets(): Promise<AssetRecord[]>;
  getAssetBlob(asset: AssetRecord): Promise<Blob | null>;
  deleteAsset(asset: AssetRecord): Promise<void>;
  listOversizedAssets(assets: AssetRecord[]): OversizedAssetInfo[];
  exportProjectBundle(
    project: Project,
    assets: AssetRecord[],
    mode: BundleExportMode | boolean
  ): Promise<PortableProjectBundle>;
  exportProjectZip(project: Project, assets: AssetRecord[]): Promise<Blob>;
  importProjectBundle(
    jsonText: string
  ): Promise<{project: Project; assets: AssetRecord[]}>;
  importProjectZip(blob: Blob): Promise<{project: Project; assets: AssetRecord[]}>;
  relinkAsset(asset: AssetRecord, file: Blob, fileName?: string): Promise<AssetRecord>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, {keyPath: 'id'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbReq<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

function normalizeExportMode(mode: BundleExportMode | boolean): BundleExportMode {
  if (mode === true) return 'embed-inline';
  if (mode === false) return 'external-refs';
  return mode;
}

async function compressAudioBlob(blob: Blob, mimeType: string): Promise<Blob> {
  if (!mimeType.startsWith('audio/') && blob.type && !blob.type.startsWith('audio/')) {
    return blob;
  }
  if (typeof MediaRecorder === 'undefined') return blob;

  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return blob;

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
    const dest = ctx.createMediaStreamDestination();
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(dest);

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    const mime = mimeCandidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mime) return blob;

    const recorder = new MediaRecorder(dest.stream, {mimeType: mime, audioBitsPerSecond: 128000});
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const stopped = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, {type: mime}));
    });
    recorder.start();
    source.start();
    await new Promise((resolve) => {
      source.onended = resolve;
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    recorder.stop();
    const compressed = await stopped;
    return compressed.size > 0 && compressed.size < blob.size ? compressed : blob;
  } catch {
    return blob;
  } finally {
    await ctx.close();
  }
}

export class WebStorageEngine implements StorageEngineAdapter {
  private db: IDBDatabase | null = null;
  private opfsDir: FileSystemDirectoryHandle | null = null;
  public backendKind: StorageBackendKind = 'indexeddb-only';

  async init(): Promise<void> {
    if (!this.db) {
      this.db = await openDatabase();
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
        const root = await navigator.storage.getDirectory();
        this.opfsDir = await root.getDirectoryHandle(OPFS_DIR, {create: true});
        this.backendKind = 'opfs-indexeddb';
      }
    } catch {
      this.opfsDir = null;
      this.backendKind = 'indexeddb-only';
    }
  }

  private async ensureDb(): Promise<IDBDatabase> {
    if (!this.db) await this.init();
    if (!this.db) throw new Error('IndexedDB unavailable.');
    return this.db;
  }

  async saveProject(project: Project): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    await idbReq(tx.objectStore(STORE_PROJECTS).put({...project, updatedAt: Date.now()}));
  }

  async loadProject(projectId: string): Promise<Project | null> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const result = await idbReq(tx.objectStore(STORE_PROJECTS).get(projectId));
    if (!result) return null;
    const project = result as Project;
    return sanitizeProjectEffects({
      ...project,
      groups: Array.isArray(project.groups) ? project.groups : [],
    });
  }

  async saveAsset(asset: AssetRecord, blob?: Blob): Promise<AssetRecord> {
    const db = await this.ensureDb();
    let opfsPath = asset.opfsPath;
    let srcUrl = asset.srcUrl;
    let missing = Boolean(asset.missing);

    if (blob) {
      missing = false;
      const safeFileName = `${asset.id}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      if (this.opfsDir) {
        try {
          const handle = await this.opfsDir.getFileHandle(safeFileName, {create: true});
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          opfsPath = safeFileName;
        } catch {
          const btx = db.transaction(STORE_BLOBS, 'readwrite');
          await idbReq(btx.objectStore(STORE_BLOBS).put({id: asset.id, blob}));
        }
      } else {
        const btx = db.transaction(STORE_BLOBS, 'readwrite');
        await idbReq(btx.objectStore(STORE_BLOBS).put({id: asset.id, blob}));
      }
      srcUrl = URL.createObjectURL(blob);
    } else if (!asset.isBuiltIn && !asset.srcUrl) {
      missing = true;
    }

    const storedRecord: AssetRecord = {
      ...asset,
      opfsPath,
      missing,
      srcUrl: asset.isBuiltIn ? asset.srcUrl : undefined,
    };

    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    await idbReq(tx.objectStore(STORE_ASSETS).put(storedRecord));

    return {...storedRecord, srcUrl: missing ? undefined : srcUrl};
  }

  async loadAllAssets(): Promise<AssetRecord[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const records = (await idbReq(tx.objectStore(STORE_ASSETS).getAll())) as AssetRecord[];
    const hydrated: AssetRecord[] = [];

    for (const rec of records) {
      if (rec.isBuiltIn && rec.srcUrl) {
        hydrated.push({...rec, missing: false});
        continue;
      }
      const blob = await this.getAssetBlob(rec);
      hydrated.push({
        ...rec,
        missing: !blob && !rec.srcUrl,
        srcUrl: blob ? URL.createObjectURL(blob) : rec.srcUrl,
      });
    }
    return hydrated;
  }

  async getAssetBlob(asset: AssetRecord): Promise<Blob | null> {
    if (asset.opfsPath && this.opfsDir) {
      try {
        const handle = await this.opfsDir.getFileHandle(asset.opfsPath);
        return await handle.getFile();
      } catch {
        // Fallback check IndexedDB
      }
    }
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const row = (await idbReq(tx.objectStore(STORE_BLOBS).get(asset.id))) as
      | {id: string; blob: Blob}
      | undefined;
    if (row?.blob) return row.blob;

    if (asset.srcUrl) {
      try {
        const res = await fetch(asset.srcUrl);
        if (res.ok) return await res.blob();
      } catch {
        return null;
      }
    }
    return null;
  }

  async deleteAsset(asset: AssetRecord): Promise<void> {
    const db = await this.ensureDb();
    if (asset.opfsPath && this.opfsDir) {
      try {
        await this.opfsDir.removeEntry(asset.opfsPath);
      } catch {
        // ignore missing OPFS entry
      }
    }
    const tx = db.transaction([STORE_ASSETS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_ASSETS).delete(asset.id);
    tx.objectStore(STORE_BLOBS).delete(asset.id);
  }

  listOversizedAssets(assets: AssetRecord[]): OversizedAssetInfo[] {
    return assets
      .filter((asset) => !asset.isBuiltIn && asset.sizeBytes > EMBED_ASSET_THRESHOLD_BYTES)
      .map((asset) => ({
        id: asset.id,
        name: asset.name,
        sizeBytes: asset.sizeBytes,
        kind: asset.kind,
      }));
  }

  async exportProjectBundle(
    project: Project,
    assets: AssetRecord[],
    mode: BundleExportMode | boolean
  ): Promise<PortableProjectBundle> {
    const exportMode = normalizeExportMode(mode);
    const serializedAssets: PortableProjectBundle['assets'] = [];
    const largeAssetManifest: NonNullable<PortableProjectBundle['largeAssetManifest']> = [];

    for (const asset of assets) {
      const {srcUrl, ...rest} = asset;
      let workingBlob = await this.getAssetBlob(asset);
      let workingAsset = rest;

      if (exportMode === 'compress-audio' && workingBlob && asset.kind === 'audio') {
        const compressed = await compressAudioBlob(workingBlob, asset.mimeType);
        if (compressed !== workingBlob) {
          workingBlob = compressed;
          workingAsset = {
            ...rest,
            mimeType: compressed.type || 'audio/webm',
            sizeBytes: compressed.size,
            name: asset.name.replace(/\.[^.]+$/, '.webm'),
          };
        }
      }

      let embeddedDataUrl: string | undefined;
      const canEmbed =
        (exportMode === 'embed-inline' || exportMode === 'compress-audio') &&
        workingAsset.sizeBytes <= EMBED_ASSET_THRESHOLD_BYTES;

      if (canEmbed && workingBlob) {
        embeddedDataUrl = await blobToDataUrl(workingBlob);
      } else if (
        (exportMode === 'embed-inline' || exportMode === 'compress-audio') &&
        workingAsset.sizeBytes > EMBED_ASSET_THRESHOLD_BYTES
      ) {
        largeAssetManifest.push({
          id: asset.id,
          name: workingAsset.name,
          sizeBytes: workingAsset.sizeBytes,
          reason: 'exceeds-inline-threshold',
        });
      } else if (exportMode === 'external-refs') {
        largeAssetManifest.push({
          id: asset.id,
          name: workingAsset.name,
          sizeBytes: workingAsset.sizeBytes,
          reason: 'external-reference',
        });
      }

      serializedAssets.push({
        ...workingAsset,
        srcUrl: asset.isBuiltIn ? srcUrl : undefined,
        embeddedDataUrl,
        missing: !embeddedDataUrl && !asset.isBuiltIn,
      });
    }

    return {
      schemaVersion: '1.2.0',
      exportedAt: new Date().toISOString(),
      project: {...project, groups: project.groups ?? []},
      assets: serializedAssets,
      largeAssetManifest: largeAssetManifest.length > 0 ? largeAssetManifest : undefined,
    };
  }

  async exportProjectZip(project: Project, assets: AssetRecord[]): Promise<Blob> {
    const serializedAssets: PortableProjectBundle['assets'] = [];
    const zipEntries: Array<{path: string; data: Uint8Array}> = [];

    for (const asset of assets) {
      const {srcUrl, ...rest} = asset;
      const blob = await this.getAssetBlob(asset);
      const archivePath = blob
        ? `assets/${asset.id}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        : undefined;
      if (blob && archivePath) {
        zipEntries.push({path: archivePath, data: new Uint8Array(await blob.arrayBuffer())});
      }
      serializedAssets.push({
        ...rest,
        srcUrl: asset.isBuiltIn ? srcUrl : undefined,
        archivePath,
        missing: !blob && !asset.isBuiltIn,
      });
    }

    const bundle: PortableProjectBundle = {
      schemaVersion: '1.2.0',
      exportedAt: new Date().toISOString(),
      project: {...project, groups: project.groups ?? []},
      assets: serializedAssets,
    };
    zipEntries.unshift({
      path: 'project.celframe.json',
      data: new TextEncoder().encode(JSON.stringify(bundle, null, 2)),
    });
    return createZipArchive(zipEntries);
  }

  async importProjectBundle(
    jsonText: string
  ): Promise<{project: Project; assets: AssetRecord[]}> {
    const parsedRaw = JSON.parse(jsonText);
    const parsed = PortableBundleSchema.parse(parsedRaw);

    const restoredAssets: AssetRecord[] = [];
    for (const item of parsed.assets) {
      const {embeddedDataUrl, archivePath: _archivePath, ...meta} = item;
      let blob: Blob | undefined;
      if (embeddedDataUrl && embeddedDataUrl.startsWith('data:')) {
        blob = await dataUrlToBlob(embeddedDataUrl);
      }
      const saved = await this.saveAsset(
        {
          ...meta,
          missing: !blob && !meta.isBuiltIn && !meta.srcUrl,
        },
        blob
      );
      restoredAssets.push(saved);
    }

    const project = sanitizeProjectEffects({...parsed.project, groups: parsed.project.groups ?? []});
    await this.saveProject(project);
    return {project, assets: restoredAssets};
  }

  async importProjectZip(blob: Blob): Promise<{project: Project; assets: AssetRecord[]}> {
    const entries = await readZipArchive(blob);
    const manifest = entries.find((entry) => entry.path.endsWith('.celframe.json') || entry.path.endsWith('.json'));
    if (!manifest) {
      throw new Error('ZIP archive is missing project.celframe.json.');
    }
    const parsed = PortableBundleSchema.parse(JSON.parse(new TextDecoder().decode(manifest.data)));
    const byPath = new Map(entries.map((entry) => [entry.path, entry.data]));

    const restoredAssets: AssetRecord[] = [];
    for (const item of parsed.assets) {
      const {embeddedDataUrl, archivePath, ...meta} = item;
      let assetBlob: Blob | undefined;
      if (archivePath && byPath.has(archivePath)) {
        const bytes = byPath.get(archivePath)!;
        assetBlob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: meta.mimeType,
        });
      } else if (embeddedDataUrl && embeddedDataUrl.startsWith('data:')) {
        assetBlob = await dataUrlToBlob(embeddedDataUrl);
      }
      const saved = await this.saveAsset(
        {
          ...meta,
          missing: !assetBlob && !meta.isBuiltIn && !meta.srcUrl,
        },
        assetBlob
      );
      restoredAssets.push(saved);
    }

    const project = sanitizeProjectEffects({...parsed.project, groups: parsed.project.groups ?? []});
    await this.saveProject(project);
    return {project, assets: restoredAssets};
  }

  async relinkAsset(asset: AssetRecord, file: Blob, fileName?: string): Promise<AssetRecord> {
    return this.saveAsset(
      {
        ...asset,
        name: fileName || asset.name,
        sizeBytes: file.size,
        mimeType: file.type || asset.mimeType,
        missing: false,
      },
      file
    );
  }
}

export const storageEngine = new WebStorageEngine();
