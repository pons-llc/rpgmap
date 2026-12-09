import {
  DUNGEON_GRID_SIZE,
  WORLD_COLS,
  WORLD_ROWS,
} from '../src/shared/projection.ts';
import type {
  DungeonData,
  DungeonObject,
  DungeonTheme,
  DungeonTileType,
  LandmarkData,
  WorldTerrainType,
} from '../src/shared/types.ts';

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

function ellipseField(
  col: number,
  row: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number
): number {
  const dx = (col - cx) / rx;
  const dy = (row - cy) / ry;
  return 1 - (dx * dx + dy * dy);
}

export function buildWorldGrid(): {
  grid: WorldTerrainType[][];
  landmarks: LandmarkData[];
  startCol: number;
  startRow: number;
} {
  const grid: WorldTerrainType[][] = Array.from({ length: WORLD_ROWS }, () =>
    Array.from({ length: WORLD_COLS }, () => 'deep_sea' as WorldTerrainType)
  );

  // 1. Shape continents: Main Aria Continent, Northern Nord Range, Southwest Sahara Desert, Shrine Islet, Eastern Demon Island
  const isLand: boolean[][] = Array.from({ length: WORLD_ROWS }, () =>
    Array.from({ length: WORLD_COLS }, () => false)
  );

  for (let r = 0; r < WORLD_ROWS; r++) {
    for (let c = 0; c < WORLD_COLS; c++) {
      // Keep ocean border around the edge of the world
      if (r < 3 || r >= WORLD_ROWS - 3 || c < 3 || c >= WORLD_COLS - 3) {
        continue;
      }

      const n = (fbm(c, r, 101) - 0.5) * 0.55;

      // Central Aria continent
      const aria = ellipseField(c, r, 23, 21, 15.5, 11.5);
      // Northern highland extension
      const north = ellipseField(c, r, 24, 10, 12.5, 6.2);
      // Southwest desert peninsula
      const desert = ellipseField(c, r, 14, 34, 9.5, 9.2);
      // Central-south bridge islet (Shrine Island)
      const shrineIsle = ellipseField(c, r, 41, 28, 3.8, 3.5);
      // Eastern Demon Island (separated by a strait)
      const demonIsle = ellipseField(c, r, 53, 21, 7.6, 10.5);

      // Carve a clear sea channel between Aria/Shrine and Demon Island
      const straitPenalty =
        c >= 38 && c <= 46 && r >= 10 && r <= 23 ? -0.65 : 0;

      const landScore = Math.max(aria, north, desert, shrineIsle, demonIsle) + n + straitPenalty;
      if (landScore > 0.08) {
        isLand[r][c] = true;
      }
    }
  }

  // Ensure key land footprints around important places
  const paintLandCircle = (cx: number, cy: number, radius: number) => {
    for (let r = Math.max(3, cy - radius); r <= Math.min(WORLD_ROWS - 4, cy + radius); r++) {
      for (let c = Math.max(3, cx - radius); c <= Math.min(WORLD_COLS - 4, cx + radius); c++) {
        if ((c - cx) * (c - cx) + (r - cy) * (r - cy) <= radius * radius) {
          isLand[r][c] = true;
        }
      }
    }
  };

  paintLandCircle(18, 22, 4); // Aria Castle plains
  paintLandCircle(23, 24, 3); // Rada Town
  paintLandCircle(31, 17, 3); // Elm Village
  paintLandCircle(27, 15, 3); // Trial Cave
  paintLandCircle(20, 9, 3);  // Nord Port
  paintLandCircle(29, 8, 3);  // Ice Peak Cave
  paintLandCircle(14, 35, 4); // Sahara Oasis
  paintLandCircle(9, 39, 3);  // Desert Ruins
  paintLandCircle(41, 28, 3); // Traveler's Shrine Isle
  paintLandCircle(53, 20, 5); // Demon Island core
  paintLandCircle(49, 27, 3); // Demon Island southern landing

  // Ensure a clean sea channel between main continent and shrine isle, and shrine isle and demon isle
  for (let r = 25; r <= 32; r++) {
    isLand[r][36] = false;
    isLand[r][37] = false;
    isLand[r][45] = false;
    isLand[r][46] = false;
  }

  // 2. Assign Sea vs Deep Sea, and Land Biomes
  for (let r = 0; r < WORLD_ROWS; r++) {
    for (let c = 0; c < WORLD_COLS; c++) {
      if (!isLand[r][c]) {
        // Check if adjacent (within distance 2) to land -> shallow sea
        let nearLand = false;
        for (let dr = -2; dr <= 2 && !nearLand; dr++) {
          for (let dc = -2; dc <= 2 && !nearLand; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < WORLD_ROWS && nc >= 0 && nc < WORLD_COLS && isLand[nr][nc]) {
              if (Math.abs(dr) + Math.abs(dc) <= 2) {
                nearLand = true;
              }
            }
          }
        }
        grid[r][c] = nearLand ? 'sea' : 'deep_sea';
        continue;
      }

      const elev = fbm(c, r, 202);
      const moist = fbm(c, r, 303);

      // Demon Island biome (east)
      if (c >= 47) {
        if (elev > 0.66) {
          grid[r][c] = 'mountain';
        } else if (elev > 0.54) {
          grid[r][c] = 'hill';
        } else if (moist > 0.56) {
          grid[r][c] = 'swamp';
        } else if (moist > 0.42) {
          grid[r][c] = 'dense_forest';
        } else {
          grid[r][c] = 'grass';
        }
        continue;
      }

      // Southwest Sahara Desert
      if (r >= 29 && c <= 23) {
        const desertEdge = (r - 29) * 0.18 + (23 - c) * 0.08 + (elev - 0.5) * 0.6;
        if (desertEdge > 0.55) {
          grid[r][c] = elev > 0.76 ? 'hill' : 'desert';
          continue;
        }
      }

      // Northern Alpine Mountain Range (rows 11..14 roughly, with a mountain pass)
      if (r >= 11 && r <= 14 && c >= 14 && c <= 33) {
        if (c !== 21 && c !== 22 && (elev > 0.42 || r === 12 || r === 13)) {
          grid[r][c] = elev > 0.52 ? 'mountain' : 'hill';
          continue;
        }
      }

      // High peaks in far north
      if (r <= 10 && elev > 0.56) {
        grid[r][c] = 'mountain';
        continue;
      }

      // General continental biomes
      if (elev > 0.74) {
        grid[r][c] = 'mountain';
      } else if (elev > 0.60) {
        grid[r][c] = 'hill';
      } else if (moist > 0.64) {
        grid[r][c] = 'dense_forest';
      } else if (moist > 0.50) {
        grid[r][c] = 'forest';
      } else if (r >= 26 && c >= 28 && moist < 0.44) {
        grid[r][c] = 'swamp';
      } else {
        grid[r][c] = 'grass';
      }
    }
  }

  // 3. Carve a scenic river through central Aria continent
  const riverCoords: [number, number][] = [
    [25, 14], [25, 15], [25, 16], [26, 16], [26, 17], [26, 18], [26, 19],
    [25, 19], [25, 20], [25, 21], [26, 21], [26, 22], [26, 23], [27, 23],
    [27, 24], [27, 25], [28, 25], [28, 26], [28, 27], [29, 27], [29, 28],
    [29, 29], [29, 30],
  ];
  for (const [rc, rr] of riverCoords) {
    if (isLand[rr]?.[rc]) {
      grid[rr][rc] = 'river';
    }
  }

  // 4. Add classic DQ mountain rings & scenic forests
  // Protective mountain crescent behind Demon Castle
  const demonPeaks: [number, number][] = [
    [51, 17], [52, 16], [53, 16], [54, 16], [55, 17], [56, 18], [56, 19],
    [56, 20], [56, 21], [55, 22], [50, 18], [50, 19],
  ];
  for (const [pc, pr] of demonPeaks) {
    if (isLand[pr]?.[pc]) grid[pr][pc] = 'mountain';
  }
  // Swamp moat in front of Demon Castle
  const demonSwamps: [number, number][] = [
    [51, 21], [52, 22], [53, 22], [54, 22], [51, 23], [52, 23], [54, 23],
    [50, 24], [51, 24], [52, 24], [53, 24], [54, 24],
  ];
  for (const [sc, sr] of demonSwamps) {
    if (isLand[sr]?.[sc]) grid[sr][sc] = 'swamp';
  }

  // Lush forest around Elm Village
  for (let r = 15; r <= 19; r++) {
    for (let c = 29; c <= 34; c++) {
      if (isLand[r][c] && grid[r][c] !== 'river') {
        grid[r][c] = (c + r) % 3 === 0 ? 'dense_forest' : 'forest';
      }
    }
  }

  // Oasis greenery next to Sahara Town
  grid[34][15] = 'sea'; // oasis pond
  grid[35][15] = 'grass';
  grid[34][14] = 'grass';
  grid[35][14] = 'grass';
  grid[35][13] = 'desert';

  // 5. Lay roads and bridges connecting the entire world
  const carvePath = (points: [number, number][], terrain: WorldTerrainType = 'road') => {
    for (let i = 0; i < points.length - 1; i++) {
      let [c, r] = points[i];
      const [tc, tr] = points[i + 1];
      while (c !== tc || r !== tr) {
        const cur = grid[r][c];
        if (cur === 'sea' || cur === 'deep_sea' || cur === 'river') {
          grid[r][c] = 'bridge';
        } else {
          grid[r][c] = terrain;
        }
        if (c !== tc) c += c < tc ? 1 : -1;
        else if (r !== tr) r += r < tr ? 1 : -1;
      }
      const endCur = grid[tr][tc];
      if (endCur === 'sea' || endCur === 'deep_sea' || endCur === 'river') {
        grid[tr][tc] = 'bridge';
      } else {
        grid[tr][tc] = terrain;
      }
    }
  };

  // Aria Castle -> Rada Town -> River Bridge -> Elm Village & Trial Cave
  carvePath([
    [18, 22], [18, 24], [23, 24], [26, 24], [27, 24], [29, 24], [29, 20], [31, 20], [31, 17],
  ]);
  // Branch to Trial Cave
  carvePath([[29, 20], [29, 15], [27, 15]]);
  // North Mountain Pass: Aria Castle -> Nord Port -> Ice Peak Cave
  carvePath([[18, 22], [21, 22], [21, 14], [21, 10], [20, 9]]);
  carvePath([[21, 10], [25, 10], [25, 8], [29, 8]]);
  // South to Sahara Desert -> Desert Ruins
  carvePath([[18, 24], [18, 29], [14, 29], [14, 35]]);
  carvePath([[14, 35], [14, 39], [9, 39]], 'desert');
  // East sea crossing via bridges -> Shrine Isle -> Demon Island -> Demon Castle
  carvePath([
    [29, 24], [33, 24], [33, 28], [38, 28], [41, 28], [47, 28], [49, 28], [49, 26], [53, 26], [53, 20],
  ]);

  // Restore specific decorative tiles around key landmarks so they feel natural
  grid[22][18] = 'grass'; // Aria Castle
  grid[24][23] = 'grass'; // Rada Town
  grid[17][31] = 'forest'; // Elm Village
  grid[15][27] = 'hill'; // Trial Cave
  grid[9][20] = 'grass'; // Nord Port
  grid[8][29] = 'hill'; // Ice Peak Cave
  grid[35][14] = 'grass'; // Sahara Town
  grid[39][9] = 'desert'; // Desert Ruins
  grid[28][41] = 'grass'; // Traveler's Shrine
  grid[20][53] = 'swamp'; // Demon Castle

  // Ensure mountain pass at (21, 11..14) is hill/road, not impassable
  for (let r = 11; r <= 14; r++) {
    grid[r][21] = 'road';
    if (grid[r][22] === 'mountain') grid[r][22] = 'hill';
  }

  // Ensure Demon Castle approach has dramatic swamp tiles walkable
  grid[21][53] = 'swamp';
  grid[22][53] = 'swamp';

  const landmarks: LandmarkData[] = [
    {
      id: 'aria-castle',
      name: 'アリア城',
      type: 'castle',
      col: 18,
      row: 22,
      description: '冒険の始まりの王城。王様から魔王討伐の勅命を受けることができる。',
    },
    {
      id: 'rada-town',
      name: 'ラダの町',
      type: 'town',
      col: 23,
      row: 24,
      description: 'アリア城下の活気ある町。武器屋と宿屋が軒を連ねる。',
    },
    {
      id: 'elm-village',
      name: 'エルムの森の村',
      type: 'village',
      col: 31,
      row: 17,
      description: '深い森に抱かれた静かな村。北の試練の洞窟の伝承が残る。',
    },
    {
      id: 'nord-port',
      name: '雪山の港町 ノルド',
      type: 'town',
      col: 20,
      row: 9,
      description: '険しい高山脈を越えた先にある北の港町。防寒具が名物。',
    },
    {
      id: 'sahara-town',
      name: 'オアシスの街 サハラ',
      type: 'town',
      col: 14,
      row: 35,
      description: '果てしない砂漠のオアシスに築かれた交易都市。',
    },
    {
      id: 'traveler-shrine',
      name: '旅人のほこら',
      type: 'shrine',
      col: 41,
      row: 28,
      description: '東の魔王島へ渡る海峡の小島に建つ古いほこら。',
    },
    {
      id: 'trial-cave',
      name: '試練の洞窟',
      type: 'cave',
      col: 27,
      row: 15,
      description: '森と山の間に口を開ける洞窟。奥に「勇者の紋章」が眠るという。',
      dungeonId: 'trial-cave',
    },
    {
      id: 'desert-ruins',
      name: '砂漠の古代遺跡',
      type: 'cave',
      col: 9,
      row: 39,
      description: 'サハラ砂漠の最奥に沈む古代ピラミッド地下迷宮。',
      dungeonId: 'desert-ruins',
    },
    {
      id: 'ice-cave',
      name: '氷峰の洞窟',
      type: 'cave',
      col: 29,
      row: 8,
      description: '北の高山脈に穿たれた極寒の洞窟。伝説の剣が封じられている。',
      dungeonId: 'ice-cave',
    },
    {
      id: 'demon-castle',
      name: '魔王城 ゾーマデイル',
      type: 'demon_castle',
      col: 53,
      row: 20,
      description: '毒の沼地と険しい高山に守られた魔王の居城。最終決戦の地！',
      dungeonId: 'demon-castle',
    },
  ];

  return {
    grid,
    landmarks,
    startCol: 18,
    startRow: 23,
  };
}

