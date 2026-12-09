export type WorldTerrainType =
  | 'deep_sea'
  | 'sea'
  | 'grass'
  | 'forest'
  | 'dense_forest'
  | 'desert'
  | 'swamp'
  | 'snow'
  | 'lava_field'
  | 'hill'
  | 'mountain'
  | 'river'
  | 'bridge'
  | 'road';

export type LandmarkType = 'castle' | 'town' | 'village' | 'shrine' | 'cave' | 'demon_castle';

export type DungeonTheme = 'cave' | 'ruins' | 'ice' | 'demon_castle';

export type DungeonTileType =
  | 'void'
  | 'wall'
  | 'floor'
  | 'carpet'
  | 'water'
  | 'lava'
  | 'bridge'
  | 'stairs_up';

export interface LandmarkData {
  id: string;
  name: string;
  type: LandmarkType;
  col: number;
  row: number;
  description: string;
  dungeonId?: string;
}

export interface DungeonObject {
  id: string;
  type: 'chest' | 'boss' | 'npc' | 'stairs_up';
  col: number;
  row: number;
  name: string;
  message: string;
  item?: string;
}

export interface DungeonData {
  id: string;
  name: string;
  subtitle: string;
  theme: DungeonTheme;
  worldCol: number;
  worldRow: number;
  cols: number;
  rows: number;
  spawnCol: number;
  spawnRow: number;
  grid: DungeonTileType[][];
  objects: DungeonObject[];
}

export interface WorldMeta {
  id: string;
  name: string;
  subtitle: string;
  themeTag: string;
  difficulty: string;
  description: string;
  worldZoom: number;
  dungeonZoom: number;
  worldCols: number;
  worldRows: number;
  startCol: number;
  startRow: number;
  worldGrid: WorldTerrainType[][];
  landmarks: LandmarkData[];
  dungeons: DungeonData[];
  tileStats: {
    worldTileCount: number;
    dungeonTileCount: number;
    totalBytes: number;
  };
}

export interface MapCatalogEntry {
  id: string;
  name: string;
  subtitle: string;
  themeTag: string;
  difficulty: string;
  description: string;
  landmarkCount: number;
  dungeonCount: number;
  treasureCount: number;
  totalBytes: number;
  /** Downsampled 32x24 terrain preview (single-char codes) for crisp minimap thumbnails */
  previewRows: string[];
}

export interface MapCatalog {
  defaultMapId: string;
  maps: MapCatalogEntry[];
  totalBytesAllMaps: number;
}
