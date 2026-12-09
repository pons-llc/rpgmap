import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import maplibregl from 'maplibre-gl';
import {
  DUNGEON_ZOOM,
  WORLD_COLS,
  WORLD_ROWS,
  WORLD_ZOOM,
  dungeonBoundsLngLat,
  dungeonCellCenterLngLat,
  lngLatToTile,
  worldCellCenterLngLat,
  worldMapBoundsLngLat,
} from './shared/projection.ts';
import type {
  DungeonData,
  DungeonTileType,
  LandmarkData,
  MapCatalog,
  MapCatalogEntry,
  WorldMeta,
  WorldTerrainType,
} from './shared/types.ts';
import { createRpgMapStyle, registerLandmarkLabelImages } from './map/mapStyle.ts';
import { getSpriteDataUrl, registerPixelArtSprites } from './sprites/pixelArt.ts';

type Mode = 'world' | 'dungeon';
type HeroDir = 'down' | 'up' | 'left' | 'right';

const WORLD_BLOCKED = new Set<WorldTerrainType>([
  'deep_sea',
  'sea',
  'river',
  'mountain',
  'lava_field',
]);
const DUNGEON_BLOCKED = new Set<DungeonTileType>(['void', 'wall', 'water', 'lava']);

const TERRAIN_NAMES: Record<WorldTerrainType, string> = {
  deep_sea: '深海（通行不可）',
  sea: '海（通行不可）',
  grass: '草原',
  forest: '森',
  dense_forest: '深い森',
  desert: '砂漠',
  swamp: '毒の沼地',
  snow: '雪原',
  lava_field: '溶岩地帯（通行不可）',
  hill: '山・丘陵',
  mountain: '高山（通行不可）',
  river: '川（通行不可）',
  bridge: '木の橋',
  road: '街道',
};

const DUNGEON_TILE_NAMES: Record<DungeonTileType, string> = {
  void: '暗闇',
  wall: '壁',
  floor: '石畳の床',
  carpet: '赤い絨毯',
  water: '地底湖',
  lava: '溶岩',
  bridge: '石橋',
  stairs_up: '外へ続く階段',
};

const PREVIEW_COLORS: Record<string, string> = {
  D: '#0c2d73',
  S: '#1a5cc8',
  g: '#48a832',
  f: '#277a24',
  F: '#174f1b',
  d: '#e2bd68',
  p: '#6b2f8a',
  w: '#dcebf7',
  l: '#dc2626',
  h: '#9c7143',
  M: '#d8e4f2',
  r: '#3898f8',
  b: '#c98a42',
  o: '#d6b67c',
};

interface MessageAction {
  label: string;
  secondary?: boolean;
  onClick: () => void;
}

function renderPreviewCanvas(previewRows: string[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const h = previewRows.length;
  const w = previewRows[0]?.length ?? 32;
  canvas.width = w;
  canvas.height = h;
  canvas.className = 'world-thumb';
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let r = 0; r < h; r++) {
      const row = previewRows[r];
      for (let c = 0; c < w; c++) {
        ctx.fillStyle = PREVIEW_COLORS[row[c]] ?? '#0c2d73';
        ctx.fillRect(c, r, 1, 1);
      }
    }
  }
  return canvas;
}

class RpgMapApp {
  private map!: maplibregl.Map;
  private catalog!: MapCatalog;
  private meta!: WorldMeta;
  private tilesRootUrl = '';

  private mode: Mode = 'world';
  private activeDungeon: DungeonData | null = null;
  private isTransitioning = false;

  // World position
  private worldCol = 18;
  private worldRow = 23;

  // Dungeon position
  private dungeonCol = 16;
  private dungeonRow = 16;

  private heroDir: HeroDir = 'down';
  private heroMarker!: maplibregl.Marker;
  private heroEl!: HTMLDivElement;
  private heroSpriteUrls: Record<HeroDir, string> = {
    down: '',
    up: '',
    left: '',
    right: '',
  };
  private lastMoveAt = 0;
  private openedChestIds = new Set<string>();
  private foundItems: string[] = [];
  private totalTreasures = 0;

  // DOM refs
  private elModeBadge = document.getElementById('mode-badge')!;
  private elTreasureCounter = document.getElementById('treasure-counter')!;
  private elAreaTitle = document.getElementById('area-title')!;
  private elAreaSubtitle = document.getElementById('area-subtitle')!;
  private elCoordText = document.getElementById('coord-text')!;
  private elTerrainText = document.getElementById('terrain-text')!;
  private elTileText = document.getElementById('tile-text')!;
  private elMessageText = document.getElementById('message-text')!;
  private elMessageActions = document.getElementById('message-actions')!;
  private elTransitionOverlay = document.getElementById('transition-overlay')!;

  private elBtnAction = document.getElementById('btn-action') as HTMLButtonElement;
  private elBtnActionLabel = document.getElementById('btn-action-label')!;
  private elBtnGallery = document.getElementById('btn-world-gallery') as HTMLButtonElement;
  private elBtnShare = document.getElementById('btn-share-url') as HTMLButtonElement;
  private elBtnWarp = document.getElementById('btn-zoom-warp') as HTMLButtonElement;
  private elBtnCenter = document.getElementById('btn-center-hero') as HTMLButtonElement;
  private elBtnMvt = document.getElementById('btn-toggle-mvt') as HTMLButtonElement;
  private elMvtState = document.getElementById('mvt-state')!;
  private elBtnLegend = document.getElementById('btn-toggle-legend') as HTMLButtonElement;

