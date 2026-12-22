(function (NW) {
  'use strict';

  const C = NW.Collision;
  const TS = C.TILE_SIZE;

  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

  function toRoman(num) {
    return ROMAN[num - 1] || String(num);
  }

  /**
   * 3 handcrafted 24x14 courtyards.
   * '#' = Stone wall (solid + blocks light)
   * 'P' = Courtyard pillar (solid + blocks light)
   * 'H' = Low garden hedge (solid, lets lantern light spill over!)
   * '.' = Cobblestone floor
   * ',' = Flagstone path accent
   */
  const LEVEL_DEFS = [
    {
      name: 'The Outer Courtyard',
      nightNumber: 1,
      parSeconds: 65,
      map: [
        '########################', // 0
        '#..........,,..........#', // 1
        '#..P...,,..,,..,,...P..#', // 2
        '#......,,..,,..,,......#', // 3
        '#..##..,,,,,,,,,,..##..#', // 4
        '#......,,..PP..,,......#', // 5
        '#..,,,,,,..PP..,,,,,,..#', // 6
        '#..,,,,,,......,,,,,,..#', // 7
        '#......,,..,,..,,......#', // 8
        '#..##..,,,,,,,,,,..##..#', // 9
        '#......,,..,,..,,......#', // 10
        '#..P...,,..,,..,,...P..#', // 11
        '#..........,,..........#', // 12
        '########################'  // 13
      ],
      playerSpawn: { col: 1.5, row: 11.8, aimAngle: -Math.PI * 0.35 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      braziers: [
        { col: 4, row: 2.5 },
        { col: 19, row: 2.5 },
        { col: 11.5, row: 9 }
      ],
      resources: [
        { type: 'key', col: 18, row: 11.5 },
        { type: 'key', col: 11.5, row: 3 },
        { type: 'oil', col: 2, row: 6.5 },
        { type: 'oil', col: 21, row: 6.5 },
        { type: 'oil', col: 11.5, row: 11.5 },
        { type: 'flare', col: 7.5, row: 6.5 },
        { type: 'elixir', col: 15.5, row: 6.5 }
      ],
      enemies: [
        {
          type: 'stalker',
          waypoints: [
            { col: 6, row: 2.5 }, { col: 9.5, row: 2.5 },
            { col: 9.5, row: 4.5 }, { col: 6, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          waypoints: [
            { col: 17.5, row: 6.5 }, { col: 21, row: 6.5 },
            { col: 21, row: 11 }, { col: 17.5, row: 11 }
          ]
        },
        {
          type: 'wisp',
          waypoints: [
            { col: 14.5, row: 5 }, { col: 14.5, row: 8 },
            { col: 8.5, row: 8 }, { col: 8.5, row: 5 }
          ]
        }
      ]
    },
    {
      name: 'The Cloister Garden',
      nightNumber: 2,
      parSeconds: 80,
      map: [
        '########################', // 0
        '#..........,,..........#', // 1
        '#..P..,,,..,,..,,,..P..#', // 2
        '#.....,H,..,,..,H,.....#', // 3
        '#..H..,H,......,H,..H..#', // 4
        '#..H..,,,..PP..,,,..H..#', // 5
        '#..,,,,,,,....,,,,,,,..#', // 6
        '#..,,,,,,,....,,,,,,,..#', // 7
        '#..H..,,,..PP..,,,..H..#', // 8
        '#..H..,H,......,H,..H..#', // 9
        '#.....,H,..,,..,H,.....#', // 10
        '#..P..,,,..,,..,,,..P..#', // 11
        '#..........,,..........#', // 12
        '########################'  // 13
      ],
      playerSpawn: { col: 1.5, row: 11.8, aimAngle: -Math.PI * 0.25 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      braziers: [
        { col: 4.5, row: 2.5 },
        { col: 18.5, row: 2.5 },
        { col: 4.5, row: 10.5 },
        { col: 18.5, row: 10.5 }
      ],
      resources: [
        { type: 'key', col: 11.5, row: 6.5 },
        { type: 'key', col: 11.5, row: 2.5 },
        { type: 'oil', col: 8.5, row: 3 },
        { type: 'oil', col: 14.5, row: 3 },
        { type: 'oil', col: 8.5, row: 10 },
        { type: 'oil', col: 14.5, row: 10 },
        { type: 'flare', col: 2, row: 6.5 },
        { type: 'flare', col: 21, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 11.5 }
      ],
      enemies: [
        {
          type: 'stalker',
          waypoints: [
            { col: 5.5, row: 2 }, { col: 5.5, row: 11 },
            { col: 1.5, row: 11 }, { col: 1.5, row: 2 }
          ]
        },
        {
          type: 'stalker',
          waypoints: [
            { col: 17.5, row: 2 }, { col: 21.5, row: 2 },
            { col: 21.5, row: 11 }, { col: 17.5, row: 11 }
          ]
        },
        {
          type: 'wisp',
          waypoints: [
            { col: 9, row: 4 }, { col: 14, row: 4 },
            { col: 14, row: 9 }, { col: 9, row: 9 }
          ]
        },
        {
          type: 'warden',
          waypoints: [
            { col: 9, row: 6.5 }, { col: 14, row: 6.5 },
            { col: 11.5, row: 4 }, { col: 11.5, row: 9.5 }
          ]
        }
      ]
    },
    {
      name: 'The Belfry Square',
      nightNumber: 3,
      parSeconds: 95,
      map: [
        '########################', // 0
        '#..........,,..........#', // 1
        '#..P..,,,..,,..,,,..P..#', // 2
        '#..,,,###..,,..###,,,..#', // 3
        '#..,,,#.,......,.#,,,..#', // 4
        '#..,,,#.,,....,,.#,,,..#', // 5
        '#..,,,,,,..,,..,,,,,,..#', // 6
        '#..,,,,,,..,,..,,,,,,..#', // 7
        '#..,,,#.,,....,,.#,,,..#', // 8
        '#..,,,#.,......,.#,,,..#', // 9
        '#..,,,###..,,..###,,,..#', // 10
        '#..P..,,,..,,..,,,..P..#', // 11
        '#..........,,..........#', // 12
        '########################'  // 13
      ],
      playerSpawn: { col: 11.5, row: 11.6, aimAngle: -Math.PI * 0.5 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      braziers: [
        { col: 2.5, row: 3.5 },
        { col: 20.5, row: 3.5 },
        { col: 2.5, row: 9.5 },
        { col: 20.5, row: 9.5 },
        { col: 11.5, row: 6.5 }
      ],
      resources: [
        { type: 'key', col: 11.5, row: 2.4 },
        { type: 'key', col: 1.8, row: 6.5 },
        { type: 'key', col: 21.2, row: 6.5 },
        { type: 'oil', col: 8.5, row: 2 },
        { type: 'oil', col: 14.5, row: 2 },
        { type: 'oil', col: 8.5, row: 11 },
        { type: 'oil', col: 14.5, row: 11 },
        { type: 'flare', col: 8.2, row: 6.5 },
        { type: 'flare', col: 14.8, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 10.6 }
      ],
      enemies: [
        {
          type: 'stalker',
          waypoints: [
            { col: 4, row: 2 }, { col: 10, row: 2 },
            { col: 10, row: 6.5 }, { col: 4, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          waypoints: [
            { col: 19, row: 2 }, { col: 19, row: 11 },
            { col: 13, row: 11 }, { col: 13, row: 6.5 }
          ]
        },
        {
          type: 'wisp',
          waypoints: [
            { col: 8, row: 4.5 }, { col: 15, row: 4.5 },
            { col: 15, row: 8.5 }, { col: 8, row: 8.5 }
          ]
        },
        {
          type: 'wisp',
          waypoints: [
            { col: 1.8, row: 4 }, { col: 4.5, row: 4 },
            { col: 4.5, row: 9.5 }, { col: 1.8, row: 9.5 }
          ]
        },
        {
          type: 'warden',
          waypoints: [
            { col: 11.5, row: 4.2 }, { col: 15.2, row: 6.5 },
            { col: 11.5, row: 8.8 }, { col: 7.8, row: 6.5 }
          ]
        }
      ]
    }
  ];

  // Deterministic tile hash for subtle procedural stone variation.
  function hash2D(c, r) {
    let n = c * 374761393 + r * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  /**
   * Builds a complete offscreen static layer for a level's stone floor, walls, pillars & hedges.
   */
  function buildBackdropCanvas(grid, gateDef) {
    const canvas = document.createElement('canvas');
    canvas.width = C.WORLD_W;
    canvas.height = C.WORLD_H;
    const ctx = canvas.getContext('2d');

    // Pass 1: Floors
    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        const x = c * TS;
        const y = r * TS;
        const h = hash2D(c, r);

        // Base cobblestone color
        const isPath = ch === ',';
        const baseR = isPath ? 46 : 31;
        const baseG = isPath ? 53 : 38;
        const baseB = isPath ? 66 : 51;
        const shade = Math.round((h - 0.5) * 10);

        ctx.fillStyle = `rgb(${baseR + shade}, ${baseG + shade}, ${baseB + shade})`;
        ctx.fillRect(x, y, TS, TS);

        // Subtle mortar & flagstone subdivision
        ctx.strokeStyle = 'rgba(10, 13, 22, 0.52)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, TS - 1, TS - 1);

        if (isPath) {
          ctx.strokeStyle = 'rgba(200, 185, 155, 0.08)';
          ctx.strokeRect(x + 4.5, y + 4.5, TS - 9, TS - 9);
        } else {
          // Crossed cobble seam
          ctx.beginPath();
          if (h > 0.5) {
            ctx.moveTo(x + TS * 0.5, y);
            ctx.lineTo(x + TS * 0.5, y + TS);
          } else {
            ctx.moveTo(x, y + TS * 0.5);
            ctx.lineTo(x + TS, y + TS * 0.5);
          }
          ctx.strokeStyle = 'rgba(8, 10, 18, 0.35)';
          ctx.stroke();
        }

        // Occasional tiny moss fleck
        if (h > 0.84 && (ch === '.' || ch === ',')) {
          ctx.fillStyle = 'rgba(66, 104, 84, 0.32)';
          ctx.beginPath();
          ctx.arc(x + 8 + h * 18, y + 10 + (1 - h) * 32, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle top-left bevel sheen
        ctx.fillStyle = 'rgba(155, 180, 220, 0.045)';
        ctx.fillRect(x + 1, y + 1, TS - 2, 2);
      }
    }

    // Pass 2: Cast soft drop shadows under walls/pillars/hedges
    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        if (ch === '#' || ch === 'P' || ch === 'H') {
          ctx.fillStyle = 'rgba(5, 7, 13, 0.45)';
          ctx.fillRect(c * TS + 4, r * TS + 6, TS, TS);
        }
      }
    }

    // Pass 3: Walls, Pillars, Hedges
    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        const x = c * TS;
        const y = r * TS;
        const h = hash2D(c + 19, r + 31);

        if (ch === '#') {
          // Outer/interior dressed stone wall
          ctx.fillStyle = `rgb(${54 + Math.round((h - 0.5) * 8)}, ${61 + Math.round((h - 0.5) * 8)}, ${77 + Math.round((h - 0.5) * 8)})`;
          ctx.fillRect(x, y, TS, TS);

          // Brick courses
          ctx.strokeStyle = 'rgba(16, 20, 30, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TS - 1, TS - 1);
          ctx.beginPath();
          ctx.moveTo(x, y + 14);
          ctx.lineTo(x + TS, y + 14);
          ctx.moveTo(x, y + 27);
          ctx.lineTo(x + TS, y + 27);
          ctx.moveTo(x + 20, y);
          ctx.lineTo(x + 20, y + 14);
          ctx.moveTo(x + 12, y + 14);
          ctx.lineTo(x + 12, y + 27);
          ctx.moveTo(x + 28, y + 27);
          ctx.lineTo(x + 28, y + TS);
          ctx.stroke();

          // Moonlit upper lip & darker south face
          const openBelow = r + 1 < C.ROWS && grid[r + 1][c] !== '#';
          if (openBelow) {
            ctx.fillStyle = 'rgba(16, 20, 30, 0.42)';
            ctx.fillRect(x, y + TS - 10, TS, 10);
          }
          ctx.fillStyle = 'rgba(182, 205, 240, 0.11)';
          ctx.fillRect(x, y, TS, 3);
        } else if (ch === 'P') {
          // Ornate stone courtyard pillar with brass corner studs
          ctx.fillStyle = '#485266';
          ctx.fillRect(x + 3, y + 3, TS - 6, TS - 6);
          ctx.fillStyle = '#626d84';
          ctx.fillRect(x + 6, y + 6, TS - 12, TS - 12);
          ctx.strokeStyle = 'rgba(12, 16, 26, 0.72)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, TS - 6, TS - 6);
          ctx.fillStyle = 'rgba(214, 174, 104, 0.42)';
          ctx.fillRect(x + 6, y + 6, 3, 3);
          ctx.fillRect(x + TS - 9, y + 6, 3, 3);
          ctx.fillRect(x + 6, y + TS - 9, 3, 3);
          ctx.fillRect(x + TS - 9, y + TS - 9, 3, 3);
          ctx.fillStyle = 'rgba(195, 214, 244, 0.14)';
          ctx.fillRect(x + 4, y + 4, TS - 8, 3);
        } else if (ch === 'H') {
          // Trimmed garden hedge (lets lantern light spill over!)
          ctx.fillStyle = '#1e3531';
          ctx.fillRect(x + 2, y + 2, TS - 4, TS - 4);
          // Leaf clusters
          for (let i = 0; i < 6; i++) {
            const lh = hash2D(c * 7 + i, r * 11 + i);
            const lx = x + 8 + lh * (TS - 16);
            const ly = y + 8 + hash2D(c * 13 + i, r * 5 + i) * (TS - 16);
            ctx.fillStyle = i % 2 === 0 ? '#2b4c43' : '#356051';
            ctx.beginPath();
            ctx.arc(lx, ly, 7 + lh * 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.strokeStyle = 'rgba(10, 18, 16, 0.6)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, TS - 4, TS - 4);
          ctx.fillStyle = 'rgba(128, 198, 174, 0.12)';
          ctx.fillRect(x + 4, y + 3, TS - 8, 2);
        }
      }
    }

    // Subtle stone archway frame above the Dawn Gate
    const archX = gateDef.col * TS - 6;
    const archW = gateDef.wTiles * TS + 12;
    ctx.fillStyle = '#2d3648';
    ctx.fillRect(archX, 0, archW, TS);
    ctx.strokeStyle = 'rgba(214, 168, 92, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(archX + 1, 2, archW - 2, TS - 4);

    // Decorative iron bars in the arch recess
    ctx.fillStyle = '#121826';
    ctx.fillRect(archX + 8, 6, archW - 16, TS - 6);
    ctx.strokeStyle = '#6f7c95';
    ctx.lineWidth = 2;
    for (let bx = archX + 16; bx < archX + archW - 10; bx += 11) {
      ctx.beginPath();
      ctx.moveTo(bx, 8);
      ctx.lineTo(bx, TS);
      ctx.stroke();
    }

    return canvas;
  }

  function loadLevel(nightIndex) {
    const templateIdx = (nightIndex - 1) % LEVEL_DEFS.length;
    const cycle = Math.floor((nightIndex - 1) / LEVEL_DEFS.length);
    const def = LEVEL_DEFS[templateIdx];

    const grid = def.map.map((row) => row.split(''));
    const walls = [];
    const occluders = [];

    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        if (ch === '#' || ch === 'P' || ch === 'H') {
          const rect = { x: c * TS, y: r * TS, w: TS, h: TS, kind: ch };
          walls.push(rect);
          // Walls & pillars cast shadows; low hedges let lantern beam spill over.
          if (ch === '#' || ch === 'P') {
            occluders.push(rect);
          }
        }
      }
    }

    const playerSpawn = {
      x: def.playerSpawn.col * TS + TS * 0.5,
      y: def.playerSpawn.row * TS + TS * 0.5,
      aimAngle: def.playerSpawn.aimAngle
    };

    const gate = {
      x: def.gate.col * TS,
      y: def.gate.row * TS - 2,
      w: def.gate.wTiles * TS,
      h: def.gate.hTiles * TS,
      open: false
    };

    const braziers = def.braziers.map((b, i) => ({
      x: b.col * TS + TS * 0.5,
      y: b.row * TS + TS * 0.5,
      radius: 16,
      interactRadius: 42,
      lit: false,
      progress: 0,
      seed: i * 3.17 + 1.1
    }));

    const resources = def.resources.map((res, i) => ({
      id: `res_${nightIndex}_${i}`,
      type: res.type,
      x: res.col * TS + TS * 0.5,
      y: res.row * TS + TS * 0.5,
      radius: res.type === 'key' ? 12 : 11,
      collected: false,
      seed: i * 2.41 + 0.5
    }));

    const enemies = def.enemies.map((e, i) => ({
      type: e.type,
      speedScale: 1 + cycle * 0.12,
      waypoints: e.waypoints.map((wp) => ({
        x: wp.col * TS + TS * 0.5,
        y: wp.row * TS + TS * 0.5
      })),
      seed: i * 1.9 + 0.3
    }));

    const backdropCanvas = buildBackdropCanvas(grid, def.gate);

    return {
      nightNumber: nightIndex,
      roman: toRoman(nightIndex),
      name: cycle > 0 ? `${def.name} · Cycle ${cycle + 1}` : def.name,
      parSeconds: def.parSeconds,
      cycle,
      grid,
      walls,
      occluders,
      playerSpawn,
      gate,
      braziers,
      resources,
      enemies,
      backdropCanvas
    };
  }

  NW.Levels = {
    TOTAL_CAMPAIGN_NIGHTS: LEVEL_DEFS.length,
    loadLevel,
    toRoman
  };
})(window.NightWatch = window.NightWatch || {});