function parseDungeonAscii(
  id: string,
  name: string,
  subtitle: string,
  theme: DungeonTheme,
  worldCol: number,
  worldRow: number,
  asciiLines: string[],
  objectDefs: Array<{
    key: string;
    type: DungeonObject['type'];
    name: string;
    message: string;
    item?: string;
  }>
): DungeonData {
  const grid: DungeonTileType[][] = Array.from({ length: DUNGEON_GRID_SIZE }, () =>
    Array.from({ length: DUNGEON_GRID_SIZE }, () => 'void' as DungeonTileType)
  );

  const objects: DungeonObject[] = [];
  const offsetY = Math.floor((DUNGEON_GRID_SIZE - asciiLines.length) / 2);
  const maxWidth = Math.max(...asciiLines.map((l) => l.length));
  const offsetX = Math.floor((DUNGEON_GRID_SIZE - maxWidth) / 2);

  let spawnCol = 16;
  let spawnRow = 16;
  let objSeq = 0;

  for (let r = 0; r < asciiLines.length; r++) {
    const line = asciiLines[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const gr = offsetY + r;
      const gc = offsetX + c;
      if (gr < 0 || gr >= DUNGEON_GRID_SIZE || gc < 0 || gc >= DUNGEON_GRID_SIZE) continue;

      switch (ch) {
        case ' ':
          grid[gr][gc] = 'void';
          break;
        case '#':
          grid[gr][gc] = 'wall';
          break;
        case '.':
          grid[gr][gc] = 'floor';
          break;
        case 'R':
          grid[gr][gc] = 'carpet';
          break;
        case '~':
          grid[gr][gc] = 'water';
          break;
        case '^':
          grid[gr][gc] = 'lava';
          break;
        case '=':
          grid[gr][gc] = 'bridge';
          break;
        case 'S':
          grid[gr][gc] = 'stairs_up';
          spawnCol = gc;
          spawnRow = gr;
          objects.push({
            id: `${id}-exit`,
            type: 'stairs_up',
            col: gc,
            row: gr,
            name: '外へ続く階段',
            message: '地上のワールドマップへ戻りますか？',
          });
          break;
        default: {
          // Check custom object markers (1..9, B, N, etc.)
          const def = objectDefs.find((d) => d.key === ch);
          if (def) {
            grid[gr][gc] = def.type === 'boss' && theme === 'demon_castle' ? 'carpet' : 'floor';
            objects.push({
              id: `${id}-obj-${objSeq++}`,
              type: def.type,
              col: gc,
              row: gr,
              name: def.name,
              message: def.message,
              item: def.item,
            });
          } else {
            grid[gr][gc] = 'floor';
          }
          break;
        }
      }
    }
  }

  // Place player 1 step inside the dungeon next to stairs if possible
  const dirs = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];
  for (const [dc, dr] of dirs) {
    const nc = spawnCol + dc;
    const nr = spawnRow + dr;
    const t = grid[nr]?.[nc];
    if (t === 'floor' || t === 'carpet' || t === 'bridge') {
      spawnCol = nc;
      spawnRow = nr;
      break;
    }
  }

  return {
    id,
    name,
    subtitle,
    theme,
    worldCol,
    worldRow,
    cols: DUNGEON_GRID_SIZE,
    rows: DUNGEON_GRID_SIZE,
    spawnCol,
    spawnRow,
    grid,
    objects,
  };
}

