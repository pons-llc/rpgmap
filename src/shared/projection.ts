export const WORLD_ZOOM = 5;
export const DUNGEON_ZOOM = 10;

export const WORLD_COLS = 64;
export const WORLD_ROWS = 48;

export const DUNGEON_GRID_SIZE = 32;

// World starts cleanly on z=5 MVT tile boundary (tx=14, ty=14)
export const WORLD_TILE_ORIGIN_X = 14;
export const WORLD_TILE_ORIGIN_Y = 14;

export const WORLD_ORIGIN_MX = WORLD_TILE_ORIGIN_X / Math.pow(2, WORLD_ZOOM); // 14 / 32
export const WORLD_ORIGIN_MY = WORLD_TILE_ORIGIN_Y / Math.pow(2, WORLD_ZOOM); // 14 / 32

// Each world cell is 32px at z=5 (512px tile -> 16 cells per tile -> 1/512 in Mercator [0,1])
export const WORLD_CELL_SIZE = 1 / (Math.pow(2, WORLD_ZOOM) * 16); // 1 / 512

// Each dungeon cell is 32px at z=10 (32x32 dungeon cells fit inside 1 world cell)
export const DUNGEON_CELL_SIZE = WORLD_CELL_SIZE / DUNGEON_GRID_SIZE; // 1 / 16384

export function mercatorToLngLat(mx: number, my: number): [number, number] {
  const lng = mx * 360 - 180;
  const n = Math.PI * (1 - 2 * my);
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI;
  return [lng, lat];
}

export function lngLatToMercator(lng: number, lat: number): [number, number] {
  const mx = (lng + 180) / 360;
  const latRad = (lat * Math.PI) / 180;
  const my = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
  return [mx, my];
}

export function worldCellBoundsMercator(col: number, row: number): [number, number, number, number] {
  const minX = WORLD_ORIGIN_MX + col * WORLD_CELL_SIZE;
  const minY = WORLD_ORIGIN_MY + row * WORLD_CELL_SIZE;
  return [minX, minY, minX + WORLD_CELL_SIZE, minY + WORLD_CELL_SIZE];
}

export function worldCellCenterLngLat(col: number, row: number): [number, number] {
  const mx = WORLD_ORIGIN_MX + (col + 0.5) * WORLD_CELL_SIZE;
  const my = WORLD_ORIGIN_MY + (row + 0.5) * WORLD_CELL_SIZE;
  return mercatorToLngLat(mx, my);
}

export function worldCellPolygon(col: number, row: number): number[][][] {
  const [minX, minY, maxX, maxY] = worldCellBoundsMercator(col, row);
  const nw = mercatorToLngLat(minX, minY);
  const ne = mercatorToLngLat(maxX, minY);
  const se = mercatorToLngLat(maxX, maxY);
  const sw = mercatorToLngLat(minX, maxY);
  return [[nw, ne, se, sw, nw]];
}

export function worldMapBoundsLngLat(): [[number, number], [number, number]] {
  const [minLng, maxLat] = mercatorToLngLat(WORLD_ORIGIN_MX, WORLD_ORIGIN_MY);
  const [maxLng, minLat] = mercatorToLngLat(
    WORLD_ORIGIN_MX + WORLD_COLS * WORLD_CELL_SIZE,
    WORLD_ORIGIN_MY + WORLD_ROWS * WORLD_CELL_SIZE
  );
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function dungeonCellBoundsMercator(
  worldCol: number,
  worldRow: number,
  dCol: number,
  dRow: number
): [number, number, number, number] {
  const baseX = WORLD_ORIGIN_MX + worldCol * WORLD_CELL_SIZE;
  const baseY = WORLD_ORIGIN_MY + worldRow * WORLD_CELL_SIZE;
  const minX = baseX + dCol * DUNGEON_CELL_SIZE;
  const minY = baseY + dRow * DUNGEON_CELL_SIZE;
  return [minX, minY, minX + DUNGEON_CELL_SIZE, minY + DUNGEON_CELL_SIZE];
}

export function dungeonCellCenterLngLat(
  worldCol: number,
  worldRow: number,
  dCol: number,
  dRow: number
): [number, number] {
  const baseX = WORLD_ORIGIN_MX + worldCol * WORLD_CELL_SIZE;
  const baseY = WORLD_ORIGIN_MY + worldRow * WORLD_CELL_SIZE;
  const mx = baseX + (dCol + 0.5) * DUNGEON_CELL_SIZE;
  const my = baseY + (dRow + 0.5) * DUNGEON_CELL_SIZE;
  return mercatorToLngLat(mx, my);
}

export function dungeonCellPolygon(
  worldCol: number,
  worldRow: number,
  dCol: number,
  dRow: number
): number[][][] {
  const [minX, minY, maxX, maxY] = dungeonCellBoundsMercator(worldCol, worldRow, dCol, dRow);
  const nw = mercatorToLngLat(minX, minY);
  const ne = mercatorToLngLat(maxX, minY);
  const se = mercatorToLngLat(maxX, maxY);
  const sw = mercatorToLngLat(minX, maxY);
  return [[nw, ne, se, sw, nw]];
}

export function dungeonBoundsLngLat(
  worldCol: number,
  worldRow: number,
  padCells = 2
): [[number, number], [number, number]] {
  const baseX = WORLD_ORIGIN_MX + worldCol * WORLD_CELL_SIZE;
  const baseY = WORLD_ORIGIN_MY + worldRow * WORLD_CELL_SIZE;
  const pad = padCells * DUNGEON_CELL_SIZE;
  const [minLng, maxLat] = mercatorToLngLat(baseX - pad, baseY - pad);
  const [maxLng, minLat] = mercatorToLngLat(
    baseX + WORLD_CELL_SIZE + pad,
    baseY + WORLD_CELL_SIZE + pad
  );
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function lngLatToTile(lng: number, lat: number, zoom: number): { z: number; x: number; y: number } {
  const [mx, my] = lngLatToMercator(lng, lat);
  const n = Math.pow(2, zoom);
  return {
    z: zoom,
    x: Math.floor(mx * n),
    y: Math.floor(my * n),
  };
}