  private elGalleryModal = document.getElementById('gallery-modal')!;
  private elGalleryGrid = document.getElementById('gallery-grid')!;
  private elGalleryFooter = document.getElementById('gallery-footer')!;
  private elWarpModal = document.getElementById('warp-modal')!;
  private elWarpList = document.getElementById('warp-list')!;
  private elLegendModal = document.getElementById('legend-modal')!;
  private elLegendContent = document.getElementById('legend-content')!;
  private elTileStats = document.getElementById('tile-stats')!;

  private getTilesBaseUrl(): string {
    return new URL('./tiles/', window.location.href).href.replace(/\/$/, '');
  }

  private buildShareUrl(mapId: string, dungeonId?: string): string {
    const url = new URL(window.location.href);
    url.searchParams.set('map', mapId);
    if (dungeonId) {
      url.searchParams.set('dungeon', dungeonId);
    } else {
      url.searchParams.delete('dungeon');
    }
    return url.toString();
  }

  private syncBrowserUrl(): void {
    if (!this.meta) return;
    const nextUrl = this.buildShareUrl(
      this.meta.id,
      this.mode === 'dungeon' ? this.activeDungeon?.id : undefined
    );
    window.history.replaceState(null, '', nextUrl);
  }

  private async copyText(text: string): Promise<boolean> {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback below
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  private async shareUrl(mapId: string, labelName: string, dungeonId?: string): Promise<void> {
    const url = this.buildShareUrl(mapId, dungeonId);
    const copied = await this.copyText(url);
    if (copied) {
      this.setMessage(`【${labelName}】の 共有URLを コピーした！ (${url})`);
    } else {
      this.setMessage(`【${labelName}】の 共有URL: ${url}`);
    }
  }

  private async fetchWorldMeta(mapId: string): Promise<WorldMeta> {
    const res = await fetch(`${this.tilesRootUrl}/${mapId}/meta.json`);
    if (!res.ok) {
      throw new Error(`Failed to load meta.json for map "${mapId}"`);
    }
    return (await res.json()) as WorldMeta;
  }

  async init(): Promise<void> {
    this.tilesRootUrl = this.getTilesBaseUrl();

    const catRes = await fetch(`${this.tilesRootUrl}/catalog.json`);
    if (!catRes.ok) {
      throw new Error('Failed to load tiles/catalog.json');
    }
    this.catalog = (await catRes.json()) as MapCatalog;

    const params = new URLSearchParams(window.location.search);
    const requestedMap = params.get('map');
    const requestedDungeon = params.get('dungeon');
    const initialMapId =
      this.catalog.maps.find((m) => m.id === requestedMap)?.id ?? this.catalog.defaultMapId;

    this.meta = await this.fetchWorldMeta(initialMapId);
    this.resetWorldState(this.meta);

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const startCenter = worldCellCenterLngLat(this.worldCol, this.worldRow);
    const fullStyle = createRpgMapStyle(`${this.tilesRootUrl}/${this.meta.id}`);

    this.map = new maplibregl.Map({
      container: 'map',
      center: startCenter,
      zoom: WORLD_ZOOM,
      minZoom: WORLD_ZOOM,
      maxZoom: WORLD_ZOOM,
      maxBounds: worldMapBoundsLngLat(),
      renderWorldCopies: false,
      pixelRatio: 1,
      fadeDuration: 0,
      dragRotate: false,
      pitchWithRotate: false,
      doubleClickZoom: false,
      scrollZoom: false,
      boxZoom: false,
      touchZoomRotate: false,
      keyboard: false,
      attributionControl: false,
      style: {
        version: 8,
        sources: {},
        layers: [
          {
            id: 'init-bg',
            type: 'background',
            paint: { 'background-color': '#0c2d73' },
          },
        ],
      },
    });

    this.heroSpriteUrls = {
      down: getSpriteDataUrl('hero_down', 2),
      up: getSpriteDataUrl('hero_up', 2),
      left: getSpriteDataUrl('hero_left', 2),
      right: getSpriteDataUrl('hero_right', 2),
    };
    this.heroEl = document.createElement('div');
    this.heroEl.className = 'hero-marker';
    this.heroEl.style.backgroundImage = `url(${this.heroSpriteUrls.down})`;
    this.heroMarker = new maplibregl.Marker({
      element: this.heroEl,
      anchor: 'center',
    })
      .setLngLat(startCenter)
      .addTo(this.map);

    this.map.on('load', () => {
      registerPixelArtSprites(this.map);
      registerLandmarkLabelImages(this.map, this.meta.landmarks);

      for (const [sourceId, sourceSpec] of Object.entries(fullStyle.sources)) {
        this.map.addSource(sourceId, sourceSpec);
      }
      for (const layerSpec of fullStyle.layers) {
        this.map.addLayer(layerSpec);
      }

      this.lockZoomToMode('world');
      this.syncHeroLayer();
      this.syncOpenedChestsLayer();
      this.updateHud();
      this.buildGalleryMenu();
      this.buildWarpMenu();
      this.buildLegendMenu();
      this.bindMapInteractions();
      this.bindUiEvents();
      this.syncBrowserUrl();

      // If URL directly links to a dungeon, jump right in
      if (requestedDungeon && this.meta.dungeons.some((d) => d.id === requestedDungeon)) {
        void this.enterDungeon(requestedDungeon, true);
      } else {
        this.setMessage(
          `【${this.meta.name}】(${this.meta.themeTag}) に 降り立った！ 「せかいを えらぶ」で全${this.catalog.maps.length}マップ切替、「URLを コピー」で共有できます。`
        );
      }
    });
  }

  private resetWorldState(meta: WorldMeta): void {
    this.meta = meta;
    this.mode = 'world';
    this.activeDungeon = null;
    this.worldCol = meta.startCol;
    this.worldRow = meta.startRow;
    this.heroDir = 'down';
    this.openedChestIds.clear();
    this.foundItems = [];
    this.totalTreasures = meta.dungeons.reduce(
      (sum, d) => sum + d.objects.filter((o) => o.type === 'chest').length,
      0
    );
  }

  private async switchWorld(mapId: string): Promise<void> {
    if (this.isTransitioning) return;
    if (this.meta.id === mapId && this.mode === 'world') {
      this.closeModals();
      return;
    }

    this.closeModals();
    this.isTransitioning = true;
    this.setMessage('新しい世界へ 旅立っています…！');
    await this.flashOverlay('dark', 220);

    try {
      const nextMeta = await this.fetchWorldMeta(mapId);
      this.resetWorldState(nextMeta);
      registerLandmarkLabelImages(this.map, nextMeta.landmarks);

      const nextTileTemplate = `${this.tilesRootUrl}/${nextMeta.id}/{z}/{x}/{y}.pbf`;
      const worldSrc = this.map.getSource('world-mvt') as maplibregl.VectorTileSource | undefined;
      const dungeonSrc = this.map.getSource('dungeon-mvt') as maplibregl.VectorTileSource | undefined;
      worldSrc?.setTiles([nextTileTemplate]);
      dungeonSrc?.setTiles([nextTileTemplate]);

      this.map.setMaxBounds(null);
      this.map.setMinZoom(WORLD_ZOOM);
      this.map.setMaxZoom(WORLD_ZOOM);
      this.map.jumpTo({
        center: worldCellCenterLngLat(this.worldCol, this.worldRow),
        zoom: WORLD_ZOOM,
      });

      this.lockZoomToMode('world');
      this.syncHeroLayer();
      this.syncOpenedChestsLayer();
      this.updateHud();
      this.buildGalleryMenu();
      this.buildWarpMenu();
      this.buildLegendMenu();
      this.syncBrowserUrl();

      this.setMessage(
        `【${nextMeta.name}】(${nextMeta.themeTag} / ${nextMeta.difficulty}) に 到着した！ ${nextMeta.description}`
      );
    } finally {
      this.isTransitioning = false;
    }
  }

  private lockZoomToMode(mode: Mode): void {
    const z = mode === 'world' ? WORLD_ZOOM : DUNGEON_ZOOM;
    this.map.setMinZoom(z);
    this.map.setMaxZoom(z);
    this.map.scrollZoom.disable();
    this.map.doubleClickZoom.disable();
    this.map.boxZoom.disable();
    this.map.touchZoomRotate.disable();
    this.map.keyboard.disable();

    if (mode === 'world') {
      this.map.setMaxBounds(worldMapBoundsLngLat());
    } else if (this.activeDungeon) {
      this.map.setMaxBounds(
        dungeonBoundsLngLat(this.activeDungeon.worldCol, this.activeDungeon.worldRow, 4)
      );
    }
  }

  private getCurrentHeroLngLat(): [number, number] {
    if (this.mode === 'world') {
      return worldCellCenterLngLat(this.worldCol, this.worldRow);
    }
    const d = this.activeDungeon!;
    return dungeonCellCenterLngLat(d.worldCol, d.worldRow, this.dungeonCol, this.dungeonRow);
  }

  private syncHeroLayer(): void {
    if (!this.heroMarker) return;
    this.heroMarker.setLngLat(this.getCurrentHeroLngLat());
    this.heroEl.style.backgroundImage = `url(${this.heroSpriteUrls[this.heroDir]})`;
  }

  private syncOpenedChestsLayer(): void {
    const src = this.map.getSource('opened-chests-source') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features: Array<{
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: Record<string, string>;
    }> = [];

    for (const d of this.meta.dungeons) {
      for (const obj of d.objects) {
        if (obj.type === 'chest' && this.openedChestIds.has(obj.id)) {
          features.push({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: dungeonCellCenterLngLat(d.worldCol, d.worldRow, obj.col, obj.row),
            },
            properties: { id: obj.id },
          });
        }
      }
    }

    src.setData({
      type: 'FeatureCollection',
      features,
    });
  }