export function buildDungeons(): DungeonData[] {
  // 1. Trial Cave (試練の洞窟) at (27, 15)
  const trialCave = parseDungeonAscii(
    'trial-cave',
    '試練の洞窟',
    'B1F — 石造りの迷宮',
    'cave',
    27,
    15,
    [
      '   ########################   ',
      '   #....#...........#..1..#   ',
      '   #.B..#...~~~~~...#.....#   ',
      '   #....#..~~~~~~~..###.###   ',
      '   ###.##..~~~=~~~....#.#     ',
      '     #.#...~~~=~~~....#.#     ',
      '  ####.#####..=..######.####  ',
      '  #..2.....#.....#.........#  ',
      '  #........=.....=....###..#  ',
      '  #..####..#.....#....#.#..#  ',
      '  ####  #..###.###....#.3..#  ',
      '        #....#.#......###..#  ',
      '    #####.##.#.########....#  ',
      '    #......#.#........#....#  ',
      '    #..~~..#.##.###...#....#  ',
      '    #..~~..#.#....#...######  ',
      '    #......#.#..S.#           ',
      '    ##########....#           ',
      '             ######           ',
    ],
    [
      {
        key: '1',
        type: 'chest',
        name: '宝箱',
        message: '宝箱を開けた！ 「やくそう」を 3個 手に入れた！',
        item: 'やくそう',
      },
      {
        key: '2',
        type: 'chest',
        name: '宝箱',
        message: '宝箱を開けた！ 「はがねのたて」を 手に入れた！',
        item: 'はがねのたて',
      },
      {
        key: '3',
        type: 'chest',
        name: '宝箱',
        message: '宝箱を開けた！ 350ゴールドを 手に入れた！',
        item: '350G',
      },
      {
        key: 'B',
        type: 'boss',
        name: '勇者の紋章の石碑',
        message: '「よくぞ試練を乗り越えた。勇者の紋章を授けよう！」 光が勇者を包み込んだ！',
        item: '勇者の紋章',
      },
    ]
  );

  // 2. Desert Ruins (砂漠の古代遺跡) at (9, 39)
  const desertRuins = parseDungeonAscii(
    'desert-ruins',
    '砂漠の古代遺跡',
    'ピラミッド地下神殿',
    'ruins',
    9,
    39,
    [
      '  ##########################  ',
      '  #...#.......B........#...#  ',
      '  #.1.#....RRRRRRR.....#.2.#  ',
      '  #...#....R.....R.....#...#  ',
      '  ##.##....R.^^^.R.....##.##  ',
      '   #.#...###..=..###....#.#   ',
      '   #.#...#....=....#....#.#   ',
      '  ##.#####.##...##.######.##  ',
      '  #...........3...........#   ',
      '  #..#####.#.....#.#####..#   ',
      '  #..#...#.#.....#.#...#..#   ',
      '  #..#.#.#.###.###.#.#.#..#   ',
      '  #....#.....#.#.....#....#   ',
      '  ######.###.#.#.###.######   ',
      '       #...#.#.#.#...#        ',
      '       ###.#.....#.###        ',
      '         #...RRR...#          ',
      '         #....S....#          ',
      '         ###########          ',
    ],
    [
      {
        key: '1',
        type: 'chest',
        name: '古代の宝箱',
        message: '宝箱を開けた！ 「まほうのせいすい」を 手に入れた！',
        item: 'まほうのせいすい',
      },
      {
        key: '2',
        type: 'chest',
        name: '古代の宝箱',
        message: '宝箱を開けた！ 「黄金のうでわ」を 手に入れた！',
        item: '黄金のうでわ',
      },
      {
        key: '3',
        type: 'chest',
        name: '中央の宝箱',
        message: '宝箱を開けた！ 「太陽のカギ」を 手に入れた！',
        item: '太陽のカギ',
      },
      {
        key: 'B',
        type: 'boss',
        name: '太陽の秘宝の祭壇',
        message: '古代ファラオの声が響く…「太陽の秘宝は魔王の闇を払うであろう！」',
        item: '太陽の秘宝',
      },
    ]
  );

  // 3. Ice Peak Cave (氷峰の洞窟) at (29, 8)
  const iceCave = parseDungeonAscii(
    'ice-cave',
    '氷峰の洞窟',
    '極寒の地底氷河',
    'ice',
    29,
    8,
    [
      '     ####################     ',
      '     #...~~~~~~~~~~~~...#     ',
      '    ##.1.~~~~~..~~~~~.#.##    ',
      '    #....~~~..B...~~~..2.#    ',
      '    #.##.~~~......~~~.##.#    ',
      '    #.#..~~~~~==~~~~~..#.#    ',
      '  ###.#..~~~~~==~~~~~..#.###  ',
      '  #...#.......==.......#...#  ',
      '  #.#.########..########.#.#  ',
      '  #.#..........~.........#.#  ',
      '  #.######.~~~=~.#######.#.#  ',
      '  #......#.~~~=~.#..3......#  ',
      '  ######.#....=..#.....#####  ',
      '       #.#.###.##.###.##      ',
      '       #...#....#.....#       ',
      '       #####.S..#######       ',
      '           ######             ',
    ],
    [
      {
        key: '1',
        type: 'chest',
        name: '凍った宝箱',
        message: '氷を割って開けた！ 「みずのはごろも」を 手に入れた！',
        item: 'みずのはごろも',
      },
      {
        key: '2',
        type: 'chest',
        name: '凍った宝箱',
        message: '氷を割って開けた！ 「氷の結晶」を 手に入れた！',
        item: '氷の結晶',
      },
      {
        key: '3',
        type: 'chest',
        name: '宝箱',
        message: '宝箱を開けた！ 「せかいじゅの葉」を 手に入れた！',
        item: 'せかいじゅの葉',
      },
      {
        key: 'B',
        type: 'boss',
        name: '氷の台座（吹雪の剣）',
        message: '台座に突き刺さった「吹雪の剣」を引き抜いた！ 冷気が刃に宿る！',
        item: '吹雪の剣',
      },
    ]
  );

  // 4. Demon Castle Zomadale (魔王城 ゾーマデイル) at (53, 20)
  const demonCastle = parseDungeonAscii(
    'demon-castle',
    '魔王城 ゾーマデイル',
    '最上階 — 魔王の玉座の間',
    'demon_castle',
    53,
    20,
    [
      '  ##########################  ',
      '  #^^^^#....RRRRRR....#^^^^#  ',
      '  #^^^^#....R.B..R....#^^^^#  ',
      '  #^^^^#....RRRRRR....#^^^^#  ',
      '  #^^^^###....RR....###^^^^#  ',
      '  #^^^^^^#....RR....#^^^^^^#  ',
      '  ######.#^^^^RR^^^^#.######  ',
      '  #..1.#.#^^^^==^^^^#.#.2..#  ',
      '  #....#.#^^^^==^^^^#.#....#  ',
      '  ###.##.#....RR....#.##.###  ',
      '    #.#..####.RR.####..#.#    ',
      '    #.#.....#.RR.#.....#.#    ',
      '    #.#####.#.RR.#.#####.#    ',
      '    #.......#.RR.#.......#    ',
      '    #######...RR...#######    ',
      '          #...RR...#          ',
      '          #^^^==^^^#          ',
      '          #^^^==^^^#          ',
      '          #...RR...#          ',
      '          #...S....#          ',
      '          ##########          ',
    ],
    [
      {
        key: '1',
        type: 'chest',
        name: '魔王城の宝箱',
        message: '宝箱を開けた！ 「ロトのよろい」を 手に入れた！',
        item: 'ロトのよろい',
      },
      {
        key: '2',
        type: 'chest',
        name: '魔王城の宝箱',
        message: '宝箱を開けた！ 「けんじゃのいし」を 手に入れた！',
        item: 'けんじゃのいし',
      },
      {
        key: 'B',
        type: 'boss',
        name: '大魔王 ゾーマデイル',
        message: '「よくぞここまで辿り着いたな、勇者よ！ 世界の命運を賭け、いざ勝負！」',
      },
    ]
  );

  return [trialCave, desertRuins, iceCave, demonCastle];
}
