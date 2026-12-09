import { DUNGEON_GRID_SIZE } from '../src/shared/projection.ts';
import type { DungeonData, DungeonObject, DungeonTheme, DungeonTileType } from '../src/shared/types.ts';

export type DungeonTemplateKey =
  | 'classic_cave'
  | 'pyramid_ruins'
  | 'ice_glacier'
  | 'demon_throne'
  | 'volcano_caldera'
  | 'sunken_cavern'
  | 'spiral_labyrinth'
  | 'twin_fortress';

export const DUNGEON_TEMPLATES: Record<DungeonTemplateKey, string[]> = {
  classic_cave: [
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
  pyramid_ruins: [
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
  ice_glacier: [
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
  demon_throne: [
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
  volcano_caldera: [
    '  ##########################  ',
    '  #^^^^^^#..B...#^^^^^^^^^^#  ',
    '  #^^^^^##..RR..##^^^^^^^^^#  ',
    '  #^^^###...RR...###..1..^^#  ',
    '  #^^^#..^^^==^^^..#.....^^#  ',
    '  #^^^#..^^^==^^^..###.####   ',
    '  #^^^#............#...#      ',
    '  #^^^######..######.###      ',
    '  #..2....#....#.....#        ',
    '  #.......=....=.....######   ',
    '  #####.###....###...#..3.#   ',
    '      #.#..^==^..#........#   ',
    '    ###.#..^==^..#####.####   ',
    '    #...#..^==^......#.#      ',
    '    #.###..^==^..#####.#      ',
    '    #......^==^........#      ',
    '    ########..##########      ',
    '           #..#               ',
    '           #.S#               ',
    '           ####               ',
  ],
  sunken_cavern: [
    '  ##########################  ',
    '  #~~~~~~~#...B..#~~~~~~~~~#  ',
    '  #~~~~~~##......##~~~~~~~~#  ',
    '  #~~~~~~#...==...#~~~..1..#  ',
    '  #..2...=..~==~..=........#  ',
    '  #......#..~==~..#####.####  ',
    '  ####.###..~==~......#.#     ',
    '     #.#....~==~....###.###   ',
    '  ####.#####====####......#   ',
    '  #........#....#....~~~..#   ',
    '  #..~~~~..#....#....~~~..#   ',
    '  #..~~~~..=....=....~~~3.#   ',
    '  #..~~~~..#....#.........#   ',
    '  #........###.########.###   ',
    '  ##########.#........#.#     ',
    '           #.####.#####.#     ',
    '           #......#.....#     ',
    '           ###..S.#######     ',
    '             ######           ',
  ],
  spiral_labyrinth: [
    '  ##########################  ',
    '  #1.......................#  ',
    '  #.######################.#  ',
    '  #.#....................#.#  ',
    '  #.#.##################.#.#  ',
    '  #.#.#2...............#.#.#  ',
    '  #.#.#.##############.#.#.#  ',
    '  #.#.#.#....B.......#.#.#.#  ',
    '  #.#.#.#...RRRR.....#.#.#.#  ',
    '  #.#.#.#...R..R.....#.#.#.#  ',
    '  #.#.#.######.#####.#.#.#.#  ',
    '  #.#.#............#.#.#.#.#  ',
    '  #.#.############...#.#.#.#  ',
    '  #.#..........3...#.#...#.#  ',
    '  #.##################.###.#  ',
    '  #........................#  ',
    '  ###########..#############  ',
    '            #.S#              ',
    '            ####              ',
  ],
  twin_fortress: [
    '  ##########################  ',
    '  #..1..#....B.....#...2...#  ',
    '  #.....#...RRRR...#.......#  ',
    '  ###.###...R..R...###.###.#  ',
    '    #.#.....RRRR.....#.#   #  ',
    '  ###.#######..#######.### #  ',
    '  #.........#..#.........#.#  ',
    '  #..####...=..=...####..#.#  ',
    '  #..#~~#...#..#...#^^#..#.#  ',
    '  #..#~~#...#..#...#^^#..#.#  ',
    '  #..####...#..#...####..#.#  ',
    '  #.........#3.#.........#.#  ',
    '  #####.#####..#####.#####.#  ',
    '      #.#..........#.#.....#  ',
    '      #.#####..#####.#######  ',
    '      #.....#..#.....#        ',
    '      #######RR#######        ',
    '            #RR#              ',
    '            #.S#              ',
    '            ####              ',
  ],
};

export interface DungeonSpec {
  id: string;
  name: string;
  subtitle: string;
  theme: DungeonTheme;
  template: DungeonTemplateKey;
  worldCol: number;
  worldRow: number;
  chests: Array<{ item: string; name?: string; message?: string }>;
  boss: { name: string; message: string; item?: string };
}

export function buildDungeonFromSpec(spec: DungeonSpec): DungeonData {
  const asciiLines = DUNGEON_TEMPLATES[spec.template];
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
            id: `${spec.id}-exit`,
            type: 'stairs_up',
            col: gc,
            row: gr,
            name: '外へ続く階段',
            message: '地上のワールドマップへ戻りますか？',
          });
          break;
        case '1':
        case '2':
        case '3': {
          const idx = Number(ch) - 1;
          const chestDef = spec.chests[idx];
          grid[gr][gc] = 'floor';
          if (chestDef) {
            objects.push({
              id: `${spec.id}-chest-${idx + 1}`,
              type: 'chest',
              col: gc,
              row: gr,
              name: chestDef.name ?? '宝箱',
              message:
                chestDef.message ?? `宝箱を開けた！ 「${chestDef.item}」を 手に入れた！`,
              item: chestDef.item,
            });
          }
          break;
        }
        case 'B': {
          grid[gr][gc] = spec.theme === 'demon_castle' ? 'carpet' : 'floor';
          objects.push({
            id: `${spec.id}-boss-${objSeq++}`,
            type: 'boss',
            col: gc,
            row: gr,
            name: spec.boss.name,
            message: spec.boss.message,
            item: spec.boss.item,
          });
          break;
        }
        default:
          grid[gr][gc] = 'floor';
          break;
      }
    }
  }

  // Place hero 1 step inside next to stairs
  for (const [dc, dr] of [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ]) {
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
    id: spec.id,
    name: spec.name,
    subtitle: spec.subtitle,
    theme: spec.theme,
    worldCol: spec.worldCol,
    worldRow: spec.worldRow,
    cols: DUNGEON_GRID_SIZE,
    rows: DUNGEON_GRID_SIZE,
    spawnCol,
    spawnRow,
    grid,
    objects,
  };
}
