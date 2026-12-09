import fs from 'node:fs';
import path from 'node:path';
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';
import {
  DUNGEON_GRID_SIZE,
  DUNGEON_ZOOM,
  WORLD_CELL_SIZE,
  WORLD_COLS,
  WORLD_ORIGIN_MX,
  WORLD_ORIGIN_MY,
  WORLD_ROWS,
  WORLD_TILE_ORIGIN_X,
  WORLD_TILE_ORIGIN_Y,
  WORLD_ZOOM,
  dungeonCellCenterLngLat,
  mercatorToLngLat,
  worldCellCenterLngLat,
} from '../src/shared/projection.ts';
import type {
  DungeonData,
  DungeonTileType,
  LandmarkData,
  MapCatalog,
  MapCatalogEntry,
  WorldMeta,
  WorldTerrainType,
} from '../src/shared/types.ts';
import { buildAllWorlds, type BuiltWorld } from './world-catalog.ts';

interface GeoJsonFeature {
  type: 'Feature';
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'Point'; coordinates: [number, number] };
  properties: Record<string, string | number | boolean>;
}

interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

const WORLD_BLOCKED = new Set<WorldTerrainType>([
  'deep_sea',
  'sea',
  'river',
  'mountain',
  'lava_field',
]);
const DUNGEON_BLOCKED = new Set<DungeonTileType>(['void', 'wall', 'water', 'lava']);

const TERRAIN_PREVIEW_CHAR: Record<WorldTerrainType, string> = {
  deep_sea: 'D',
  sea: 'S',
  grass: 'g',
  forest: 'f',
  dense_forest: 'F',
  desert: 'd',
  swamp: 'p',
  snow: 'w',
  lava_field: 'l',
  hill: 'h',
  mountain: 'M',
  river: 'r',
  bridge: 'b',
  road: 'o',
};

function verifyWorldConnectivity(world: BuiltWorld): void {
  const visited = new Set<string>();
  const queue: [number, number][] = [[world.startCol, world.startRow]];
  visited.add(`${world.startCol},${world.startRow}`);

  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= WORLD_COLS || nr < 0 || nr >= WORLD_ROWS) continue;
      const key = `${nc},${nr}`;
      if (visited.has(key)) continue;
      if (WORLD_BLOCKED.has(world.grid[nr][nc])) continue;
      visited.add(key);
      queue.push([nc, nr]);
    }
  }

  for (const lm of world.landmarks) {
    const key = `${lm.col},${lm.row}`;
    if (!visited.has(key)) {
      throw new Error(
        `World "${world.id}" connectivity check failed: Landmark "${lm.name}" (${lm.col}, ${lm.row}) is unreachable from start (${world.startCol}, ${world.startRow}).`
      );
    }
  }
}

function verifyDungeonConnectivity(worldId: string, dungeon: DungeonData): void {
  const visited = new Set<string>();
  const queue: [number, number][] = [[dungeon.spawnCol, dungeon.spawnRow]];
  visited.add(`${dungeon.spawnCol},${dungeon.spawnRow}`);

  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= dungeon.cols || nr < 0 || nr >= dungeon.rows) continue;
      const key = `${nc},${nr}`;
      if (visited.has(key)) continue;
      if (DUNGEON_BLOCKED.has(dungeon.grid[nr][nc])) continue;
      visited.add(key);
      queue.push([nc, nr]);
    }
  }

  for (const obj of dungeon.objects) {
    const key = `${obj.col},${obj.row}`;
    if (!visited.has(key)) {
      throw new Error(
        `World "${worldId}" -> Dungeon "${dungeon.name}" connectivity check failed: Object "${obj.name}" (${obj.col}, ${obj.row}) is unreachable from spawn (${dungeon.spawnCol}, ${dungeon.spawnRow}).`
      );
    }
  }
}

function makeRectPolygonMercator(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): number[][][] {
  const nw = mercatorToLngLat(minX, minY);
  const ne = mercatorToLngLat(maxX, minY);
  const se = mercatorToLngLat(maxX, maxY);
  const sw = mercatorToLngLat(minX, maxY);
  return [[nw, ne, se, sw, nw]];
}

