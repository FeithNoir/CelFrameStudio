import type {AssetRecord, Project} from '@core/models/studio.model';
import {defaultStarterGroups} from './asset-group.entity';
import {buildAnimeHeroineSvg, svgToDataUrl} from '../services/character-rig.service';
import {createStarterAnimeWavBlobs, extractAudioPeaks} from '../services/audio.service';
import {DEFAULT_TRANSFORM} from '../services/keyframe.service';
import {storageEngine} from '../services/storage.service';

export const DEFAULT_PROJECT_ID = 'proj_anime_classroom_scene';

async function buildBuiltInAssetRecords(): Promise<{
  assets: AssetRecord[];
  bgmBlob: Blob;
  voiceBlob: Blob;
}> {
  const now = Date.now();
  const talkSvg = buildAnimeHeroineSvg('talk');
  const smileSvg = buildAnimeHeroineSvg('smile');

  const {bgmBlob, voiceBlob} = createStarterAnimeWavBlobs();
  const [bgmMeta, voiceMeta] = await Promise.all([
    extractAudioPeaks(bgmBlob, 88),
    extractAudioPeaks(voiceBlob, 64),
  ]);

  const bgmAssetRaw: AssetRecord = {
    id: 'asset_ambient_bgm',
    name: 'ambient_bgm.wav',
    kind: 'audio',
    mimeType: 'audio/wav',
    sizeBytes: bgmBlob.size,
    durationMs: bgmMeta.durationMs,
    waveformPeaks: bgmMeta.peaks,
    isBuiltIn: true,
    createdAt: now,
    groupId: 'group_audio',
  };

  const voiceAssetRaw: AssetRecord = {
    id: 'asset_voice_line_01',
    name: 'voice_line_01.wav',
    kind: 'audio',
    mimeType: 'audio/wav',
    sizeBytes: voiceBlob.size,
    durationMs: voiceMeta.durationMs,
    waveformPeaks: voiceMeta.peaks,
    isBuiltIn: true,
    createdAt: now,
    groupId: 'group_audio',
  };

  const staticAssets: AssetRecord[] = [
    {
      id: 'asset_classroom_sunset',
      name: 'classroom_sunset.jpg',
      kind: 'image',
      mimeType: 'image/jpeg',
      sizeBytes: 342000,
      width: 1920,
      height: 1080,
      srcUrl: '/src/assets/images/anime_classroom_sunset_1797429921807.jpg',
      isBuiltIn: true,
      createdAt: now,
      groupId: 'group_backgrounds',
    },
    {
      id: 'asset_shrine_twilight',
      name: 'shrine_twilight.jpg',
      kind: 'image',
      mimeType: 'image/jpeg',
      sizeBytes: 368000,
      width: 1920,
      height: 1080,
      srcUrl: '/src/assets/images/anime_shrine_twilight_1797429920237.jpg',
      isBuiltIn: true,
      createdAt: now,
      groupId: 'group_backgrounds',
    },
    {
      id: 'asset_rooftop_night',
      name: 'rooftop_night.jpg',
      kind: 'image',
      mimeType: 'image/jpeg',
      sizeBytes: 355000,
      width: 1920,
      height: 1080,
      srcUrl: '/src/assets/images/anime_rooftop_night_1797429921300.jpg',
      isBuiltIn: true,
      createdAt: now,
      groupId: 'group_backgrounds',
    },
    {
      id: 'asset_heroine_talk',
      name: 'heroine_talk.svg',
      kind: 'svg',
      mimeType: 'image/svg+xml',
      sizeBytes: talkSvg.length,
      width: 500,
      height: 680,
      srcUrl: svgToDataUrl(talkSvg),
      isBuiltIn: true,
      createdAt: now,
      groupId: 'group_characters',
    },
    {
      id: 'asset_heroine_smile',
      name: 'heroine_smile.svg',
      kind: 'svg',
      mimeType: 'image/svg+xml',
      sizeBytes: smileSvg.length,
      width: 500,
      height: 680,
      srcUrl: svgToDataUrl(smileSvg),
      isBuiltIn: true,
      createdAt: now,
      groupId: 'group_characters',
    },
    voiceAssetRaw,
    bgmAssetRaw,
  ];

  return {assets: staticAssets, bgmBlob, voiceBlob};
}

