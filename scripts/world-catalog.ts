import { WORLD_COLS, WORLD_ROWS } from '../src/shared/projection.ts';
import type { DungeonData, LandmarkData, WorldTerrainType } from '../src/shared/types.ts';
import { buildDungeonFromSpec, type DungeonSpec } from './dungeon-templates.ts';
import { buildDungeons as buildAriaDungeons, buildWorldGrid as buildAriaWorld } from './world-data.ts';

export interface BuiltWorld {
  id: string;
  name: string;
  subtitle: string;
  themeTag: string;
  difficulty: string;
  description: string;
  startCol: number;
  startRow: number;
  grid: WorldTerrainType[][];
  landmarks: LandmarkData[];
  dungeons: DungeonData[];
}

function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2d(x0, y0, seed);
  const b = hash2d(x0 + 1, y0, seed);
  const c = hash2d(x0, y0 + 1, seed);
  const d = hash2d(x0 + 1, y0 + 1, seed);

  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    smoothNoise(x, y, 8, seed) * 0.55 +
    smoothNoise(x, y, 4, seed + 17) * 0.3 +
    smoothNoise(x, y, 2, seed + 53) * 0.15
  );
}

function ellipseScore(c: number, r: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (c - cx) / rx;
  const dy = (r - cy) / ry;
  return 1 - (dx * dx + dy * dy);
}

function makeEmptyLand(): boolean[][] {
  return Array.from({ length: WORLD_ROWS }, () =>
    Array.from({ length: WORLD_COLS }, () => false)
  );
}

function paintCircle(isLand: boolean[][], cx: number, cy: number, radius: number, value = true): void {
  for (let r = Math.max(3, cy - radius); r <= Math.min(WORLD_ROWS - 4, cy + radius); r++) {
    for (let c = Math.max(3, cx - radius); c <= Math.min(WORLD_COLS - 4, cx + radius); c++) {
      if ((c - cx) * (c - cx) + (r - cy) * (r - cy) <= radius * radius) {
        isLand[r][c] = value;
      }
    }
  }
}

function initSeaGrid(isLand: boolean[][]): WorldTerrainType[][] {
  const grid: WorldTerrainType[][] = Array.from({ length: WORLD_ROWS }, () =>
    Array.from({ length: WORLD_COLS }, () => 'deep_sea' as WorldTerrainType)
  );
  for (let r = 0; r < WORLD_ROWS; r++) {
    for (let c = 0; c < WORLD_COLS; c++) {
      if (isLand[r][c]) {
        grid[r][c] = 'grass';
        continue;
      }
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2 && !near; dc++) {
          if (Math.abs(dr) + Math.abs(dc) > 2) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < WORLD_ROWS && nc >= 0 && nc < WORLD_COLS && isLand[nr][nc]) {
            near = true;
          }
        }
      }
      grid[r][c] = near ? 'sea' : 'deep_sea';
    }
  }
  return grid;
}

function carvePath(
  grid: WorldTerrainType[][],
  points: [number, number][],
  roadTerrain: WorldTerrainType = 'road'
): void {
  for (let i = 0; i < points.length - 1; i++) {
    let [c, r] = points[i];
    const [tc, tr] = points[i + 1];
    while (c !== tc || r !== tr) {
      const cur = grid[r][c];
      if (cur === 'sea' || cur === 'deep_sea' || cur === 'river' || cur === 'lava_field') {
        grid[r][c] = 'bridge';
      } else {
        grid[r][c] = roadTerrain;
      }
      if (c !== tc) c += c < tc ? 1 : -1;
      else if (r !== tr) r += r < tr ? 1 : -1;
    }
    const endCur = grid[tr][tc];
    if (endCur === 'sea' || endCur === 'deep_sea' || endCur === 'river' || endCur === 'lava_field') {
      grid[tr][tc] = 'bridge';
    } else {
      grid[tr][tc] = roadTerrain;
    }
  }
}

function buildWorldFromBlueprint(opts: {
  id: string;
  name: string;
  subtitle: string;
  themeTag: string;
  difficulty: string;
  description: string;
  seed: number;
  startCol: number;
  startRow: number;
  shapeFn: (c: number, r: number, n: number) => boolean;
  biomeFn: (c: number, r: number, elev: number, moist: number) => WorldTerrainType;
  landmarks: LandmarkData[];
  roads: Array<{ points: [number, number][]; terrain?: WorldTerrainType }>;
  dungeonSpecs: DungeonSpec[];
  postProcess?: (grid: WorldTerrainType[][]) => void;
}): BuiltWorld {
  const isLand = makeEmptyLand();

  for (let r = 3; r < WORLD_ROWS - 3; r++) {
    for (let c = 3; c < WORLD_COLS - 3; c++) {
      const n = (fbm(c, r, opts.seed) - 0.5) * 0.55;
      if (opts.shapeFn(c, r, n)) {
        isLand[r][c] = true;
      }
    }
  }

  for (const lm of opts.landmarks) {
    paintCircle(isLand, lm.col, lm.row, 2, true);
  }
  paintCircle(isLand, opts.startCol, opts.startRow, 2, true);

  const grid = initSeaGrid(isLand);

  for (let r = 0; r < WORLD_ROWS; r++) {
    for (let c = 0; c < WORLD_COLS; c++) {
      if (!isLand[r][c]) continue;
      const elev = fbm(c, r, opts.seed + 101);
      const moist = fbm(c, r, opts.seed + 202);
      grid[r][c] = opts.biomeFn(c, r, elev, moist);
    }
  }

  if (opts.postProcess) {
    opts.postProcess(grid);
  }

  for (const road of opts.roads) {
    carvePath(grid, road.points, road.terrain ?? 'road');
  }

  // Ensure start and landmark tiles are always walkable
  const blocked = new Set<WorldTerrainType>(['deep_sea', 'sea', 'river', 'mountain', 'lava_field']);
  if (blocked.has(grid[opts.startRow][opts.startCol])) {
    grid[opts.startRow][opts.startCol] = 'road';
  }
  for (const lm of opts.landmarks) {
    if (blocked.has(grid[lm.row][lm.col])) {
      grid[lm.row][lm.col] = 'road';
    }
  }

  const dungeons = opts.dungeonSpecs.map((spec) => buildDungeonFromSpec(spec));

  return {
    id: opts.id,
    name: opts.name,
    subtitle: opts.subtitle,
    themeTag: opts.themeTag,
    difficulty: opts.difficulty,
    description: opts.description,
    startCol: opts.startCol,
    startRow: opts.startRow,
    grid,
    landmarks: opts.landmarks,
    dungeons,
  };
}