function buildWorldGeoJson(
  grid: WorldTerrainType[][],
  landmarks: LandmarkData[]
): {
  terrain: GeoJsonFeatureCollection;
  landmarks: GeoJsonFeatureCollection;
} {
  const terrainFeatures: GeoJsonFeature[] = [];

  for (let r = 0; r < WORLD_ROWS; r++) {
    let c = 0;
    while (c < WORLD_COLS) {
      const t = grid[r][c];
      let end = c + 1;
      while (end < WORLD_COLS && grid[r][end] === t) {
        end++;
      }
      const minX = WORLD_ORIGIN_MX + c * WORLD_CELL_SIZE;
      const maxX = WORLD_ORIGIN_MX + end * WORLD_CELL_SIZE;
      const minY = WORLD_ORIGIN_MY + r * WORLD_CELL_SIZE;
      const maxY = WORLD_ORIGIN_MY + (r + 1) * WORLD_CELL_SIZE;

      terrainFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: makeRectPolygonMercator(minX, minY, maxX, maxY),
        },
        properties: { terrain: t },
      });
      c = end;
    }
  }

  // Deep-sea outer padding
  const tileSpan = 1 / Math.pow(2, WORLD_ZOOM);
  const worldMinX = WORLD_ORIGIN_MX;
  const worldMinY = WORLD_ORIGIN_MY;
  const worldMaxX = WORLD_ORIGIN_MX + WORLD_COLS * WORLD_CELL_SIZE;
  const worldMaxY = WORLD_ORIGIN_MY + WORLD_ROWS * WORLD_CELL_SIZE;

  const padRects: [number, number, number, number][] = [
    [worldMinX - tileSpan * 2, worldMinY - tileSpan * 2, worldMaxX + tileSpan * 2, worldMinY],
    [worldMinX - tileSpan * 2, worldMaxY, worldMaxX + tileSpan * 2, worldMaxY + tileSpan * 2],
    [worldMinX - tileSpan * 2, worldMinY, worldMinX, worldMaxY],
    [worldMaxX, worldMinY, worldMaxX + tileSpan * 2, worldMaxY],
  ];
  for (const [x0, y0, x1, y1] of padRects) {
    terrainFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: makeRectPolygonMercator(x0, y0, x1, y1),
      },
      properties: { terrain: 'deep_sea' },
    });
  }

  const landmarkFeatures: GeoJsonFeature[] = landmarks.map((lm) => ({
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: worldCellCenterLngLat(lm.col, lm.row),
    },
    properties: {
      id: lm.id,
      name: lm.name,
      type: lm.type,
      col: lm.col,
      row: lm.row,
      isDungeon: Boolean(lm.dungeonId),
      dungeonId: lm.dungeonId ?? '',
    },
  }));

  return {
    terrain: { type: 'FeatureCollection', features: terrainFeatures },
    landmarks: { type: 'FeatureCollection', features: landmarkFeatures },
  };
}

function buildDungeonsGeoJson(dungeons: DungeonData[]): {
  tiles: GeoJsonFeatureCollection;
  objects: GeoJsonFeatureCollection;
} {
  const tileFeatures: GeoJsonFeature[] = [];
  const objectFeatures: GeoJsonFeature[] = [];

  for (const d of dungeons) {
    const baseX = WORLD_ORIGIN_MX + d.worldCol * WORLD_CELL_SIZE;
    const baseY = WORLD_ORIGIN_MY + d.worldRow * WORLD_CELL_SIZE;
    const cellSize = WORLD_CELL_SIZE / DUNGEON_GRID_SIZE;

    for (let r = 0; r < d.rows; r++) {
      let c = 0;
      while (c < d.cols) {
        const t = d.grid[r][c];
        let end = c + 1;
        while (end < d.cols && d.grid[r][end] === t) {
          end++;
        }
        if (t !== 'void') {
          const minX = baseX + c * cellSize;
          const maxX = baseX + end * cellSize;
          const minY = baseY + r * cellSize;
          const maxY = baseY + (r + 1) * cellSize;

          tileFeatures.push({
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: makeRectPolygonMercator(minX, minY, maxX, maxY),
            },
            properties: {
              dungeonId: d.id,
              theme: d.theme,
              tile: t,
              patternKey:
                t === 'wall' || t === 'floor' ? `d_${d.theme}_${t}` : `d_${t}`,
            },
          });
        }
        c = end;
      }
    }

    for (const obj of d.objects) {
      if (obj.type === 'stairs_up') continue;
      objectFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: dungeonCellCenterLngLat(d.worldCol, d.worldRow, obj.col, obj.row),
        },
        properties: {
          id: obj.id,
          dungeonId: d.id,
          type: obj.type,
          name: obj.name,
          col: obj.col,
          row: obj.row,
        },
      });
    }
  }

  return {
    tiles: { type: 'FeatureCollection', features: tileFeatures },
    objects: { type: 'FeatureCollection', features: objectFeatures },
  };
}