  private getLandmarkAt(col: number, row: number): LandmarkData | undefined {
    return this.meta.landmarks.find((lm) => lm.col === col && lm.row === row);
  }

  private updateHud(): void {
    const [lng, lat] = this.getCurrentHeroLngLat();
    this.elTreasureCounter.textContent = `たから ${this.openedChestIds.size}/${this.totalTreasures}`;

    if (this.mode === 'world') {
      const terrain = this.meta.worldGrid[this.worldRow][this.worldCol];
      const lm = this.getLandmarkAt(this.worldCol, this.worldRow);
      const tile = lngLatToTile(lng, lat, WORLD_ZOOM);

      this.elModeBadge.textContent = `WORLD Z=${WORLD_ZOOM} 固定`;
      this.elModeBadge.className = 'mode-badge mode-world';
      this.elAreaTitle.textContent = lm ? lm.name : this.meta.name;
      this.elAreaSubtitle.textContent = lm
        ? lm.description.slice(0, 26) + '…'
        : `${this.meta.themeTag} / ${this.meta.difficulty}`;
      this.elCoordText.textContent = `(${this.worldCol}, ${this.worldRow})`;
      this.elTerrainText.textContent = TERRAIN_NAMES[terrain];
      this.elTileText.textContent = `${this.meta.id}/${tile.z}/${tile.x}/${tile.y}.pbf`;

      if (lm?.dungeonId) {
        this.elBtnAction.hidden = false;
        this.elBtnActionLabel.textContent = `${lm.name}へ入る`;
      } else {
        this.elBtnAction.hidden = true;
      }
    } else if (this.activeDungeon) {
      const d = this.activeDungeon;
      const tileType = d.grid[this.dungeonRow][this.dungeonCol];
      const tile = lngLatToTile(lng, lat, DUNGEON_ZOOM);

      this.elModeBadge.textContent = `DUNGEON Z=${DUNGEON_ZOOM} 固定`;
      this.elModeBadge.className = 'mode-badge mode-dungeon';
      this.elAreaTitle.textContent = d.name;
      this.elAreaSubtitle.textContent = `${this.meta.name} — ${d.subtitle}`;
      this.elCoordText.textContent = `(${this.dungeonCol}, ${this.dungeonRow})`;
      this.elTerrainText.textContent = DUNGEON_TILE_NAMES[tileType];
      this.elTileText.textContent = `${this.meta.id}/${tile.z}/${tile.x}/${tile.y}.pbf`;

      this.elBtnAction.hidden = false;
      this.elBtnActionLabel.textContent = 'だっしゅつ（外へ出る）';
    }
  }