export function buildAllWorlds(): BuiltWorld[] {
  // 1. アリア大陸 (Classic DQ balanced world)
  const ariaBase = buildAriaWorld();
  const aria: BuiltWorld = {
    id: 'aria',
    name: 'アリア大陸',
    subtitle: '草原・森・砂漠・雪山・魔王島の王道世界',
    themeTag: '王道バランス',
    difficulty: '★☆☆☆☆',
    description: 'アリア城から旅立ち、森・高山・砂漠・海峡の橋を越えて魔王島を目指す王道RPGマップ。',
    startCol: ariaBase.startCol,
    startRow: ariaBase.startRow,
    grid: ariaBase.grid,
    landmarks: ariaBase.landmarks,
    dungeons: buildAriaDungeons(),
  };

  // 2. 灼熱の火山大陸 イグニス
  const ignis = buildWorldFromBlueprint({
    id: 'ignis',
    name: '灼熱の火山大陸 イグニス',
    subtitle: '煮えたぎる溶岩湖と黒曜の連峰',
    themeTag: '火山・溶岩',
    difficulty: '★★★☆☆',
    description: '中央に巨大なマグマカルデラが広がる火山島。溶岩に架かる橋を渡り、炎の神殿と黒曜城を目指す。',
    seed: 1201,
    startCol: 14,
    startRow: 34,
    shapeFn: (c, r, n) => {
      const main = ellipseScore(c, r, 32, 24, 23, 17);
      const eastPeak = ellipseScore(c, r, 49, 16, 10, 9);
      return Math.max(main, eastPeak) + n > 0.08;
    },
    biomeFn: (c, r, elev, moist) => {
      const caldera = ellipseScore(c, r, 32, 23, 11, 8);
      if (caldera > 0.25 && elev < 0.65) return 'lava_field';
      if (elev > 0.67) return 'mountain';
      if (elev > 0.50) return 'hill';
      if (moist > 0.62) return 'swamp';
      if (c < 20 && r > 28) return 'grass';
      return 'desert';
    },
    landmarks: [
      { id: 'ignis-town', name: '鍛冶の町 バルカン', type: 'town', col: 14, row: 33, description: '火山の熱で名剣を鍛える鍛冶師の町。' },
      { id: 'ignis-shrine', name: '炎守のほこら', type: 'shrine', col: 21, row: 17, description: 'カルデラの北西を見守る古のほこら。' },
      { id: 'ignis-village', name: '灰の村 アッシュ', type: 'village', col: 44, row: 33, description: '火山灰の丘に寄り添う小さな村。' },
      { id: 'ignis-cave-1', name: '灼熱の溶岩洞', type: 'cave', col: 24, row: 24, description: 'カルデラ縁に口を開けるマグマの洞窟。', dungeonId: 'ignis-lava-cave' },
      { id: 'ignis-cave-2', name: '黒曜の古代神殿', type: 'cave', col: 36, row: 14, description: '火山脈の奥に埋もれた炎の神殿。', dungeonId: 'ignis-temple' },
      { id: 'ignis-castle', name: '炎帝城 イグニス', type: 'demon_castle', col: 49, row: 18, description: '溶岩と高山に守られた炎の覇王の城！', dungeonId: 'ignis-castle' },
    ],
    roads: [
      { points: [[14, 34], [14, 33], [14, 24], [24, 24], [32, 24], [44, 24], [44, 33]] },
      { points: [[14, 24], [21, 17], [36, 14], [49, 18]] },
      { points: [[32, 24], [32, 14], [36, 14]] },
    ],
    dungeonSpecs: [
      {
        id: 'ignis-lava-cave',
        name: '灼熱の溶岩洞',
        subtitle: 'B1F — マグマ回廊',
        theme: 'cave',
        template: 'volcano_caldera',
        worldCol: 24,
        worldRow: 24,
        chests: [{ item: 'ほのおのたて' }, { item: '火竜のうろこ' }, { item: '500G' }],
        boss: { name: '溶岩の守護像', message: '「炎の試練を越えた者よ、マグマの鍵を授けよう！」', item: 'マグマの鍵' },
      },
      {
        id: 'ignis-temple',
        name: '黒曜の古代神殿',
        subtitle: '火の神の祭壇',
        theme: 'ruins',
        template: 'pyramid_ruins',
        worldCol: 36,
        worldRow: 14,
        chests: [{ item: 'ほのおのつるぎ' }, { item: '太陽の指輪' }, { item: 'せかいじゅのしずく' }],
        boss: { name: '炎神の聖火', message: '聖なる炎が勇者の武器に宿った！', item: '聖火の紋章' },
      },
      {
        id: 'ignis-castle',
        name: '炎帝城 イグニス',
        subtitle: '玉座 — 紅蓮の間',
        theme: 'demon_castle',
        template: 'demon_throne',
        worldCol: 49,
        worldRow: 18,
        chests: [{ item: '紅蓮のよろい' }, { item: '不死鳥の羽' }],
        boss: { name: '炎帝 イグニオン', message: '「このマグマの玉座まで来るとはな！ 焼き尽くしてくれる！」' },
      },
    ],
  });

  // 3. 多島海 アルキペラゴ
  const archipelago = buildWorldFromBlueprint({
    id: 'archipelago',
    name: '多島海 アルキペラゴ',
    subtitle: '7つの島を長い木の橋で繋ぐ群島世界',
    themeTag: '群島・大海原',
    difficulty: '★★☆☆☆',
    description: 'エメラルドの海に点在する島々を橋で渡り歩く爽やかなマップ。海底洞窟や海賊の砦が待つ！',
    seed: 1303,
    startCol: 12,
    startRow: 24,
    shapeFn: (c, r, n) => {
      const islands = [
        ellipseScore(c, r, 12, 24, 6.5, 6.5), // West Home Isle
        ellipseScore(c, r, 24, 13, 6.0, 5.2), // NW Forest Isle
        ellipseScore(c, r, 26, 34, 6.5, 5.5), // SW Sand Isle
        ellipseScore(c, r, 35, 22, 6.0, 5.8), // Center Trade Isle
        ellipseScore(c, r, 47, 12, 6.2, 5.0), // NE Peak Isle
        ellipseScore(c, r, 50, 34, 6.5, 5.8), // SE Pirate Isle
      ];
      return Math.max(...islands) + n * 0.7 > 0.12;
    },
    biomeFn: (c, r, elev, moist) => {
      if (r > 29 && c < 34) return elev > 0.65 ? 'hill' : 'desert';
      if (c > 42 && r < 18) return elev > 0.56 ? 'mountain' : 'hill';
      if (elev > 0.72) return 'mountain';
      if (elev > 0.58) return 'hill';
      if (moist > 0.62) return 'dense_forest';
      if (moist > 0.47) return 'forest';
      return 'grass';
    },
    landmarks: [
      { id: 'arch-castle', name: '潮風の城 ポルト', type: 'castle', col: 12, row: 23, description: '多島海を治める海洋王国の白亜の城。' },
      { id: 'arch-town', name: '交易島 マーレ', type: 'town', col: 35, row: 22, description: 'すべての海橋が集まる賑やかな海上都市。' },
      { id: 'arch-village', name: 'ヤシの村 ココ', type: 'village', col: 26, row: 34, description: '白い砂浜に囲まれた南国の漁村。' },
      { id: 'arch-shrine', name: '海神のほこら', type: 'shrine', col: 24, row: 13, description: '航海安全を祈る青い屋根のほこら。' },
      { id: 'arch-cave-1', name: '珊瑚の海底洞窟', type: 'cave', col: 21, row: 15, description: '潮が引いたときに現れる水没洞窟。', dungeonId: 'arch-sunken' },
      { id: 'arch-cave-2', name: '嵐山の洞窟', type: 'cave', col: 47, row: 13, description: '北東の孤島にそびえる険しい岩山の洞窟。', dungeonId: 'arch-storm' },
      { id: 'arch-fort', name: '海賊王の砦', type: 'demon_castle', col: 51, row: 34, description: '南東の島に築かれた伝説の海賊団の本拠地！', dungeonId: 'arch-pirate' },
    ],
    roads: [
      { points: [[12, 24], [12, 23], [24, 23], [35, 22]] },
      { points: [[24, 23], [24, 15], [21, 15], [24, 13]] },
      { points: [[35, 22], [35, 34], [26, 34]] },
      { points: [[35, 22], [47, 22], [47, 13]] },
      { points: [[35, 34], [51, 34]] },
    ],
    dungeonSpecs: [
      {
        id: 'arch-sunken',
        name: '珊瑚の海底洞窟',
        subtitle: '満ち潮の地下空洞',
        theme: 'ice',
        template: 'sunken_cavern',
        worldCol: 21,
        worldRow: 15,
        chests: [{ item: '人魚のうろこ' }, { item: '真珠の首飾り' }, { item: 'みずのリング' }],
        boss: { name: '海神の三叉槍', message: '波の音が響き、「海神の三叉槍」が輝きを放った！', item: '海神の三叉槍' },
      },
      {
        id: 'arch-storm',
        name: '嵐山の洞窟',
        subtitle: '雷鳴の石窟',
        theme: 'cave',
        template: 'classic_cave',
        worldCol: 47,
        worldRow: 13,
        chests: [{ item: 'はやてのリング' }, { item: 'いかずちの杖' }, { item: '600G' }],
        boss: { name: '嵐の精霊石', message: '追い風が勇者を包み、すべての島への航路が開かれた！', item: '嵐のオーブ' },
      },
      {
        id: 'arch-pirate',
        name: '海賊王の砦',
        subtitle: '黄金の財宝庫',
        theme: 'demon_castle',
        template: 'twin_fortress',
        worldCol: 51,
        worldRow: 34,
        chests: [{ item: '海賊のサーベル' }, { item: '大金貨1000G' }, { item: 'キャプテンハット' }],
        boss: { name: '幽霊船長 バルボッサ', message: '「ワッハッハ！ ワシの財宝を奪いに来たか、面白い！」' },
      },
    ],
  });

  // 4. 氷結の極北 フレイア
  const freya = buildWorldFromBlueprint({
    id: 'freya',
    name: '氷結の極北 フレイア',
    subtitle: '白銀の雪原とそびえ立つ雪山連峰',
    themeTag: '雪原・氷河',
    difficulty: '★★★☆☆',
    description: '一面を雪と氷に覆われた極北の大陸。凍てつく山脈の峠を越え、氷の宮殿に挑む！',
    seed: 1407,
    startCol: 16,
    startRow: 36,
    shapeFn: (c, r, n) => {
      const south = ellipseScore(c, r, 24, 34, 15, 9);
      const north = ellipseScore(c, r, 36, 17, 20, 13);
      return Math.max(south, north) + n > 0.08;
    },
    biomeFn: (c, r, elev, moist) => {
      if (r > 35 && c < 24) return moist > 0.55 ? 'forest' : 'grass';
      if (elev > 0.63) return 'mountain';
      if (elev > 0.50) return 'hill';
      if (moist > 0.64) return 'dense_forest';
      return 'snow';
    },
    landmarks: [
      { id: 'freya-town', name: '南の港町 ベルゲン', type: 'town', col: 16, row: 35, description: '極北大陸の玄関口。暖かい暖炉の宿がある。' },
      { id: 'freya-village', name: '雪原の村 トロム', type: 'village', col: 28, row: 27, description: '白銀の森に囲まれた猟師の村。' },
      { id: 'freya-shrine', name: 'オーロラのほこら', type: 'shrine', col: 44, row: 25, description: '夜空のオーロラを観測する神秘のほこら。' },
      { id: 'freya-cave-1', name: '氷河の裂け目', type: 'cave', col: 23, row: 18, description: '万年氷の奥へ続く青き洞窟。', dungeonId: 'freya-glacier' },
      { id: 'freya-cave-2', name: '吹雪の迷宮', type: 'cave', col: 48, row: 17, description: '北東の雪山に穿たれた古代氷窟。', dungeonId: 'freya-labyrinth' },
      { id: 'freya-castle', name: '氷女王の宮殿 フレイア', type: 'demon_castle', col: 36, row: 10, description: '極北の最果てに輝くクリスタルの城！', dungeonId: 'freya-palace' },
    ],
    roads: [
      { points: [[16, 36], [16, 35], [28, 35], [28, 27], [44, 27], [44, 25], [48, 25], [48, 17]], terrain: 'snow' },
      { points: [[28, 27], [28, 18], [23, 18], [23, 10], [36, 10]], terrain: 'road' },
      { points: [[48, 17], [36, 17], [36, 10]], terrain: 'snow' },
    ],
    dungeonSpecs: [
      {
        id: 'freya-glacier',
        name: '氷河の裂け目',
        subtitle: '蒼氷の回廊',
        theme: 'ice',
        template: 'ice_glacier',
        worldCol: 23,
        worldRow: 18,
        chests: [{ item: 'こおりの盾' }, { item: '毛皮のマント' }, { item: '800G' }],
        boss: { name: '氷結晶の守護者', message: '「凍てつく試練を乗り越えたな。白銀のカギを授けよう！」', item: '白銀のカギ' },
      },
      {
        id: 'freya-labyrinth',
        name: '吹雪の迷宮',
        subtitle: '無限氷回廊',
        theme: 'ice',
        template: 'spiral_labyrinth',
        worldCol: 48,
        worldRow: 17,
        chests: [{ item: '吹雪の剣' }, { item: 'エルフののみぐすり' }, { item: '氷の指輪' }],
        boss: { name: '永久凍土のオーブ', message: '澄み渡る青い光が勇者を照らした！', item: '氷のオーブ' },
      },
      {
        id: 'freya-palace',
        name: '氷女王の宮殿 フレイア',
        subtitle: '最上階 — 氷晶の玉座',
        theme: 'ice',
        template: 'twin_fortress',
        worldCol: 36,
        worldRow: 10,
        chests: [{ item: '光のドレス' }, { item: '賢者の杖' }, { item: 'ダイヤモンド' }],
        boss: { name: '氷の女王 フレイア', message: '「この極寒の玉座に辿り着くとは…お前の熱き心、試させてもらうわ！」' },
      },
    ],
  });

  // 5. 黄金砂漠 アラビア
  const arabia = buildWorldFromBlueprint({
    id: 'arabia',
    name: '黄金砂漠 アラビア',
    subtitle: '果てしない砂海とオアシス・古代ピラミッド群',
    themeTag: '大砂漠・遺跡',
    difficulty: '★★☆☆☆',
    description: '黄金の砂丘と緑のオアシス都市、そして3つの古代ピラミッド迷宮が眠る広大な砂漠大陸。',
    seed: 1511,
    startCol: 31,
    startRow: 25,
    shapeFn: (c, r, n) => {
      const main = ellipseScore(c, r, 32, 24, 24, 17);
      return main + n > 0.08;
    },
    biomeFn: (c, r, elev, _moist) => {
      const oasis1 = ellipseScore(c, r, 31, 24, 4.2, 3.5);
      const oasis2 = ellipseScore(c, r, 15, 19, 3.5, 3.0);
      const oasis3 = ellipseScore(c, r, 48, 29, 3.8, 3.2);
      if (oasis1 > 0.45 || oasis2 > 0.5 || oasis3 > 0.5) return 'grass';
      if (elev > 0.72) return 'mountain';
      if (elev > 0.58) return 'hill';
      return 'desert';
    },
    postProcess: (grid) => {
      // Sparkling oasis ponds
      grid[23][32] = 'sea';
      grid[18][16] = 'sea';
      grid[29][49] = 'sea';
    },
    landmarks: [
      { id: 'arab-castle', name: '王宮 オアシス', type: 'castle', col: 31, row: 24, description: '砂漠中央の大オアシスに建つ黄金の王宮。' },
      { id: 'arab-town-w', name: 'キャラバン宿 西風', type: 'town', col: 15, row: 19, description: '西のオアシスで旅商人が集う宿場町。' },
      { id: 'arab-town-e', name: '蜃気楼の街 ミラージュ', type: 'town', col: 48, row: 29, description: '東の砂丘の果てに輝く幻の交易都市。' },
      { id: 'arab-shrine', name: '星読みのほこら', type: 'shrine', col: 32, row: 38, description: '砂漠の星空から方角を占うほこら。' },
      { id: 'arab-pyr-1', name: '西のピラミッド', type: 'cave', col: 14, row: 32, description: '黄金の棺が眠る古代王の墓。', dungeonId: 'arab-pyr-west' },
      { id: 'arab-pyr-2', name: '北の砂岩迷宮', type: 'cave', col: 33, row: 11, description: '砂嵐に半ば埋もれた地下神殿。', dungeonId: 'arab-pyr-north' },
      { id: 'arab-pyr-3', name: '大ファラオ神殿', type: 'demon_castle', col: 49, row: 15, description: '砂漠最大のピラミッド。太陽王の秘宝が眠る！', dungeonId: 'arab-pharaoh' },
    ],
    roads: [
      { points: [[31, 25], [31, 24], [15, 24], [15, 19]], terrain: 'road' },
      { points: [[15, 24], [14, 32], [32, 38], [48, 38], [48, 29]], terrain: 'desert' },
      { points: [[31, 24], [48, 24], [48, 29]], terrain: 'road' },
      { points: [[31, 24], [33, 11], [49, 15]], terrain: 'desert' },
    ],
    dungeonSpecs: [
      {
        id: 'arab-pyr-west',
        name: '西のピラミッド',
        subtitle: '玄室 — 砂金の回廊',
        theme: 'ruins',
        template: 'spiral_labyrinth',
        worldCol: 14,
        worldRow: 32,
        chests: [{ item: 'おうごんのツメ' }, { item: 'ルビーのうでわ' }, { item: '777G' }],
        boss: { name: 'スフィンクスの石像', message: '「知恵ある旅人よ、砂漠の秘鍵を授けよう！」', item: '砂漠の秘鍵' },
      },
      {
        id: 'arab-pyr-north',
        name: '北の砂岩迷宮',
        subtitle: '地下地下水路',
        theme: 'ruins',
        template: 'classic_cave',
        worldCol: 33,
        worldRow: 11,
        chests: [{ item: '魔法の絨毯の切れ端' }, { item: '星降るうでわ' }, { item: '500G' }],
        boss: { name: '古代オアシスの泉', message: '枯れない泉の水が勇者の体力を全回復した！', item: '生命の聖水' },
      },
      {
        id: 'arab-pharaoh',
        name: '大ファラオ神殿',
        subtitle: '最奥 — 太陽王の間',
        theme: 'ruins',
        template: 'pyramid_ruins',
        worldCol: 49,
        worldRow: 15,
        chests: [{ item: '太陽の王冠' }, { item: 'ファラオの杖' }, { item: '2000G' }],
        boss: { name: '太陽王 ラムセス', message: '「我が神殿の謎を解いたか！ 永遠の黄金を称えよう！」' },
      },
    ],
  });

  // 6. 大樹海 ユグドラシル
  const yggdrasil = buildWorldFromBlueprint({
    id: 'yggdrasil',
    name: '大樹海 ユグドラシル',
    subtitle: '深い森と清流が織りなす精霊の緑大陸',
    themeTag: '密林・精霊',
    difficulty: '★★☆☆☆',
    description: '鬱蒼とした森と清らかな川が張り巡らされた緑の迷宮。木の橋を渡って世界樹の根元を目指す。',
    seed: 1613,
    startCol: 14,
    startRow: 24,
    shapeFn: (c, r, n) => {
      const main = ellipseScore(c, r, 32, 24, 24, 17);
      return main + n > 0.06;
    },
    biomeFn: (_c, _r, elev, moist) => {
      if (elev > 0.74) return 'mountain';
      if (elev > 0.62) return 'hill';
      if (moist > 0.56) return 'dense_forest';
      if (moist > 0.36) return 'forest';
      return 'grass';
    },
    postProcess: (grid) => {
      // Twin scenic rivers winding across the forest
      for (let r = 8; r < 40; r++) {
        const c1 = Math.round(24 + Math.sin(r * 0.25) * 3);
        const c2 = Math.round(42 + Math.cos(r * 0.22) * 3);
        if (grid[r][c1] !== 'sea' && grid[r][c1] !== 'deep_sea') grid[r][c1] = 'river';
        if (grid[r][c2] !== 'sea' && grid[r][c2] !== 'deep_sea') grid[r][c2] = 'river';
      }
    },
    landmarks: [
      { id: 'ygg-village-1', name: '木漏れ日の村 リフ', type: 'village', col: 14, row: 23, description: '大樹海の西端に佇むエルフの村。' },
      { id: 'ygg-town', name: '森の都 シルヴァン', type: 'town', col: 32, row: 24, description: '二つの川に挟まれた美しい緑の都。' },
      { id: 'ygg-shrine-n', name: '風の精霊ほこら', type: 'shrine', col: 32, row: 11, description: '森の風が吹き抜ける北のほこら。' },
      { id: 'ygg-shrine-s', name: '泉の精霊ほこら', type: 'shrine', col: 32, row: 36, description: '透き通る湧き水が溢れる南のほこら。' },
      { id: 'ygg-cave-1', name: '古樹の根の洞窟', type: 'cave', col: 18, row: 13, description: '巨大な木の根が絡み合う地下洞窟。', dungeonId: 'ygg-roots' },
      { id: 'ygg-cave-2', name: '霧の瀑布洞', type: 'cave', col: 46, row: 33, description: '滝の裏側に隠された静かな水洞。', dungeonId: 'ygg-falls' },
      { id: 'ygg-tree', name: '世界樹の神殿', type: 'castle', col: 50, row: 19, description: '千年の歴史を誇る大樹海の心臓部！', dungeonId: 'ygg-sanctuary' },
    ],
    roads: [
      { points: [[14, 24], [14, 23], [32, 24], [50, 24], [50, 19]] },
      { points: [[14, 23], [18, 13], [32, 11], [32, 24], [32, 36], [46, 33], [50, 24]] },
    ],
    dungeonSpecs: [
      {
        id: 'ygg-roots',
        name: '古樹の根の洞窟',
        subtitle: '地下樹根迷宮',
        theme: 'cave',
        template: 'spiral_labyrinth',
        worldCol: 18,
        worldRow: 13,
        chests: [{ item: '妖精の笛' }, { item: 'せかいじゅの葉' }, { item: 'みどりのコケ' }],
        boss: { name: '古樹の精霊', message: '「森を愛する者よ、世界樹の祝福を授けよう！」', item: '精霊の雫' },
      },
      {
        id: 'ygg-falls',
        name: '霧の瀑布洞',
        subtitle: '清流の地下湖',
        theme: 'ice',
        template: 'sunken_cavern',
        worldCol: 46,
        worldRow: 33,
        chests: [{ item: '水の羽衣' }, { item: 'エメラルド' }, { item: '550G' }],
        boss: { name: '清流の守護竜', message: '「濁りなき瞳を持つ勇者よ、先へ進むがよい！」', item: '竜のうろこ' },
      },
      {
        id: 'ygg-sanctuary',
        name: '世界樹の神殿',
        subtitle: '聖域 — 生命の祭壇',
        theme: 'ruins',
        template: 'twin_fortress',
        worldCol: 50,
        worldRow: 19,
        chests: [{ item: '世界樹の剣' }, { item: '祝福の杖' }, { item: '金の果実' }],
        boss: { name: '世界樹の守護神', message: '「よくぞ辿り着いた。大樹海の光は永遠に共にある！」' },
      },
    ],
  });

  // 7. 毒霧の沼地 ヴェノム
  const venom = buildWorldFromBlueprint({
    id: 'venom',
    name: '毒霧の沼地 ヴェノム',
    subtitle: '紫の毒沼と暗黒の森に沈む呪いの湿地帯',
    themeTag: '毒沼・ダーク',
    difficulty: '★★★★☆',
    description: '大半が毒の沼地と深い森に覆われた危険地帯。わずかな街道と砦を頼りに呪いの城へ迫る！',
    seed: 1719,
    startCol: 11,
    startRow: 24,
    shapeFn: (c, r, n) => {
      const west = ellipseScore(c, r, 18, 24, 12, 13);
      const east = ellipseScore(c, r, 44, 24, 14, 15);
      return Math.max(west, east) + n > 0.08;
    },
    biomeFn: (c, r, elev, moist) => {
      if (c < 15 && Math.abs(r - 24) < 5) return 'grass';
      if (elev > 0.70) return 'mountain';
      if (elev > 0.58) return 'hill';
      if (moist > 0.44) return 'swamp';
      return 'dense_forest';
    },
    landmarks: [
      { id: 'ven-town', name: '前線基地 キュア', type: 'town', col: 11, row: 23, description: 'どくけし草が山ほど売られている浄化の砦町。' },
      { id: 'ven-shrine', name: '浄化のほこら', type: 'shrine', col: 25, row: 17, description: '毒霧を退ける結界が張られたほこら。' },
      { id: 'ven-village', name: '霧隠れの村', type: 'village', col: 28, row: 32, description: '沼のほとりにひっそり残る古い村。' },
      { id: 'ven-cave-1', name: '沼底の地下墓地', type: 'cave', col: 36, row: 15, description: '毒沼の下に広がる不気味な地下迷宮。', dungeonId: 'ven-crypt' },
      { id: 'ven-cave-2', name: '腐海の魔窟', type: 'cave', col: 41, row: 34, description: '紫の霧が立ち込める魔物の巣窟。', dungeonId: 'ven-den' },
      { id: 'ven-castle', name: '毒王城 ヴェノム', type: 'demon_castle', col: 51, row: 23, description: 'すべての毒霧の源たる呪われし黒城！', dungeonId: 'ven-castle' },
    ],
    roads: [
      { points: [[11, 24], [11, 23], [25, 23], [25, 17], [36, 15], [51, 15], [51, 23]], terrain: 'road' },
      { points: [[25, 23], [28, 32], [41, 34], [51, 34], [51, 23]], terrain: 'swamp' },
    ],
    dungeonSpecs: [
      {
        id: 'ven-crypt',
        name: '沼底の地下墓地',
        subtitle: '静寂のカタコンベ',
        theme: 'demon_castle',
        template: 'classic_cave',
        worldCol: 36,
        worldRow: 15,
        chests: [{ item: 'どくがのナイフ' }, { item: '満月草の束' }, { item: '650G' }],
        boss: { name: '亡霊騎士', message: '「呪いを解く鍵を託す…我が主を止めてくれ！」', item: '浄化の銀鍵' },
      },
      {
        id: 'ven-den',
        name: '腐海の魔窟',
        subtitle: '毒液の地下湖',
        theme: 'cave',
        template: 'sunken_cavern',
        worldCol: 41,
        worldRow: 34,
        chests: [{ item: '破毒のリング' }, { item: 'ミスリルヘルム' }, { item: '900G' }],
        boss: { name: '毒竜の祭壇', message: '毒霧を払う「浄化の光珠」を手に入れた！', item: '浄化の光珠' },
      },
      {
        id: 'ven-castle',
        name: '毒王城 ヴェノム',
        subtitle: '最上階 — 呪縛の玉座',
        theme: 'demon_castle',
        template: 'demon_throne',
        worldCol: 51,
        worldRow: 23,
        chests: [{ item: '聖者のよろい' }, { item: '賢者の石' }],
        boss: { name: '毒霧魔王 ヴェノモス', message: '「ククク…この沼を生き抜いて来たか。ならば直々に葬ろう！」' },
      },
    ],
  });

  // 8. 双子大陸 ジェミニ
  const gemini = buildWorldFromBlueprint({
    id: 'gemini',
    name: '双子大陸 ジェミニ',
    subtitle: '緑の西大陸と砂漠の東大陸を結ぶ海峡大橋',
    themeTag: '双子大陸・対決',
    difficulty: '★★★☆☆',
    description: '西の緑豊かな王国と、東の砂漠＆火山帝国が中央の中立島と巨大な大橋で結ばれる二極世界。',
    seed: 1823,
    startCol: 14,
    startRow: 24,
    shapeFn: (c, r, n) => {
      const west = ellipseScore(c, r, 15, 24, 10, 15);
      const east = ellipseScore(c, r, 49, 24, 10, 15);
      const mid = ellipseScore(c, r, 32, 24, 4.2, 4.2);
      if (c >= 25 && c <= 39 && Math.abs(r - 24) > 5) return false;
      return Math.max(west, east, mid) + n * 0.8 > 0.1;
    },
    biomeFn: (c, _r, elev, moist) => {
      if (c < 26) {
        // West: Lush green continent
        if (elev > 0.72) return 'mountain';
        if (elev > 0.58) return 'hill';
        if (moist > 0.56) return 'forest';
        return 'grass';
      }
      if (c > 38) {
        // East: Desert & volcanic empire
        if (elev > 0.68) return 'mountain';
        if (elev > 0.55) return 'hill';
        if (moist > 0.68) return 'lava_field';
        return 'desert';
      }
      return 'grass';
    },
    landmarks: [
      { id: 'gem-castle-w', name: '白銀王城 ルナ', type: 'castle', col: 14, row: 23, description: '西大陸を守護する月の王国。' },
      { id: 'gem-town-w', name: '西の城下町 セル', type: 'town', col: 15, row: 33, description: '緑の草原が広がる穏やかな町。' },
      { id: 'gem-shrine-m', name: '海峡の誓いほこら', type: 'shrine', col: 32, row: 24, description: '東西の大陸を繋ぐ中立の小島。' },
      { id: 'gem-town-e', name: '紅砂の町 ソル', type: 'town', col: 48, row: 33, description: '東大陸の砂漠に築かれた城塞都市。' },
      { id: 'gem-cave-w', name: '月光の洞窟', type: 'cave', col: 14, row: 13, description: '西大陸北部に眠る静かな洞窟。', dungeonId: 'gem-moon' },
      { id: 'gem-cave-e', name: '日輪の遺跡', type: 'cave', col: 49, row: 13, description: '東大陸北部にそびえる太陽の遺跡。', dungeonId: 'gem-sun' },
      { id: 'gem-castle-e', name: '紅蓮帝城 ソラリス', type: 'demon_castle', col: 51, row: 23, description: '東大陸を支配する太陽帝国の居城！', dungeonId: 'gem-empire' },
    ],
    roads: [
      { points: [[14, 24], [14, 23], [32, 24], [51, 23]] },
      { points: [[14, 23], [14, 13]] },
      { points: [[14, 24], [15, 33]] },
      { points: [[48, 23], [49, 13]] },
      { points: [[48, 23], [48, 33]] },
    ],
    dungeonSpecs: [
      {
        id: 'gem-moon',
        name: '月光の洞窟',
        subtitle: '蒼月の地底湖',
        theme: 'ice',
        template: 'classic_cave',
        worldCol: 14,
        worldRow: 13,
        chests: [{ item: '月光の剣' }, { item: '銀の盾' }, { item: '500G' }],
        boss: { name: '月の紋章', message: '静かな月の光が勇者に力を与えた！', item: '月の紋章' },
      },
      {
        id: 'gem-sun',
        name: '日輪の遺跡',
        subtitle: '太陽神の試練',
        theme: 'ruins',
        template: 'volcano_caldera',
        worldCol: 49,
        worldRow: 13,
        chests: [{ item: '太陽の盾' }, { item: '炎のリング' }, { item: '750G' }],
        boss: { name: '太陽の紋章', message: '眩い太陽の紋章が手に入った！ 東西の力が揃う！', item: '太陽の紋章' },
      },
      {
        id: 'gem-empire',
        name: '紅蓮帝城 ソラリス',
        subtitle: '双翼の玉座',
        theme: 'demon_castle',
        template: 'twin_fortress',
        worldCol: 51,
        worldRow: 23,
        chests: [{ item: '双星のよろい' }, { item: '皇帝のマント' }, { item: '1500G' }],
        boss: { name: '双子皇帝 ジェミニス', message: '「月と太陽を統一せし者よ、今こそ真の勝者を決めよう！」' },
      },
    ],
  });

  // 9. 天空の環状大陸 リング
  const ring = buildWorldFromBlueprint({
    id: 'ring',
    name: '天空の環状大陸 リング',
    subtitle: '巨大な内海を囲むドーナツ大陸と中央の神殿島',
    themeTag: '環状大陸・神秘',
    difficulty: '★★★☆☆',
    description: 'ぐるりと一周できる環状大陸の中に青い内海が広がり、東西南北の橋が中央の伝説島へ導く！',
    seed: 1931,
    startCol: 32,
    startRow: 40,
    shapeFn: (c, r, n) => {
      const dx = (c - 32) / 23;
      const dy = (r - 24) / 18;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const outerRing = dist <= 1.02 + n * 0.2 && dist >= 0.56 + n * 0.15;
      const centerIsle = ellipseScore(c, r, 32, 24, 5.2, 4.5) + n * 0.4 > 0.15;
      return outerRing || centerIsle;
    },
    biomeFn: (c, r, elev, moist) => {
      if (Math.abs(c - 32) <= 6 && Math.abs(r - 24) <= 6) {
        return elev > 0.65 ? 'hill' : 'grass';
      }
      if (r < 14) return elev > 0.62 ? 'mountain' : 'snow';
      if (c > 45) return elev > 0.65 ? 'hill' : 'desert';
      if (c < 18) return moist > 0.5 ? 'dense_forest' : 'forest';
      if (elev > 0.72) return 'mountain';
      if (elev > 0.58) return 'hill';
      return 'grass';
    },
    landmarks: [
      { id: 'ring-castle', name: '南門城 アーク', type: 'castle', col: 32, row: 39, description: '環状大陸の南を守る旅立ちの城。' },
      { id: 'ring-west', name: '森の宿場 リーフ', type: 'village', col: 11, row: 24, description: '西の環状森にある木こりの村。' },
      { id: 'ring-north', name: '雪嶺の町 フロスト', type: 'town', col: 32, row: 8, description: '北の雪原に建つ白銀の町。' },
      { id: 'ring-east', name: '砂丘の街 デューン', type: 'town', col: 53, row: 24, description: '東の砂漠リングに栄える街。' },
      { id: 'ring-cave-w', name: '西環の洞窟', type: 'cave', col: 15, row: 14, description: '北西の山間に潜む古い洞窟。', dungeonId: 'ring-west-cave' },
      { id: 'ring-cave-e', name: '東環の地下遺跡', type: 'cave', col: 49, row: 34, description: '南東の砂の下に眠る環状遺跡。', dungeonId: 'ring-east-ruins' },
      { id: 'ring-center', name: '中央神殿 ゼニス', type: 'demon_castle', col: 32, row: 24, description: '内海の中心に浮かぶ伝説の天空神殿！', dungeonId: 'ring-zenith' },
    ],
    roads: [
      // Outer loop road
      { points: [[32, 40], [32, 39], [15, 36], [11, 24], [15, 14], [32, 8], [49, 14], [53, 24], [49, 34], [32, 39]] },
      // Four grand bridges to the center island
      { points: [[32, 39], [32, 24]] },
      { points: [[32, 8], [32, 24]] },
      { points: [[11, 24], [32, 24]] },
      { points: [[53, 24], [32, 24]] },
    ],
    dungeonSpecs: [
      {
        id: 'ring-west-cave',
        name: '西環の洞窟',
        subtitle: '蒼き水脈の迷宮',
        theme: 'cave',
        template: 'sunken_cavern',
        worldCol: 15,
        worldRow: 14,
        chests: [{ item: '天空の兜' }, { item: 'みずのリング' }, { item: '700G' }],
        boss: { name: '西の封印柱', message: '内海の中央神殿へ続く西の封印が解かれた！', item: '西の星石' },
      },
      {
        id: 'ring-east-ruins',
        name: '東環の地下遺跡',
        subtitle: '黄金の螺旋迷宮',
        theme: 'ruins',
        template: 'spiral_labyrinth',
        worldCol: 49,
        worldRow: 34,
        chests: [{ item: '天空の盾' }, { item: '命のきのみ' }, { item: '900G' }],
        boss: { name: '東の封印柱', message: '内海の中央神殿へ続く東の封印が解かれた！', item: '東の星石' },
      },
      {
        id: 'ring-zenith',
        name: '中央神殿 ゼニス',
        subtitle: '内海の心臓 — 天空の玉座',
        theme: 'demon_castle',
        template: 'pyramid_ruins',
        worldCol: 32,
        worldRow: 24,
        chests: [{ item: '天空の剣' }, { item: '天空のよろい' }, { item: '賢者の石' }],
        boss: { name: '天空の守護竜 ゼニス', message: '「四方の橋を渡り中央へ至った勇者よ、真の力を解放せよ！」' },
      },
    ],
  });

  // 10. 終末の魔王領 ダークレルム
  const darkrealm = buildWorldFromBlueprint({
    id: 'darkrealm',
    name: '終末の魔王領 ダークレルム',
    subtitle: '溶岩・毒沼・高山が立ちはだかる最終決戦世界',
    themeTag: '高難度・魔王領',
    difficulty: '★★★★★',
    description: '世界全体が闇と溶岩と毒沼に包まれた最終章マップ。3つの魔窟を制覇し、大魔王の玉座へ！',
    seed: 2049,
    startCol: 10,
    startRow: 38,
    shapeFn: (c, r, n) => {
      const main = ellipseScore(c, r, 32, 24, 25, 18);
      return main + n > 0.05;
    },
    biomeFn: (c, r, elev, moist) => {
      if (c < 14 && r > 34) return 'grass';
      if (elev > 0.65) return 'mountain';
      if (elev > 0.54) return 'hill';
      if (c > 34 && r < 24 && moist > 0.48) return 'lava_field';
      if (moist > 0.50) return 'swamp';
      return 'dense_forest';
    },
    landmarks: [
      { id: 'dark-shrine', name: '希望のほこら', type: 'shrine', col: 10, row: 37, description: '闇の世界に残された最後の光の拠点。' },
      { id: 'dark-village', name: 'レジスタンスの村', type: 'village', col: 22, row: 28, description: '魔王軍に抗う戦士たちが潜む隠れ村。' },
      { id: 'dark-town', name: '廃都 ネクロポリス', type: 'town', col: 36, row: 35, description: 'かつて栄えた王都の廃墟。今は闇商人が佇む。' },
      { id: 'dark-cave-1', name: '絶望の氷窟', type: 'cave', col: 16, row: 14, description: '北西の凍てつく闇に潜む第一の魔窟。', dungeonId: 'dark-ice' },
      { id: 'dark-cave-2', name: '業火の魔殿', type: 'cave', col: 44, row: 30, description: '南東の溶岩脈に築かれた第二の魔殿。', dungeonId: 'dark-fire' },
      { id: 'dark-cave-3', name: '深淵の双子砦', type: 'cave', col: 32, row: 18, description: '魔王城への関門を守る第三の要塞。', dungeonId: 'dark-fort' },
      { id: 'dark-castle', name: '大魔王城 アビス', type: 'demon_castle', col: 51, row: 12, description: 'すべての闇を統べる大魔王の最終玉座！', dungeonId: 'dark-abyss' },
    ],
    roads: [
      { points: [[10, 38], [10, 37], [22, 28], [36, 35], [44, 30], [51, 22], [51, 12]] },
      { points: [[22, 28], [16, 14], [32, 18], [51, 12]] },
    ],
    dungeonSpecs: [
      {
        id: 'dark-ice',
        name: '絶望の氷窟',
        subtitle: '第一の封印魔窟',
        theme: 'ice',
        template: 'ice_glacier',
        worldCol: 16,
        worldRow: 14,
        chests: [{ item: '光の兜' }, { item: 'せかいじゅのしずく' }, { item: '1200G' }],
        boss: { name: '氷魔将 グラシア', message: '「第一の封印を破るとは…だが先には更なる地獄が待つ！」', item: '闇払いの紋章・氷' },
      },
      {
        id: 'dark-fire',
        name: '業火の魔殿',
        subtitle: '第二の封印魔窟',
        theme: 'cave',
        template: 'volcano_caldera',
        worldCol: 44,
        worldRow: 30,
        chests: [{ item: '光の盾' }, { item: 'ほのおのリング' }, { item: '1500G' }],
        boss: { name: '炎魔将 インフェルノ', message: '「見事だ勇者よ…我が炎を越えて大魔王のもとへ行け！」', item: '闇払いの紋章・炎' },
      },
      {
        id: 'dark-fort',
        name: '深淵の双子砦',
        subtitle: '第三の関門要塞',
        theme: 'demon_castle',
        template: 'twin_fortress',
        worldCol: 32,
        worldRow: 18,
        chests: [{ item: 'ロトのよろい' }, { item: 'けんじゃのいし' }, { item: '1800G' }],
        boss: { name: '暗黒騎士長 デュラン', message: '「この砦を抜けたならば、もはや大魔王の玉座は目の前だ！」', item: '魔王城の鍵' },
      },
      {
        id: 'dark-abyss',
        name: '大魔王城 アビス',
        subtitle: '最終決戦 — 深淵の玉座',
        theme: 'demon_castle',
        template: 'demon_throne',
        worldCol: 51,
        worldRow: 12,
        chests: [{ item: '王者の剣' }, { item: '光の玉' }],
        boss: { name: '終末大魔王 アビスロード', message: '「10の世界を越えし勇者よ！ すべての闇を懸けて、いざ最終決戦だ！」' },
      },
    ],
  });

  return [aria, ignis, archipelago, freya, arabia, yggdrasil, venom, gemini, ring, darkrealm];
}