function writePbfTile(
  outDir: string,
  z: number,
  x: number,
  y: number,
  layers: Record<string, ReturnType<ReturnType<typeof geojsonvt>['getTile']>>
): number {
  const validLayers: Record<string, NonNullable<ReturnType<ReturnType<typeof geojsonvt>['getTile']>>> = {};
  for (const [name, tile] of Object.entries(layers)) {
    if (tile && tile.features.length > 0) {
      validLayers[name] = tile;
    }
  }

  const buff =
    Object.keys(validLayers).length > 0
      ? Buffer.from(vtpbf.fromGeojsonVt(validLayers, { version: 2, extent: 4096 }))
      : Buffer.alloc(0);

  const dir = path.join(outDir, String(z), String(x));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${y}.pbf`), buff);
  return buff.byteLength;
}

function buildPreviewRows(grid: WorldTerrainType[][]): string[] {
  // Downsample 64x48 -> 32x24 (step 2)
  const rows: string[] = [];
  for (let r = 0; r < WORLD_ROWS; r += 2) {
    let line = '';
    for (let c = 0; c < WORLD_COLS; c += 2) {
      line += TERRAIN_PREVIEW_CHAR[grid[r][c]] ?? 'D';
    }
    rows.push(line);
  }
  return rows;
}

function generateWorldTiles(tilesRoot: string, world: BuiltWorld): MapCatalogEntry {
  verifyWorldConnectivity(world);
  for (const d of world.dungeons) {
    verifyDungeonConnectivity(world.id, d);
  }

  const worldDir = path.join(tilesRoot, world.id);
  fs.mkdirSync(worldDir, { recursive: true });

  const worldGeo = buildWorldGeoJson(world.grid, world.landmarks);
  const dungeonGeo = buildDungeonsGeoJson(world.dungeons);

  const vtOptions = {
    maxZoom: DUNGEON_ZOOM,
    indexMaxZoom: DUNGEON_ZOOM,
    indexMaxPoints: 0,
    tolerance: 0,
    extent: 4096,
    buffer: 64,
  };

  const worldTerrainIndex = geojsonvt(worldGeo.terrain as never, vtOptions);
  const worldLandmarksIndex = geojsonvt(worldGeo.landmarks as never, vtOptions);
  const dungeonTilesIndex = geojsonvt(dungeonGeo.tiles as never, vtOptions);
  const dungeonObjectsIndex = geojsonvt(dungeonGeo.objects as never, vtOptions);

  let worldTileCount = 0;
  let dungeonTileCount = 0;
  let totalBytes = 0;

  const worldTileCols = WORLD_COLS / 16; // 4
  const worldTileRows = WORLD_ROWS / 16; // 3
  for (let tx = WORLD_TILE_ORIGIN_X - 2; tx < WORLD_TILE_ORIGIN_X + worldTileCols + 2; tx++) {
    for (let ty = WORLD_TILE_ORIGIN_Y - 2; ty < WORLD_TILE_ORIGIN_Y + worldTileRows + 2; ty++) {
      const bytes = writePbfTile(worldDir, WORLD_ZOOM, tx, ty, {
        world_terrain: worldTerrainIndex.getTile(WORLD_ZOOM, tx, ty),
        world_landmarks: worldLandmarksIndex.getTile(WORLD_ZOOM, tx, ty),
      });
      worldTileCount++;
      totalBytes += bytes;
    }
  }

  const generatedDungeonTiles = new Set<string>();
  const z10OriginCellX = WORLD_TILE_ORIGIN_X * 16;
  const z10OriginCellY = WORLD_TILE_ORIGIN_Y * 16;

  for (const d of world.dungeons) {
    const baseTx = (z10OriginCellX + d.worldCol) * 2;
    const baseTy = (z10OriginCellY + d.worldRow) * 2;

    for (let tx = baseTx - 2; tx < baseTx + 4; tx++) {
      for (let ty = baseTy - 2; ty < baseTy + 4; ty++) {
        const key = `${tx}/${ty}`;
        if (generatedDungeonTiles.has(key)) continue;
        generatedDungeonTiles.add(key);

        const bytes = writePbfTile(worldDir, DUNGEON_ZOOM, tx, ty, {
          dungeon_tiles: dungeonTilesIndex.getTile(DUNGEON_ZOOM, tx, ty),
          dungeon_objects: dungeonObjectsIndex.getTile(DUNGEON_ZOOM, tx, ty),
        });
        dungeonTileCount++;
        totalBytes += bytes;
      }
    }
  }

  const meta: WorldMeta = {
    id: world.id,
    name: world.name,
    subtitle: world.subtitle,
    themeTag: world.themeTag,
    difficulty: world.difficulty,
    description: world.description,
    worldZoom: WORLD_ZOOM,
    dungeonZoom: DUNGEON_ZOOM,
    worldCols: WORLD_COLS,
    worldRows: WORLD_ROWS,
    startCol: world.startCol,
    startRow: world.startRow,
    worldGrid: world.grid,
    landmarks: world.landmarks,
    dungeons: world.dungeons,
    tileStats: {
      worldTileCount,
      dungeonTileCount,
      totalBytes,
    },
  };

  fs.writeFileSync(path.join(worldDir, 'meta.json'), JSON.stringify(meta), 'utf-8');

  const treasureCount = world.dungeons.reduce(
    (sum, d) => sum + d.objects.filter((o) => o.type === 'chest').length,
    0
  );

  console.log(
    `✔ [${world.id.padEnd(11)}] ${world.name} — ${world.landmarks.length} landmarks, ${
      world.dungeons.length
    } dungeons, ${worldTileCount}+${dungeonTileCount} MVT tiles (${(totalBytes / 1024).toFixed(
      1
    )} KB)`
  );

  return {
    id: world.id,
    name: world.name,
    subtitle: world.subtitle,
    themeTag: world.themeTag,
    difficulty: world.difficulty,
    description: world.description,
    landmarkCount: world.landmarks.length,
    dungeonCount: world.dungeons.length,
    treasureCount,
    totalBytes,
    previewRows: buildPreviewRows(world.grid),
  };
}

function main(): void {
  const worlds = buildAllWorlds();
  const tilesRoot = path.resolve(process.cwd(), 'public', 'tiles');
  fs.rmSync(tilesRoot, { recursive: true, force: true });
  fs.mkdirSync(tilesRoot, { recursive: true });

  const entries: MapCatalogEntry[] = [];
  let totalBytesAllMaps = 0;

  for (const world of worlds) {
    const entry = generateWorldTiles(tilesRoot, world);
    entries.push(entry);
    totalBytesAllMaps += entry.totalBytes;
  }

  const catalog: MapCatalog = {
    defaultMapId: entries[0].id,
    maps: entries,
    totalBytesAllMaps,
  };

  fs.writeFileSync(
    path.join(tilesRoot, 'catalog.json'),
    JSON.stringify(catalog, null, 2),
    'utf-8'
  );

  console.log(
    `\n★ All ${entries.length} worlds verified & generated! Total MVT size: ${(
      totalBytesAllMaps / 1024
    ).toFixed(1)} KB.`
  );
}

main();