  private setMessage(text: string, actions: MessageAction[] = []): void {
    this.elMessageText.textContent = text;
    this.elMessageActions.innerHTML = '';
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = act.secondary ? 'msg-btn secondary' : 'msg-btn';
      btn.textContent = `▶ ${act.label}`;
      btn.addEventListener('click', act.onClick);
      this.elMessageActions.appendChild(btn);
    }
  }

  private moveHero(dc: number, dr: number): void {
    if (this.isTransitioning) return;

    const now = performance.now();
    if (now - this.lastMoveAt < 110) return;
    this.lastMoveAt = now;

    if (dc < 0) this.heroDir = 'left';
    else if (dc > 0) this.heroDir = 'right';
    else if (dr < 0) this.heroDir = 'up';
    else if (dr > 0) this.heroDir = 'down';

    if (this.mode === 'world') {
      const nc = this.worldCol + dc;
      const nr = this.worldRow + dr;
      if (nc < 0 || nc >= WORLD_COLS || nr < 0 || nr >= WORLD_ROWS) {
        this.syncHeroLayer();
        return;
      }
      const targetTerrain = this.meta.worldGrid[nr][nc];
      if (WORLD_BLOCKED.has(targetTerrain)) {
        this.syncHeroLayer();
        this.setMessage(`${TERRAIN_NAMES[targetTerrain].replace('（通行不可）', '')}には 進めない！`);
        return;
      }

      this.worldCol = nc;
      this.worldRow = nr;
      this.syncHeroLayer();
      this.updateHud();
      this.map.jumpTo({
        center: this.getCurrentHeroLngLat(),
      });

      this.onStepWorldCell(nc, nr, targetTerrain);
    } else if (this.activeDungeon) {
      const d = this.activeDungeon;
      const nc = this.dungeonCol + dc;
      const nr = this.dungeonRow + dr;
      if (nc < 0 || nc >= d.cols || nr < 0 || nr >= d.rows) {
        this.syncHeroLayer();
        return;
      }
      const targetTile = d.grid[nr][nc];
      if (DUNGEON_BLOCKED.has(targetTile)) {
        this.syncHeroLayer();
        return;
      }

      this.dungeonCol = nc;
      this.dungeonRow = nr;
      this.syncHeroLayer();
      this.updateHud();
      this.map.jumpTo({
        center: this.getCurrentHeroLngLat(),
      });

      this.onStepDungeonCell(d, nc, nr, targetTile);
    }
  }

  private onStepWorldCell(col: number, row: number, terrain: WorldTerrainType): void {
    const lm = this.getLandmarkAt(col, row);
    if (lm) {
      if (lm.dungeonId) {
        this.setMessage(`【${lm.name}】の 入口に 着いた！ ${lm.description}`, [
          {
            label: `なかへ入る (Z=${DUNGEON_ZOOM}へ)`,
            onClick: () => void this.enterDungeon(lm.dungeonId!),
          },
        ]);
      } else {
        this.setMessage(`【${lm.name}】に着いた！ ${lm.description}`);
      }
      return;
    }

    if (terrain === 'swamp') {
      this.setMessage('毒の沼地だ！ 足元から紫の泡が湧き上がる…！');
    } else if (terrain === 'snow') {
      this.setMessage('白銀の雪原を踏みしめて進んでいる。');
    } else if (terrain === 'bridge') {
      this.setMessage('橋を渡っている。向こう岸に新たな地が見える！');
    } else if (terrain === 'desert') {
      this.setMessage('灼熱の砂漠を進んでいる。遠くにオアシスや遺跡が見える。');
    } else if (terrain === 'dense_forest') {
      this.setMessage('深い森の中を進んでいる。木漏れ日が差し込んでいる。');
    }
  }

  private onStepDungeonCell(
    d: DungeonData,
    col: number,
    row: number,
    tile: DungeonTileType
  ): void {
    if (tile === 'stairs_up') {
      this.setMessage('外へ続く階段を見つけた！ 地上のワールドマップへ戻りますか？', [
        {
          label: `外へ出る (Z=${WORLD_ZOOM}へ)`,
          onClick: () => void this.exitDungeon(),
        },
      ]);
      return;
    }

    const obj = d.objects.find((o) => o.col === col && o.row === row);
    if (obj) {
      this.interactDungeonObject(obj);
    }
  }

  private interactDungeonObject(obj: DungeonData['objects'][number]): void {
    if (obj.type === 'chest') {
      if (this.openedChestIds.has(obj.id)) {
        this.setMessage('宝箱は からっぽだ。');
      } else {
        this.openedChestIds.add(obj.id);
        if (obj.item) this.foundItems.push(obj.item);
        this.syncOpenedChestsLayer();
        this.updateHud();
        this.setMessage(obj.message);
      }
    } else if (obj.type === 'boss') {
      const itemsText =
        this.foundItems.length > 0
          ? `（所持アイテム: ${this.foundItems.slice(-4).join('・')}）`
          : '';
      this.setMessage(`【${obj.name}】 ${obj.message} ${itemsText}`);
    } else if (obj.type === 'stairs_up') {
      void this.exitDungeon();
    }
  }

  private interactCurrentOrAhead(): void {
    if (this.isTransitioning) return;

    if (this.mode === 'world') {
      const lm = this.getLandmarkAt(this.worldCol, this.worldRow);
      if (lm?.dungeonId) {
        void this.enterDungeon(lm.dungeonId);
        return;
      }
      if (lm) {
        this.setMessage(`【${lm.name}】 ${lm.description}`);
        return;
      }
      const terrain = this.meta.worldGrid[this.worldRow][this.worldCol];
      this.setMessage(`足元を調べた。ここは「${TERRAIN_NAMES[terrain]}」だ。`);
    } else if (this.activeDungeon) {
      const d = this.activeDungeon;
      const tile = d.grid[this.dungeonRow][this.dungeonCol];
      if (tile === 'stairs_up') {
        void this.exitDungeon();
        return;
      }
      const offsets: [number, number][] = [
        [0, 0],
        this.heroDir === 'up'
          ? [0, -1]
          : this.heroDir === 'down'
            ? [0, 1]
            : this.heroDir === 'left'
              ? [-1, 0]
              : [1, 0],
      ];
      for (const [dc, dr] of offsets) {
        const obj = d.objects.find(
          (o) => o.col === this.dungeonCol + dc && o.row === this.dungeonRow + dr
        );
        if (obj) {
          this.interactDungeonObject(obj);
          return;
        }
      }
      this.setMessage('あたりを調べたが、特に変わったものはない。');
    }
  }

  private async flashOverlay(mode: 'flash' | 'dark', ms: number): Promise<void> {
    this.elTransitionOverlay.classList.add(mode);
    await new Promise((r) => setTimeout(r, ms));
    this.elTransitionOverlay.classList.remove(mode);
  }

  private async enterDungeon(dungeonId: string, instant = false): Promise<void> {
    if (this.isTransitioning) return;
    const dungeon = this.meta.dungeons.find((d) => d.id === dungeonId);
    if (!dungeon) return;

    this.closeModals();
    this.isTransitioning = true;
    const wasDungeon = this.mode === 'dungeon';
    this.activeDungeon = dungeon;
    this.worldCol = dungeon.worldCol;
    this.worldRow = dungeon.worldRow;
    this.dungeonCol = dungeon.spawnCol;
    this.dungeonRow = dungeon.spawnRow;
    this.heroDir = 'up';

    this.map.setMaxBounds(null);
    this.map.setMinZoom(WORLD_ZOOM);
    this.map.setMaxZoom(DUNGEON_ZOOM);

    const targetLngLat = dungeonCellCenterLngLat(
      dungeon.worldCol,
      dungeon.worldRow,
      dungeon.spawnCol,
      dungeon.spawnRow
    );

    if (instant || wasDungeon) {
      if (!instant) await this.flashOverlay('dark', 200);
      this.map.jumpTo({
        center: targetLngLat,
        zoom: DUNGEON_ZOOM,
      });
    } else {
      this.setMessage(`【${dungeon.name}】へ 突入する…！（Z=${WORLD_ZOOM} → Z=${DUNGEON_ZOOM}）`);
      void this.flashOverlay('flash', 180);
      await new Promise<void>((resolve) => {
        this.map.once('moveend', () => resolve());
        this.map.easeTo({
          center: targetLngLat,
          zoom: DUNGEON_ZOOM,
          duration: 800,
          essential: true,
        });
      });
    }

    this.mode = 'dungeon';
    this.lockZoomToMode('dungeon');
    this.syncHeroLayer();
    this.updateHud();
    this.syncBrowserUrl();
    this.setMessage(
      `【${dungeon.name}】(${dungeon.subtitle}) に入った！ 宝箱や最奥を目指そう。階段を踏むか「だっしゅつ」で外へ出られる。`
    );
    this.isTransitioning = false;
  }

  private async exitDungeon(): Promise<void> {
    if (this.isTransitioning || !this.activeDungeon) return;

    this.closeModals();
    this.isTransitioning = true;
    const d = this.activeDungeon;
    this.worldCol = d.worldCol;
    this.worldRow = d.worldRow;
    this.heroDir = 'down';

    this.setMessage(`地上へ戻っている…！（Z=${DUNGEON_ZOOM} → Z=${WORLD_ZOOM}）`);

    this.map.setMaxBounds(null);
    this.map.setMinZoom(WORLD_ZOOM);
    this.map.setMaxZoom(DUNGEON_ZOOM);

    void this.flashOverlay('flash', 180);

    const worldLngLat = worldCellCenterLngLat(d.worldCol, d.worldRow);
    this.mode = 'world';
    this.syncHeroLayer();

    await new Promise<void>((resolve) => {
      this.map.once('moveend', () => resolve());
      this.map.easeTo({
        center: worldLngLat,
        zoom: WORLD_ZOOM,
        duration: 800,
        essential: true,
      });
    });

    this.activeDungeon = null;
    this.lockZoomToMode('world');
    this.updateHud();
    this.syncBrowserUrl();
    this.setMessage(`【${this.meta.name}】（Z=${WORLD_ZOOM}固定）へ 戻ってきた！`);
    this.isTransitioning = false;
  }

  private async warpToLandmark(lm: LandmarkData): Promise<void> {
    if (this.isTransitioning) return;
    this.closeModals();

    if (this.mode === 'dungeon') {
      await this.exitDungeon();
    }

    this.isTransitioning = true;
    await this.flashOverlay('flash', 140);

    this.worldCol = lm.col;
    this.worldRow = lm.row;
    this.heroDir = 'down';
    this.syncHeroLayer();
    this.updateHud();

    this.map.jumpTo({
      center: worldCellCenterLngLat(lm.col, lm.row),
    });

    this.isTransitioning = false;

    if (lm.dungeonId) {
      this.setMessage(`ワープで【${lm.name}】の前に 降り立った！ ${lm.description}`, [
        {
          label: `なかへ入る (Z=${DUNGEON_ZOOM})`,
          onClick: () => void this.enterDungeon(lm.dungeonId!),
        },
      ]);
    } else {
      this.setMessage(`ワープで【${lm.name}】へ 移動した！ ${lm.description}`);
    }
  }

  private bindMapInteractions(): void {
    const landmarkLayers = ['world-landmarks-icon', 'world-landmarks-label'];

    for (const layerId of landmarkLayers) {
      this.map.on('mouseenter', layerId, () => {
        this.map.getCanvas().style.cursor = 'pointer';
      });
      this.map.on('mouseleave', layerId, () => {
        this.map.getCanvas().style.cursor = '';
      });
      this.map.on('click', layerId, (e) => {
        if (this.mode !== 'world' || this.isTransitioning) return;
        const feature = e.features?.[0];
        const lmId = feature?.properties?.id as string | undefined;
        const lm = this.meta.landmarks.find((x) => x.id === lmId);
        if (!lm) return;

        const actions: MessageAction[] = [];
        if (lm.dungeonId) {
          actions.push({
            label: `ダンジョンへ入る (Z=${DUNGEON_ZOOM})`,
            onClick: () => void this.enterDungeon(lm.dungeonId!),
          });
        }
        actions.push({
          label: 'ここへワープ',
          secondary: Boolean(lm.dungeonId),
          onClick: () => void this.warpToLandmark(lm),
        });

        this.setMessage(`【${lm.name}】 ${lm.description}`, actions);
      });
    }

    this.map.on('click', 'dungeon-objects-icon', (e) => {
      if (this.mode !== 'dungeon' || !this.activeDungeon) return;
      const feature = e.features?.[0];
      const objId = feature?.properties?.id as string | undefined;
      const obj = this.activeDungeon.objects.find((o) => o.id === objId);
      if (!obj) return;
      this.setMessage(`【${obj.name}】 勇者を歩かせて近づくと調べられる！`);
    });
  }

  private buildGalleryMenu(): void {
    this.elGalleryGrid.innerHTML = '';

    for (const entry of this.catalog.maps) {
      this.elGalleryGrid.appendChild(this.createGalleryCard(entry));
    }

    this.elGalleryFooter.innerHTML =
      `<span>全 ${this.catalog.maps.length} ワールド / 総MVT容量 ${(
        this.catalog.totalBytesAllMaps / 1024
      ).toFixed(1)} KB</span>` +
      `<span>共有パラメータ: ?map=${this.meta.id}</span>`;
  }

  private createGalleryCard(entry: MapCatalogEntry): HTMLElement {
    const isActive = entry.id === this.meta.id;
    const card = document.createElement('article');
    card.className = isActive ? 'world-card active' : 'world-card';

    const thumb = renderPreviewCanvas(entry.previewRows);
    const body = document.createElement('div');
    body.className = 'world-card-body';

    const top = document.createElement('div');
    top.className = 'world-card-top';
    const nameEl = document.createElement('strong');
    nameEl.className = 'world-card-name';
    nameEl.textContent = entry.name;
    const tagEl = document.createElement('span');
    tagEl.className = 'world-card-tag';
    tagEl.textContent = entry.themeTag;
    top.append(nameEl, tagEl);

    const metaEl = document.createElement('div');
    metaEl.className = 'world-card-meta';
    metaEl.textContent = `${entry.difficulty}  洞窟×${entry.dungeonCount}  宝箱×${entry.treasureCount}  (${(
      entry.totalBytes / 1024
    ).toFixed(0)}KB)`;

    const descEl = document.createElement('div');
    descEl.className = 'world-card-desc';
    descEl.textContent = entry.description;

    const actionsEl = document.createElement('div');
    actionsEl.className = 'world-card-actions';

    const statusSpan = document.createElement('span');
    statusSpan.className = 'world-active-pill';
    statusSpan.textContent = isActive ? '★ 冒険中' : '▶ この世界へいく';

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'card-share-btn';
    shareBtn.textContent = 'URLコピー';
    shareBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void this.shareUrl(entry.id, entry.name);
    });

    actionsEl.append(statusSpan, shareBtn);
    body.append(top, metaEl, descEl, actionsEl);
    card.append(thumb, body);

    card.addEventListener('click', () => {
      void this.switchWorld(entry.id);
    });

    return card;
  }

  private buildWarpMenu(): void {
    this.elWarpList.innerHTML = '';

    const dungeons = this.meta.landmarks.filter((lm) => lm.dungeonId);
    const towns = this.meta.landmarks.filter((lm) => !lm.dungeonId);

    const addGroup = (title: string, items: LandmarkData[]) => {
      if (items.length === 0) return;
      const heading = document.createElement('div');
      heading.className = 'warp-group-title';
      heading.textContent = title;
      this.elWarpList.appendChild(heading);

      for (const lm of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'warp-item';

        const left = document.createElement('span');
        left.className = 'warp-item-left';
        const img = document.createElement('img');
        img.src = getSpriteDataUrl(`lm_${lm.type}`, 2);
        img.alt = lm.name;
        const label = document.createElement('span');
        label.textContent = lm.name;
        left.append(img, label);

        const tag = document.createElement('span');
        tag.className = `warp-tag ${lm.dungeonId ? 'dungeon' : 'world'}`;
        tag.textContent = lm.dungeonId ? `直行 Z=${DUNGEON_ZOOM}` : `Z=${WORLD_ZOOM}`;

        btn.append(left, tag);
        btn.addEventListener('click', () => {
          if (lm.dungeonId) {
            void this.enterDungeon(lm.dungeonId);
          } else {
            void this.warpToLandmark(lm);
          }
        });
        this.elWarpList.appendChild(btn);
      }
    };

    addGroup('▼ ダンジョンへ直行（Z=10固定へズーム）', dungeons);
    addGroup('▼ 城・街・村・ほこら（Z=5固定）', towns);
  }

  private buildLegendMenu(): void {
    const entries: Array<{ sprite: string; title: string; sub: string }> = [
      { sprite: 'w_grass', title: '草原', sub: '基本フィールド' },
      { sprite: 'w_forest', title: '森 / 深い森', sub: '木々の茂る森' },
      { sprite: 'w_desert', title: '砂漠', sub: '黄金の砂丘' },
      { sprite: 'w_snow', title: '雪原', sub: '極北の白銀大地' },
      { sprite: 'w_swamp', title: '毒の沼地', sub: '不気味な紫の沼' },
      { sprite: 'w_lava_field', title: '溶岩地帯', sub: '通行不可（橋で横断）' },
      { sprite: 'w_hill', title: '山・丘陵', sub: '通行できる山' },
      { sprite: 'w_mountain', title: '高山（雪山）', sub: '通行不可の険峰' },
      { sprite: 'w_sea', title: '海 / 深海', sub: '通行不可の水域' },
      { sprite: 'w_bridge', title: '橋', sub: '川・海峡・溶岩を渡る' },
      { sprite: 'lm_castle', title: '城 / 街 / 村', sub: '冒険の拠点' },
      { sprite: 'lm_cave', title: '洞窟 / 魔王城', sub: 'Z=10ダンジョン入口' },
    ];

    this.elLegendContent.innerHTML = '';
    for (const item of entries) {
      const div = document.createElement('div');
      div.className = 'legend-item';
      const img = document.createElement('img');
      img.src = getSpriteDataUrl(item.sprite, 2);
      img.alt = item.title;
      const textWrap = document.createElement('div');
      textWrap.innerHTML = `<strong>${item.title}</strong><span class="sub">${item.sub}</span>`;
      div.append(img, textWrap);
      this.elLegendContent.appendChild(div);
    }

    const s = this.meta.tileStats;
    this.elTileStats.innerHTML =
      `現在ワールド [${this.meta.id}] MVT (.pbf): ワールド(Z=${WORLD_ZOOM}) ${s.worldTileCount}枚 + ダンジョン(Z=${DUNGEON_ZOOM}) ${s.dungeonTileCount}枚 (${(
        s.totalBytes / 1024
      ).toFixed(1)} KB)<br/>` +
      `全${this.catalog.maps.length}ワールド合計: ${(this.catalog.totalBytesAllMaps / 1024).toFixed(1)} KB`;
  }

  private closeModals(): void {
    this.elGalleryModal.hidden = true;
    this.elWarpModal.hidden = true;
    this.elLegendModal.hidden = true;
  }

  private bindUiEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeModals();
        return;
      }
      if (!this.elGalleryModal.hidden) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        this.moveHero(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        this.moveHero(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        this.moveHero(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        this.moveHero(1, 0);
      } else if (e.key === ' ' || e.key === 'Enter') {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON') return;
        e.preventDefault();
        this.interactCurrentOrAhead();
      }
    });

    document.querySelectorAll<HTMLButtonElement>('.dpad-btn[data-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = btn.dataset.dir;
        if (dir === 'up') this.moveHero(0, -1);
        else if (dir === 'down') this.moveHero(0, 1);
        else if (dir === 'left') this.moveHero(-1, 0);
        else if (dir === 'right') this.moveHero(1, 0);
      });
    });

    document.getElementById('btn-interact')?.addEventListener('click', () => {
      this.interactCurrentOrAhead();
    });

    this.elBtnAction.addEventListener('click', () => {
      if (this.mode === 'dungeon') {
        void this.exitDungeon();
      } else {
        const lm = this.getLandmarkAt(this.worldCol, this.worldRow);
        if (lm?.dungeonId) {
          void this.enterDungeon(lm.dungeonId);
        }
      }
    });

    // 10-World Gallery Modal
    this.elBtnGallery.addEventListener('click', () => {
      const willOpen = this.elGalleryModal.hidden;
      this.closeModals();
      if (willOpen) this.buildGalleryMenu();
      this.elGalleryModal.hidden = !willOpen;
    });
    document.getElementById('btn-close-gallery')?.addEventListener('click', () => {
      this.elGalleryModal.hidden = true;
    });

    // Share current map / dungeon URL
    this.elBtnShare.addEventListener('click', () => {
      const label =
        this.mode === 'dungeon' && this.activeDungeon
          ? `${this.meta.name}・${this.activeDungeon.name}`
          : this.meta.name;
      void this.shareUrl(
        this.meta.id,
        label,
        this.mode === 'dungeon' ? this.activeDungeon?.id : undefined
      );
    });

    // Warp (ワープ) modal toggle
    this.elBtnWarp.addEventListener('click', () => {
      const willOpen = this.elWarpModal.hidden;
      this.closeModals();
      this.elWarpModal.hidden = !willOpen;
    });
    document.getElementById('btn-close-warp')?.addEventListener('click', () => {
      this.elWarpModal.hidden = true;
    });

    // Legend modal toggle
    this.elBtnLegend.addEventListener('click', () => {
      const willOpen = this.elLegendModal.hidden;
      this.closeModals();
      this.elLegendModal.hidden = !willOpen;
    });
    document.getElementById('btn-close-legend')?.addEventListener('click', () => {
      this.elLegendModal.hidden = true;
    });

    this.elBtnCenter.addEventListener('click', () => {
      this.map.jumpTo({
        center: this.getCurrentHeroLngLat(),
      });
    });

    this.elBtnMvt.addEventListener('click', () => {
      const next = !this.map.showTileBoundaries;
      this.map.showTileBoundaries = next;
      this.elMvtState.textContent = next ? 'ON' : 'OFF';
      this.setMessage(
        next
          ? 'MVT（ベクトルタイル）の境界枠とタイル座標 (z/x/y) を表示しました！'
          : 'MVTの境界枠表示をオフにしました。'
      );
    });
  }
}

const app = new RpgMapApp();
app.init().catch((err) => {
  console.error(err);
  const el = document.getElementById('message-text');
  if (el) {
    el.textContent = `エラーが発生しました: ${String(err)}`;
  }
});
