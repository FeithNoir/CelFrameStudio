export interface AssetGroup {
  id: string;
  name: string;
  collapsed: boolean;
  order: number;
}

export const UNGROUPED_GROUP_ID = '__ungrouped__';
