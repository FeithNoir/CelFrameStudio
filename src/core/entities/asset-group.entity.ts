import type {AssetGroup} from '../models/asset-bin.model';

export function createAssetGroup(name: string, order: number): AssetGroup {
  return {
    id: `group_${Date.now()}_${order}`,
    name: name.trim() || 'Untitled Group',
    collapsed: false,
    order,
  };
}

export function defaultStarterGroups(): AssetGroup[] {
  return [
    {id: 'group_backgrounds', name: 'Backgrounds', collapsed: false, order: 0},
    {id: 'group_characters', name: 'Characters', collapsed: false, order: 1},
    {id: 'group_audio', name: 'Audio', collapsed: false, order: 2},
  ];
}

export function starterGroupIdForAsset(assetId: string): string | undefined {
  if (
    assetId === 'asset_classroom_sunset' ||
    assetId === 'asset_shrine_twilight' ||
    assetId === 'asset_rooftop_night'
  ) {
    return 'group_backgrounds';
  }
  if (assetId === 'asset_heroine_talk' || assetId === 'asset_heroine_smile') {
    return 'group_characters';
  }
  if (assetId === 'asset_ambient_bgm' || assetId === 'asset_voice_line_01') {
    return 'group_audio';
  }
  return undefined;
}
