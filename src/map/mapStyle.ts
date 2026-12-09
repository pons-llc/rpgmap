import type maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import {
  DUNGEON_ZOOM,
  WORLD_COLS,
  WORLD_ORIGIN_MX,
  WORLD_ORIGIN_MY,
  WORLD_ROWS,
  WORLD_CELL_SIZE,
  WORLD_ZOOM,
  mercatorToLngLat,
} from '../shared/projection.ts';
import type { LandmarkData } from '../shared/types.ts';

export function registerLandmarkLabelImages(
  map: maplibregl.Map,
  landmarks: LandmarkData[]
): void {
  const font = 'bold 13px "DotGothic16", "MS Gothic", monospace';

  for (const lm of landmarks) {
    const imgId = `label_${lm.id}`;
    if (map.hasImage(imgId)) continue;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.font = font;
    const text = lm.dungeonId ? `▼ ${lm.name}` : lm.name;
    const metrics = ctx.measureText(text);
    const padX = 8;
    const padY = 4;
    const w = Math.ceil(metrics.width) + padX * 2;
    const h = 22 + padY;

    canvas.width = w;
    canvas.height = h;

    // Retro-RPG-style black pill with crisp white pixel border
    ctx.fillStyle = lm.dungeonId ? 'rgba(28, 10, 32, 0.92)' : 'rgba(10, 12, 22, 0.88)';
    ctx.fillRect(1, 1, w - 2, h - 2);

    ctx.strokeStyle = lm.dungeonId ? '#facc15' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = lm.dungeonId ? '#fef08a' : '#ffffff';
    ctx.fillText(text, w / 2, h / 2 + 1);

    const imageData = ctx.getImageData(0, 0, w, h);
    map.addImage(imgId, imageData, { pixelRatio: 1 });
  }
}

export function createRpgMapStyle(tileBaseUrl: string): StyleSpecification {
  const tileUrlTemplate = `${tileBaseUrl.replace(/\/$/, '')}/{z}/{x}/{y}.pbf`;
  const tileSpan = 1 / Math.pow(2, WORLD_ZOOM);
  const [minLng, maxLat] = mercatorToLngLat(
    WORLD_ORIGIN_MX - tileSpan * 2,
    WORLD_ORIGIN_MY - tileSpan * 2
  );
  const [maxLng, minLat] = mercatorToLngLat(
    WORLD_ORIGIN_MX + WORLD_COLS * WORLD_CELL_SIZE + tileSpan * 2,
    WORLD_ORIGIN_MY + WORLD_ROWS * WORLD_CELL_SIZE + tileSpan * 2
  );

  return {
    version: 8,
    name: 'Vector Tile RPG Map',
    sources: {
      'world-mvt': {
        type: 'vector',
        tiles: [tileUrlTemplate],
        minzoom: WORLD_ZOOM,
        maxzoom: WORLD_ZOOM,
        bounds: [minLng, minLat, maxLng, maxLat],
      },
      'dungeon-mvt': {
        type: 'vector',
        tiles: [tileUrlTemplate],
        minzoom: DUNGEON_ZOOM,
        maxzoom: DUNGEON_ZOOM,
      },
      'opened-chests-source': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      },
    },
    layers: [
      // Ocean base background for world view
      {
        id: 'bg-world',
        type: 'background',
        paint: {
          'background-color': '#0c2d73',
        },
      },

      // === WORLD LAYERS (from z=5 MVT .pbf) ===
      {
        id: 'world-terrain-pattern',
        type: 'fill',
        source: 'world-mvt',
        'source-layer': 'world_terrain',
        maxzoom: 8.5,
        paint: {
          'fill-pattern': ['concat', 'w_', ['get', 'terrain']],
          'fill-antialias': false,
        },
      },
      {
        id: 'world-landmarks-icon',
        type: 'symbol',
        source: 'world-mvt',
        'source-layer': 'world_landmarks',
        maxzoom: 8.5,
        layout: {
          'icon-image': ['concat', 'lm_', ['get', 'type']],
          'icon-size': 1,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
      {
        id: 'world-landmarks-label',
        type: 'symbol',
        source: 'world-mvt',
        'source-layer': 'world_landmarks',
        maxzoom: 8.5,
        layout: {
          'icon-image': ['concat', 'label_', ['get', 'id']],
          'icon-offset': [0, 26],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },

      // === DUNGEON DARK VOID BACKDROP (appears when zooming into dungeon) ===
      {
        id: 'dungeon-void-bg',
        type: 'background',
        minzoom: 8.5,
        paint: {
          'background-color': '#07060b',
        },
      },

      // === DUNGEON LAYERS (from z=10 MVT .pbf) ===
      {
        id: 'dungeon-tiles-pattern',
        type: 'fill',
        source: 'dungeon-mvt',
        'source-layer': 'dungeon_tiles',
        minzoom: 8.5,
        paint: {
          'fill-pattern': ['get', 'patternKey'],
          'fill-antialias': false,
        },
      },
      {
        id: 'dungeon-objects-icon',
        type: 'symbol',
        source: 'dungeon-mvt',
        'source-layer': 'dungeon_objects',
        minzoom: 8.5,
        layout: {
          'icon-image': [
            'match',
            ['get', 'type'],
            'chest', 'obj_chest',
            'boss', 'obj_boss',
            'obj_chest',
          ],
          'icon-size': 1,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
      // Opened chests overlay
      {
        id: 'dungeon-opened-chests',
        type: 'symbol',
        source: 'opened-chests-source',
        minzoom: 8.5,
        layout: {
          'icon-image': 'obj_chest_open',
          'icon-size': 1,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
    ],
  };
}