export async function createBuiltInAssetsInMemory(): Promise<AssetRecord[]> {
  const {assets, bgmBlob, voiceBlob} = await buildBuiltInAssetRecords();
  return assets.map((asset) => {
    if (asset.id === 'asset_ambient_bgm') {
      return {...asset, srcUrl: URL.createObjectURL(bgmBlob)};
    }
    if (asset.id === 'asset_voice_line_01') {
      return {...asset, srcUrl: URL.createObjectURL(voiceBlob)};
    }
    return asset;
  });
}

export async function createBuiltInAssets(): Promise<AssetRecord[]> {
  const {assets, bgmBlob, voiceBlob} = await buildBuiltInAssetRecords();
  const saved: AssetRecord[] = [];

  for (const asset of assets) {
    if (asset.id === 'asset_ambient_bgm') {
      saved.push(await storageEngine.saveAsset(asset, bgmBlob));
    } else if (asset.id === 'asset_voice_line_01') {
      saved.push(await storageEngine.saveAsset(asset, voiceBlob));
    } else {
      await storageEngine.saveAsset(asset);
      saved.push(asset);
    }
  }

  return saved;
}

export function createStarterAnimeProject(): Project {
  return {
    id: DEFAULT_PROJECT_ID,
    name: 'Episode 01 — Golden Hour Classroom',
    width: 1920,
    height: 1080,
    fps: 30,
    durationMs: 10000,
    backgroundColor: '#101215',
    transparentStage: false,
    groups: defaultStarterGroups(),
    updatedAt: Date.now(),
    tracks: [
      {
        id: 'track_subtitles',
        name: 'Anime Subtitles',
        kind: 'subtitle',
        zIndex: 4,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      },
      {
        id: 'track_character',
        name: 'Character Rig',
        kind: 'character',
        zIndex: 3,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      },
      {
        id: 'track_background',
        name: 'Background Scenery',
        kind: 'background',
        zIndex: 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      },
      {
        id: 'track_audio_voice',
        name: 'Dialogue / SFX',
        kind: 'audio',
        zIndex: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      },
      {
        id: 'track_audio_bgm',
        name: 'Ambient BGM',
        kind: 'audio',
        zIndex: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
      },
    ],
    clips: [
      {
        id: 'clip_bg_classroom',
        trackId: 'track_background',
        name: 'classroom_sunset.jpg',
        kind: 'image',
        assetId: 'asset_classroom_sunset',
        startTimeMs: 0,
        durationMs: 10000,
        inPointMs: 0,
        outPointMs: 10000,
        baseTransform: {...DEFAULT_TRANSFORM, scale: 1.0},
        keyframes: [
          {
            id: 'kf_bg_0',
            timeMs: 0,
            easing: 'linear',
            values: {scale: 1.0, x: 0, y: 0},
          },
          {
            id: 'kf_bg_1',
            timeMs: 10000,
            easing: 'easeInOut',
            values: {scale: 1.06, x: -16, y: -8},
          },
        ],
        cssPreset: 'none',
        cssPresetDurationMs: 10000,
        blendMode: 'normal',
      },
      {
        id: 'clip_char_talk',
        trackId: 'track_character',
        name: 'heroine_talk.svg',
        kind: 'image',
        assetId: 'asset_heroine_talk',
        startTimeMs: 300,
        durationMs: 4200,
        inPointMs: 0,
        outPointMs: 4200,
        baseTransform: {...DEFAULT_TRANSFORM, x: 20, y: 150, scale: 1.15},
        keyframes: [
          {
            id: 'kf_char_0',
            timeMs: 0,
            easing: 'easeOut',
            values: {y: 174, opacity: 0},
          },
          {
            id: 'kf_char_1',
            timeMs: 450,
            easing: 'easeOut',
            values: {y: 150, opacity: 1},
          },
        ],
        cssPreset: 'character-bounce',
        cssPresetDurationMs: 2400,
        blendMode: 'normal',
      },
      {
        id: 'clip_char_smile',
        trackId: 'track_character',
        name: 'heroine_smile.svg',
        kind: 'image',
        assetId: 'asset_heroine_smile',
        startTimeMs: 4500,
        durationMs: 5500,
        inPointMs: 0,
        outPointMs: 5500,
        baseTransform: {...DEFAULT_TRANSFORM, x: 20, y: 150, scale: 1.15},
        keyframes: [
          {
            id: 'kf_char_smile_0',
            timeMs: 0,
            easing: 'easeOut',
            values: {scale: 1.15, x: 20},
          },
          {
            id: 'kf_char_smile_1',
            timeMs: 5500,
            easing: 'easeInOut',
            values: {scale: 1.19, x: 10},
          },
        ],
        cssPreset: 'none',
        cssPresetDurationMs: 1000,
        blendMode: 'normal',
      },
      {
        id: 'clip_sub_1',
        trackId: 'track_subtitles',
        name: 'Cue 01 — Golden Light',
        kind: 'subtitle',
        startTimeMs: 600,
        durationMs: 3600,
        inPointMs: 0,
        outPointMs: 3600,
        baseTransform: {...DEFAULT_TRANSFORM, y: 390},
        keyframes: [],
        cssPreset: 'anime-subtitle-pop',
        cssPresetDurationMs: 140,
        blendMode: 'normal',
        subtitle: {
          text: 'Did you see how bright the clouds turned\nbefore the final bell rang?',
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
      },
      {
        id: 'clip_sub_2',
        trackId: 'track_subtitles',
        name: 'Cue 02 — Rooftop Promise',
        kind: 'subtitle',
        startTimeMs: 4600,
        durationMs: 4600,
        inPointMs: 0,
        outPointMs: 4600,
        baseTransform: {...DEFAULT_TRANSFORM, y: 390},
        keyframes: [],
        cssPreset: 'anime-subtitle-pop',
        cssPresetDurationMs: 140,
        blendMode: 'normal',
        subtitle: {
          text: 'Let’s record one last take on the rooftop\nbefore the station train arrives!',
          fontFamily: 'Plus Jakarta Sans',
          fontSize: 50,
          fontWeight: 700,
          color: '#FFFDF7',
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
      },
      {
        id: 'clip_audio_voice',
        trackId: 'track_audio_voice',
        name: 'voice_line_01.wav',
        kind: 'audio',
        assetId: 'asset_voice_line_01',
        startTimeMs: 600,
        durationMs: 3400,
        inPointMs: 0,
        outPointMs: 3400,
        baseTransform: {...DEFAULT_TRANSFORM, volume: 0.92},
        keyframes: [],
        cssPreset: 'none',
        cssPresetDurationMs: 300,
        blendMode: 'normal',
        fadeInMs: 40,
        fadeOutMs: 80,
      },
      {
        id: 'clip_audio_bgm',
        trackId: 'track_audio_bgm',
        name: 'ambient_bgm.wav',
        kind: 'audio',
        assetId: 'asset_ambient_bgm',
        startTimeMs: 0,
        durationMs: 10000,
        inPointMs: 0,
        outPointMs: 10000,
        baseTransform: {...DEFAULT_TRANSFORM, volume: 0.72},
        keyframes: [
          {id: 'kf_bgm_0', timeMs: 0, easing: 'linear', values: {volume: 0.78}},
          {id: 'kf_bgm_1', timeMs: 600, easing: 'easeOut', values: {volume: 0.32}},
          {id: 'kf_bgm_2', timeMs: 4100, easing: 'easeInOut', values: {volume: 0.78}},
        ],
        cssPreset: 'none',
        cssPresetDurationMs: 300,
        blendMode: 'normal',
        loopToSequenceEnd: true,
        fadeInMs: 180,
        fadeOutMs: 420,
        loopCrossfadeMs: 80,
      },
    ],
  };
}
