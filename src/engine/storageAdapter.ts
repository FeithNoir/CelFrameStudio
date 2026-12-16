import {z} from 'zod';
import type {
  AssetRecord,
  PortableProjectBundle,
  Project,
  StorageBackendKind,
} from '../types/studio';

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

const ClipSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  name: z.string(),
  kind: z.enum(['image', 'gif', 'video', 'audio', 'subtitle', 'html']),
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
  updatedAt: z.number(),
});

export const PortableBundleSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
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
      createdAt: z.number(),
      embeddedDataUrl: z.string().optional(),
      srcUrl: z.string().optional(),
    })
  ),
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
  exportProjectBundle(
    project: Project,
    assets: AssetRecord[],
    embedSmallAssets: boolean
  ): Promise<PortableProjectBundle>;
  importProjectBundle(
    jsonText: string
  ): Promise<{project: Project; assets: AssetRecord[]}>;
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
    return (result as Project | undefined) ?? null;
  }

  async saveAsset(asset: AssetRecord, blob?: Blob): Promise<AssetRecord> {
    const db = await this.ensureDb();
    let opfsPath = asset.opfsPath;
    let srcUrl = asset.srcUrl;

    if (blob) {
      const safeFileName = `${asset.id}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      if (this.opfsDir) {
        try {
          const handle = await this.opfsDir.getFileHandle(safeFileName, {create: true});
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          opfsPath = safeFileName;
        } catch {
          // Fallback to IndexedDB blob store
          const btx = db.transaction(STORE_BLOBS, 'readwrite');
          await idbReq(btx.objectStore(STORE_BLOBS).put({id: asset.id, blob}));
        }
      } else {
        const btx = db.transaction(STORE_BLOBS, 'readwrite');
        await idbReq(btx.objectStore(STORE_BLOBS).put({id: asset.id, blob}));
      }
      srcUrl = URL.createObjectURL(blob);
    }

    const storedRecord: AssetRecord = {
      ...asset,
      opfsPath,
      // Do not persist ephemeral blob: URLs across sessions; store metadata only
      srcUrl: asset.isBuiltIn ? asset.srcUrl : undefined,
    };

    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    await idbReq(tx.objectStore(STORE_ASSETS).put(storedRecord));

    return {...storedRecord, srcUrl};
  }

  async loadAllAssets(): Promise<AssetRecord[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const records = (await idbReq(tx.objectStore(STORE_ASSETS).getAll())) as AssetRecord[];
    const hydrated: AssetRecord[] = [];

    for (const rec of records) {
      if (rec.isBuiltIn && rec.srcUrl) {
        hydrated.push(rec);
        continue;
      }
      const blob = await this.getAssetBlob(rec);
      hydrated.push({
        ...rec,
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

  async exportProjectBundle(
    project: Project,
    assets: AssetRecord[],
    embedSmallAssets: boolean
  ): Promise<PortableProjectBundle> {
    const serializedAssets: PortableProjectBundle['assets'] = [];

    for (const asset of assets) {
      const {srcUrl, ...rest} = asset;
      let embeddedDataUrl: string | undefined;
      if (embedSmallAssets && asset.sizeBytes <= 4 * 1024 * 1024) {
        const blob = await this.getAssetBlob(asset);
        if (blob) {
          embeddedDataUrl = await blobToDataUrl(blob);
        }
      }
      serializedAssets.push({
        ...rest,
        srcUrl: asset.isBuiltIn ? srcUrl : undefined,
        embeddedDataUrl,
      });
    }

    return {
      schemaVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      project,
      assets: serializedAssets,
    };
  }

  async importProjectBundle(
    jsonText: string
  ): Promise<{project: Project; assets: AssetRecord[]}> {
    const parsedRaw = JSON.parse(jsonText);
    const parsed = PortableBundleSchema.parse(parsedRaw);

    const restoredAssets: AssetRecord[] = [];
    for (const item of parsed.assets) {
      const {embeddedDataUrl, ...meta} = item;
      let blob: Blob | undefined;
      if (embeddedDataUrl && embeddedDataUrl.startsWith('data:')) {
        blob = await dataUrlToBlob(embeddedDataUrl);
      }
      const saved = await this.saveAsset(meta, blob);
      restoredAssets.push(saved);
    }

    await this.saveProject(parsed.project);
    return {project: parsed.project, assets: restoredAssets};
  }
}

export const storageEngine = new WebStorageEngine();
