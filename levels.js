(function (NW) {
  'use strict';

  const C = NW.Collision;
  const TS = C.TILE_SIZE; // 40 logical world units
  const PT = 20;          // 20x20 crisp native art pixels per tile (480x280 pixel canvas)

  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

  function toRoman(num) {
    return ROMAN[num - 1] || String(num);
  }

  /**
   * 3 handcrafted 24x14 pixel-art night forest levels.
   * 'T' = Pine tree (solid + blocks light)
   * 'R' = Mossy rock boulder (solid + blocks light)
   * 'F' = Wooden split-rail fence (solid, lets warm campfire & lantern light spill over!)
   * '.' = Dark blue night forest grass
   * ',' = Dirt campsite clearing & forest trail
   */
  const LEVEL_DEFS = [
    {
      name: 'The First Watch',
      nightNumber: 1,
      parSeconds: 65,
      survivalSeconds: 65,
      tutorialMode: true,
      maxActiveTargets: 1,
      map: [
        'TTTTTTTTTTT,,TTTTTTTTTTT', // 0
        'T..........,,..........T', // 1
        'T..R...,,..,,..,,...R..T', // 2
        'T......,,..,,..,,......T', // 3
        'T..T..,,,F,,,,F,,,..T..T', // 4
        'T.....,,.,,,,,,.,......T', // 5
        'T..,,,,,.,,,,,,.,,,,,..T', // 6
        'T..,,,,,.,,,,,,.,,,,,..T', // 7
        'T.....,,.,,,,,,.,......T', // 8
        'T..T..,,,F,,,,F,,,..T..T', // 9
        'T......,,..,,..,,......T', // 10
        'T..R...,,..,,..,,...R..T', // 11
        'T..........,,..........T', // 12
        'TTTTTTTTTTTTTTTTTTTTTTTT'  // 13
      ],
      playerSpawn: { col: 11.5, row: 8.2, aimAngle: -Math.PI },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      campfire: { col: 11.5, row: 6.5 },
      props: [
        { type: 'tent', col: 9.7, row: 5.5 },
        { type: 'woodpile', col: 13.4, row: 5.5 },
        { type: 'benchH', col: 11.5, row: 7.45 },
        { type: 'benchV', col: 10.45, row: 6.5 },
        { type: 'crate', col: 13.1, row: 7.4 }
      ],
      braziers: [
        { col: 4.5, row: 2.5 },
        { col: 18.5, row: 2.5 },
        { col: 11.5, row: 10.8 }
      ],
      resources: [
        { type: 'wood', col: 8.2, row: 5.2 },
        { type: 'wood', col: 14.8, row: 8.2 },
        { type: 'wood', col: 6.5, row: 10.5 },
        { type: 'fuel', col: 2.2, row: 6.5 },
        { type: 'fuel', col: 20.8, row: 6.5 },
        { type: 'fuel', col: 15.2, row: 3.0 },
        { type: 'repair', col: 4.5, row: 11.2 },
        { type: 'repair', col: 16.5, row: 10.2 },
        { type: 'flare', col: 7.2, row: 6.5 },
        { type: 'elixir', col: 16.0, row: 6.5 }
      ],
      enemies: [
        {
          type: 'stalker',
          approach: 'W',
          initialDelay: 2.2,
          speedScale: 0.85,
          waypoints: [
            { col: 4.2, row: 6.5 }, { col: 7.2, row: 6.5 },
            { col: 5.5, row: 5.5 }, { col: 5.5, row: 7.5 }
          ]
        }
      ],
      tutorialSpawns: [
        { type: 'stalker', approach: 'W', col: 4.2, row: 6.5, speedScale: 0.82 },
        { type: 'stalker', approach: 'E', col: 19.2, row: 6.5, speedScale: 0.88 },
        { type: 'wisp',    approach: 'S', col: 11.5, row: 11.5, speedScale: 0.82 },
        { type: 'stalker', approach: 'N', col: 11.5, row: 2.4, speedScale: 0.9 }
      ],
      hazards: [
        { type: 'briar', col: 5.5, row: 8.5, radius: 18 },
        { type: 'briar', col: 17.2, row: 4.2, radius: 18 }
      ]
    },
    {
      name: 'Double Trouble',
      nightNumber: 2,
      parSeconds: 85,
      survivalSeconds: 85,
      doubleTroubleMode: true,
      maxActiveTargets: 2,
      flashlightHalfCone: 0.42, // tighter precision beam (~48 deg) than Level 1 (~64 deg)!
      campBurnRate: 1.32,
      map: [
        'TTTTTTTTTTT,,TTTTTTTTTTT', // 0
        'T..........,,..........T', // 1
        'T..T..,,,..,,..,,,..T..T', // 2
        'T.....,F,..,,..,F,.....T', // 3
        'T..R..,F,F,,,,F,F,..R..T', // 4
        'T..F..,,,.,,,,,,...F...T', // 5
        'T..,,,,,,.,,,,,,.,,,,,.T', // 6
        'T..,,,,,,.,,,,,,.,,,,,.T', // 7
        'T..F..,,,.,,,,,,...F...T', // 8
        'T..R..,F,F,,,,F,F,..R..T', // 9
        'T.....,F,..,,..,F,.....T', // 10
        'T..T..,,,..,,..,,,..T..T', // 11
        'T..........,,..........T', // 12
        'TTTTTTTTTTTTTTTTTTTTTTTT'  // 13
      ],
      playerSpawn: { col: 11.5, row: 8.2, aimAngle: -Math.PI * 0.5 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      campfire: { col: 11.5, row: 6.5 },
      props: [
        { type: 'tent', col: 9.8, row: 5.5 },
        { type: 'woodpile', col: 13.3, row: 5.5 },
        { type: 'benchH', col: 11.5, row: 7.45 },
        { type: 'benchV', col: 10.45, row: 6.5 },
        { type: 'crate', col: 13.1, row: 7.4 }
      ],
      braziers: [
        { col: 4.5, row: 2.5 },
        { col: 18.5, row: 2.5 },
        { col: 4.5, row: 10.5 },
        { col: 18.5, row: 10.5 }
      ],
      resources: [
        { type: 'wood', col: 8.5, row: 2.8 },
        { type: 'wood', col: 14.5, row: 10.2 },
        { type: 'wood', col: 14.8, row: 6.2 },
        { type: 'fuel', col: 14.5, row: 2.8 },
        { type: 'fuel', col: 8.5, row: 10.2 },
        { type: 'fuel', col: 8.2, row: 6.5 },
        { type: 'repair', col: 6.2, row: 2.0 },
        { type: 'repair', col: 16.8, row: 11.0 },
        { type: 'flare', col: 21.2, row: 6.5 },
        { type: 'flare', col: 5.5, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 11.4 }
      ],
      enemies: [
        {
          type: 'stalker',
          approach: 'W',
          initialDelay: 2.0,
          speedScale: 0.98,
          waypoints: [
            { col: 3.5, row: 6.5 }, { col: 6.0, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          approach: 'E',
          initialDelay: 2.8,
          speedScale: 0.98,
          waypoints: [
            { col: 19.5, row: 6.5 }, { col: 17.0, row: 6.5 }
          ]
        }
      ],
      wavePairs: [
        {
          label: 'WEST & EAST',
          targets: [
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 1.0 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 0.96 }
          ]
        },
        {
          label: 'NORTH & SOUTH',
          targets: [
            { type: 'stalker', approach: 'N', col: 11.5, row: 2.2, speedScale: 1.02 },
            { type: 'stalker', approach: 'S', col: 11.5, row: 11.2, speedScale: 1.0 }
          ]
        },
        {
          label: 'WEST & EAST',
          targets: [
            { type: 'wisp',    approach: 'W', col: 3.5, row: 6.5, speedScale: 1.02 },
            { type: 'warden',  approach: 'E', col: 19.5, row: 6.5, speedScale: 0.96 }
          ]
        },
        {
          label: 'NORTH & SOUTH',
          targets: [
            { type: 'warden',  approach: 'N', col: 11.5, row: 2.2, speedScale: 0.98 },
            { type: 'wisp',    approach: 'S', col: 11.5, row: 11.2, speedScale: 1.04 }
          ]
        }
      ],
      movingHazards: [
        {
          type: 'orb',
          radius: 13,
          speed: 74,
          points: [
            { col: 6.5, row: 5.3 },
            { col: 6.5, row: 7.7 }
          ]
        },
        {
          type: 'orb',
          radius: 13,
          speed: 78,
          points: [
            { col: 16.5, row: 7.7 },
            { col: 16.5, row: 5.3 }
          ]
        }
      ],
      hazards: [
        { type: 'briar', col: 17.5, row: 1.8, radius: 18 },
        { type: 'briar', col: 13.5, row: 11.2, radius: 18 }
      ]
    },
    {
      name: 'The Fogbound Watch',
      nightNumber: 3,
      parSeconds: 100,
      survivalSeconds: 100,
      fogLevelMode: true,
      thickFog: true,
      visibilityScale: 0.84,
      flashlightHalfCone: 0.39, // tight ~45 deg beam in thick fog!
      campBurnRate: 1.52,
      maxActiveTargets: 3,
      map: [
        'TTTTTTTTTTT,,TTTTTTTTTTT', // 0
        'T..........,,..........T', // 1
        'T..R..,,,..,,..,,,..R..T', // 2
        'T..,,,TFF..,,..FFT,,,..T', // 3
        'T..,,,R.,,,,,,,.,R,,,..T', // 4
        'T..,,,..,.,,,,,,..,,,..T', // 5
        'T..,,,,.,.,,,,,,.,,,,,,T', // 6
        'T..,,,,.,.,,,,,,.,,,,,,T', // 7
        'T..,,,..,.,,,,,,..,,,..T', // 8
        'T..,,,R.,,,,,,,.,R,,,..T', // 9
        'T..,,,TFF..,,..FFT,,,..T', // 10
        'T..R..,,,..,,..,,,..R..T', // 11
        'T..........,,..........T', // 12
        'TTTTTTTTTTTTTTTTTTTTTTTT'  // 13
      ],
      playerSpawn: { col: 11.5, row: 8.2, aimAngle: -Math.PI * 0.5 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      campfire: { col: 11.5, row: 6.5 },
      props: [
        { type: 'tent', col: 9.8, row: 5.5 },
        { type: 'woodpile', col: 13.3, row: 5.5 },
        { type: 'benchH', col: 11.5, row: 7.45 },
        { type: 'benchV', col: 10.45, row: 6.5 },
        { type: 'crate', col: 13.1, row: 7.4 }
      ],
      emergencyLanterns: [
        { col: 7.8, row: 4.8 },
        { col: 15.2, row: 4.8 },
        { col: 7.8, row: 8.2 },
        { col: 15.2, row: 8.2 }
      ],
      braziers: [
        { col: 2.2, row: 3.5 },
        { col: 20.8, row: 3.5 },
        { col: 2.2, row: 9.5 },
        { col: 20.8, row: 9.5 }
      ],
      resources: [
        { type: 'wood', col: 8.5, row: 2.0 },
        { type: 'wood', col: 14.5, row: 11.2 },
        { type: 'wood', col: 14.8, row: 6.2 },
        { type: 'fuel', col: 14.5, row: 2.0 },
        { type: 'fuel', col: 8.5, row: 11.2 },
        { type: 'fuel', col: 8.2, row: 6.2 },
        { type: 'fuel', col: 19.5, row: 6.5 },
        { type: 'repair', col: 4.8, row: 5.0 },
        { type: 'repair', col: 18.2, row: 8.2 },
        { type: 'flare', col: 7.2, row: 6.5 },
        { type: 'flare', col: 16.0, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 4.2 }
      ],
      enemies: [
        {
          type: 'stalker',
          approach: 'W',
          initialDelay: 2.0,
          speedScale: 1.04,
          waypoints: [
            { col: 4.2, row: 6.5 }, { col: 6.2, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          approach: 'E',
          initialDelay: 2.6,
          speedScale: 1.04,
          waypoints: [
            { col: 19.2, row: 6.5 }, { col: 17.2, row: 6.5 }
          ]
        },
        {
          type: 'wisp',
          approach: 'N',
          initialDelay: 3.4,
          speedScale: 1.06,
          waypoints: [
            { col: 11.5, row: 2.2 }, { col: 11.5, row: 4.2 }
          ]
        }
      ],
      tripleWaves: [
        {
          label: 'W, E & N',
          targets: [
            { type: 'stalker', approach: 'W', col: 4.2, row: 6.5, speedScale: 1.06 },
            { type: 'wisp',    approach: 'E', col: 19.2, row: 6.5, speedScale: 1.06 },
            { type: 'stalker', approach: 'N', col: 11.5, row: 2.2, speedScale: 1.04 }
          ]
        },
        {
          label: 'S, W & E',
          targets: [
            { type: 'warden',  approach: 'S', col: 11.5, row: 11.2, speedScale: 1.04 },
            { type: 'wisp',    approach: 'W', col: 4.2, row: 6.5, speedScale: 1.08 },
            { type: 'stalker', approach: 'E', col: 19.2, row: 6.5, speedScale: 1.08 }
          ]
        },
        {
          label: 'NW, NE & S',
          targets: [
            { type: 'stalker', approach: 'NW', col: 4.5, row: 2.0, speedScale: 1.08 },
            { type: 'wisp',    approach: 'NE', col: 18.8, row: 2.0, speedScale: 1.1 },
            { type: 'warden',  approach: 'S',  col: 11.5, row: 11.2, speedScale: 1.06 }
          ]
        },
        {
          label: 'N, E & SW',
          targets: [
            { type: 'warden',  approach: 'N',  col: 11.5, row: 2.2, speedScale: 1.08 },
            { type: 'wisp',    approach: 'E',  col: 19.2, row: 6.5, speedScale: 1.12 },
            { type: 'stalker', approach: 'SW', col: 4.5, row: 11.2, speedScale: 1.08 }
          ]
        }
      ],
      movingHazards: [
        {
          type: 'orb',
          radius: 13,
          speed: 86,
          points: [
            { col: 5.0, row: 5.0 },
            { col: 5.0, row: 8.2 }
          ]
        },
        {
          type: 'orb',
          radius: 13,
          speed: 88,
          points: [
            { col: 18.0, row: 8.2 },
            { col: 18.0, row: 5.0 }
          ]
        }
      ],
      hazards: [
        { type: 'briar', col: 10.2, row: 10.5, radius: 18 },
        { type: 'briar', col: 13.0, row: 2.5, radius: 18 }
      ]
    },
    {
      name: 'The Stormbound Watch',
      nightNumber: 4,
      parSeconds: 108,
      survivalSeconds: 108,
      stormLevelMode: true,
      heavyRain: true,
      windEnabled: true,
      unstableFire: true,
      thickFog: true,
      visibilityScale: 0.82,
      flashlightHalfCone: 0.385,
      campBurnRate: 1.60,
      resourceRespawnScale: 1.20,
      maxActiveTargets: 3,
      map: [
        'TTTTTTTTTTT,,TTTTTTTTTTT', // 0
        'T..........,,..........T', // 1
        'T..R...,,..,,..,,...R..T', // 2
        'T..,,,T..,,,,..T,,,..T.T', // 3
        'T..,,,..,.,,,,,.,..,R..T', // 4
        'T..,,,..,.,,,,,.,...,,,T', // 5
        'T..,,,,,.,,,,,,.,,,,,,.T', // 6
        'T..,,,,,.,,,,,,.,,,,,,.T', // 7
        'T..,,,..,.,,,,,.,...,,,T', // 8
        'T..,,,..,.,,,,,.,..,R..T', // 9
        'T..,,,T..,,,,..T,,,..T.T', // 10
        'T..R...,,..,,..,,...R..T', // 11
        'T..........,,..........T', // 12
        'TTTTTTTTTTTTTTTTTTTTTTTT'  // 13
      ],
      playerSpawn: { col: 11.5, row: 8.2, aimAngle: -Math.PI * 0.5 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      campfire: { col: 11.5, row: 6.5 },
      props: [
        { type: 'tent', col: 9.8, row: 5.5 },
        { type: 'woodpile', col: 13.3, row: 5.5 },
        { type: 'benchH', col: 11.5, row: 7.45 },
        { type: 'benchV', col: 10.45, row: 6.5 },
        { type: 'crate', col: 13.1, row: 7.4 }
      ],
      defencePoints: [
        { id: 'def_n', label: 'N', col: 11.5, row: 4.1 },
        { id: 'def_s', label: 'S', col: 11.5, row: 9.1 },
        { id: 'def_w', label: 'W', col: 8.2,  row: 6.5 },
        { id: 'def_e', label: 'E', col: 14.8, row: 6.5 }
      ],
      emergencyLanterns: [
        { col: 7.6, row: 4.6 },
        { col: 15.4, row: 4.6 },
        { col: 7.6, row: 8.4 },
        { col: 15.4, row: 8.4 }
      ],
      braziers: [
        { col: 2.0, row: 3.5 },
        { col: 21.4, row: 1.5 },
        { col: 2.0, row: 9.5 },
        { col: 21.4, row: 11.6 }
      ],
      resources: [
        // Challenging perimeter placement past moving logs & storm orbs!
        { type: 'wood', col: 1.8, row: 5.5 },
        { type: 'wood', col: 21.2, row: 6.5 },
        { type: 'wood', col: 13.5, row: 1.8 },
        { type: 'fuel', col: 1.8, row: 7.8 },
        { type: 'fuel', col: 19.2, row: 6.5 },
        { type: 'fuel', col: 9.5, row: 1.8 },
        { type: 'fuel', col: 11.5, row: 11.6 },
        { type: 'repair', col: 4.8, row: 1.8 },
        { type: 'repair', col: 18.2, row: 11.6 },
        { type: 'repair', col: 4.8, row: 11.6 },
        { type: 'flare', col: 6.5, row: 6.5 },
        { type: 'flare', col: 16.5, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 2.2 }
      ],
      enemies: [
        {
          type: 'stalker',
          approach: 'W',
          initialDelay: 1.8,
          speedScale: 1.08,
          waypoints: [
            { col: 3.5, row: 6.5 }, { col: 5.5, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          approach: 'E',
          initialDelay: 2.2,
          speedScale: 1.08,
          waypoints: [
            { col: 19.5, row: 6.5 }, { col: 17.5, row: 6.5 }
          ]
        },
        {
          type: 'warden',
          approach: 'N',
          initialDelay: 2.8,
          speedScale: 1.07,
          waypoints: [
            { col: 11.5, row: 1.9 }, { col: 11.5, row: 3.2 }
          ]
        }
      ],
      tripleWaves: [
        {
          label: 'W, E & N',
          targets: [
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 1.09 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 1.09 },
            { type: 'warden',  approach: 'N', col: 11.5, row: 1.9, speedScale: 1.08 }
          ]
        },
        {
          label: 'S, W & E',
          targets: [
            { type: 'warden',  approach: 'S', col: 11.5, row: 11.4, speedScale: 1.09 },
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 1.10 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 1.10 }
          ]
        },
        {
          label: 'NW, NE & S',
          targets: [
            { type: 'stalker', approach: 'NW', col: 5.0, row: 1.9, speedScale: 1.10 },
            { type: 'wisp',    approach: 'NE', col: 18.0, row: 1.9, speedScale: 1.11 },
            { type: 'warden',  approach: 'S',  col: 11.5, row: 11.4, speedScale: 1.09 }
          ]
        },
        {
          label: 'N, SW & SE',
          targets: [
            { type: 'warden',  approach: 'N',  col: 11.5, row: 1.9, speedScale: 1.11 },
            { type: 'stalker', approach: 'SW', col: 5.0, row: 11.4, speedScale: 1.11 },
            { type: 'wisp',    approach: 'SE', col: 18.0, row: 11.4, speedScale: 1.12 }
          ]
        }
      ],
      movingObstacles: [
        {
          // Rolling storm log across West approach
          w: 22, h: 48, speed: 58,
          points: [
            { col: 5.2, row: 4.8 },
            { col: 5.2, row: 8.4 }
          ]
        },
        {
          // Rolling storm log across East approach
          w: 22, h: 48, speed: 62,
          points: [
            { col: 17.6, row: 8.4 },
            { col: 17.6, row: 4.8 }
          ]
        },
        {
          // Sweeping barrier log across North clearing path
          w: 52, h: 20, speed: 55,
          points: [
            { col: 9.2, row: 2.8 },
            { col: 13.8, row: 2.8 }
          ]
        }
      ],
      movingHazards: [
        {
          type: 'orb',
          radius: 13,
          speed: 89,
          points: [
            { col: 3.6, row: 5.0 },
            { col: 3.6, row: 8.4 }
          ]
        },
        {
          type: 'orb',
          radius: 13,
          speed: 90,
          points: [
            { col: 19.4, row: 8.0 },
            { col: 19.4, row: 5.2 }
          ]
        }
      ],
      hazards: [
        { type: 'briar', col: 6.8, row: 11.2, radius: 18 },
        { type: 'briar', col: 16.2, row: 1.9, radius: 18 }
      ]
    },
    {
      name: 'Until Sunrise',
      nightNumber: 5,
      parSeconds: 180,
      survivalSeconds: 180,
      sunriseMode: true,
      heavyRain: true,
      windEnabled: true,
      unstableFire: true,
      thickFog: true,
      visibilityScale: 0.80,
      flashlightHalfCone: 0.37,
      campBurnRate: 1.35, // gradually escalates across 3 phases to 1.90/s!
      resourceRespawnScale: 2.25, // limited supplies!
      maxActiveTargets: 4,
      map: [
        'TTTTTTTTTTT,,TTTTTTTTTTT', // 0
        'T..........,,..........T', // 1
        'T..R...,,..,,..,,...R..T', // 2
        'T..,,,T..,,,,..T,,,..T.T', // 3
        'T..,,,..,.,,,,,.,..,R..T', // 4
        'T..,,,..,.,,,,,.,...,,,T', // 5
        'T..,,,,,.,,,,,,.,,,,,,.T', // 6
        'T..,,,,,.,,,,,,.,,,,,,.T', // 7
        'T..,,,..,.,,,,,.,...,,,T', // 8
        'T..,,,..,.,,,,,.,..,R..T', // 9
        'T..,,,T..,,,,..T,,,..T.T', // 10
        'T..R...,,..,,..,,...R..T', // 11
        'T..........,,..........T', // 12
        'TTTTTTTTTTTTTTTTTTTTTTTT'  // 13
      ],
      playerSpawn: { col: 11.5, row: 8.2, aimAngle: -Math.PI * 0.5 },
      gate: { col: 11, row: 1, wTiles: 2, hTiles: 0.7 },
      campfire: { col: 11.5, row: 6.5 },
      props: [
        { type: 'tent', col: 9.8, row: 5.5 },
        { type: 'woodpile', col: 13.3, row: 5.5 },
        { type: 'benchH', col: 11.5, row: 7.45 },
        { type: 'benchV', col: 10.45, row: 6.5 },
        { type: 'crate', col: 13.1, row: 7.4 }
      ],
      defencePoints: [
        { id: 's5_def_n', label: 'N', col: 11.5, row: 4.1 },
        { id: 's5_def_s', label: 'S', col: 11.5, row: 9.1 },
        { id: 's5_def_w', label: 'W', col: 8.2,  row: 6.5 },
        { id: 's5_def_e', label: 'E', col: 14.8, row: 6.5 }
      ],
      emergencyLanterns: [
        { col: 7.6, row: 4.6 },
        { col: 15.4, row: 4.6 },
        { col: 7.6, row: 8.4 },
        { col: 15.4, row: 8.4 }
      ],
      braziers: [
        { col: 2.0, row: 3.5 },
        { col: 21.4, row: 1.5 },
        { col: 2.0, row: 9.5 },
        { col: 21.4, row: 11.6 }
      ],
      // Limited supplies — every trip out into the storm counts!
      resources: [
        { type: 'wood', col: 1.8, row: 5.5 },
        { type: 'wood', col: 21.2, row: 6.5 },
        { type: 'fuel', col: 1.8, row: 7.8 },
        { type: 'fuel', col: 19.2, row: 6.5 },
        { type: 'fuel', col: 11.5, row: 11.6 },
        { type: 'repair', col: 4.8, row: 1.8 },
        { type: 'repair', col: 18.2, row: 11.6 },
        { type: 'flare', col: 6.5, row: 6.5 },
        { type: 'elixir', col: 11.5, row: 2.2 }
      ],
      enemies: [
        {
          type: 'stalker',
          approach: 'W',
          initialDelay: 2.2,
          speedScale: 0.96,
          waypoints: [
            { col: 3.5, row: 6.5 }, { col: 5.5, row: 6.5 }
          ]
        },
        {
          type: 'stalker',
          approach: 'E',
          initialDelay: 3.0,
          speedScale: 0.96,
          waypoints: [
            { col: 19.5, row: 6.5 }, { col: 17.5, row: 6.5 }
          ]
        }
      ],
      sunriseWaves: [
        // Phase 1 (12 AM – 2 AM): 2 simultaneous targets
        {
          phase: 1, label: 'WEST & EAST',
          targets: [
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 0.98 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 1.0 }
          ]
        },
        {
          phase: 1, label: 'NORTH & SOUTH',
          targets: [
            { type: 'stalker', approach: 'N', col: 11.5, row: 1.9, speedScale: 1.0 },
            { type: 'stalker', approach: 'S', col: 11.5, row: 11.4, speedScale: 1.0 }
          ]
        },
        // Phase 2 (2 AM – 4 AM): 3 simultaneous targets
        {
          phase: 2, label: 'W, E & N',
          targets: [
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 1.08 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 1.1 },
            { type: 'warden',  approach: 'N', col: 11.5, row: 1.9, speedScale: 1.06 }
          ]
        },
        {
          phase: 2, label: 'S, W & E',
          targets: [
            { type: 'warden',  approach: 'S', col: 11.5, row: 11.4, speedScale: 1.08 },
            { type: 'wisp',    approach: 'W', col: 3.5, row: 6.5, speedScale: 1.12 },
            { type: 'stalker', approach: 'E', col: 19.5, row: 6.5, speedScale: 1.1 }
          ]
        },
        // Phase 3 (4 AM – 6 AM): 4 simultaneous targets from ALL flanks!
        {
          phase: 3, label: 'N, S, E & W',
          targets: [
            { type: 'warden',  approach: 'N', col: 11.5, row: 1.9, speedScale: 1.16 },
            { type: 'stalker', approach: 'S', col: 11.5, row: 11.4, speedScale: 1.16 },
            { type: 'wisp',    approach: 'E', col: 19.5, row: 6.5, speedScale: 1.18 },
            { type: 'stalker', approach: 'W', col: 3.5, row: 6.5, speedScale: 1.16 }
          ]
        },
        {
          phase: 3, label: 'NW, NE, SW & SE',
          targets: [
            { type: 'stalker', approach: 'NW', col: 5.0, row: 1.9, speedScale: 1.18 },
            { type: 'wisp',    approach: 'NE', col: 18.0, row: 1.9, speedScale: 1.2 },
            { type: 'stalker', approach: 'SW', col: 5.0, row: 11.4, speedScale: 1.18 },
            { type: 'warden',  approach: 'SE', col: 18.0, row: 11.4, speedScale: 1.16 }
          ]
        }
      ],
      movingObstacles: [
        {
          w: 22, h: 48, speed: 68,
          points: [
            { col: 5.2, row: 4.8 },
            { col: 5.2, row: 8.4 }
          ]
        },
        {
          w: 22, h: 48, speed: 72,
          points: [
            { col: 17.6, row: 8.4 },
            { col: 17.6, row: 4.8 }
          ]
        },
        {
          w: 52, h: 20, speed: 64,
          points: [
            { col: 9.2, row: 2.8 },
            { col: 13.8, row: 2.8 }
          ]
        }
      ],
      movingHazards: [
        {
          type: 'orb',
          radius: 13,
          speed: 90,
          points: [
            { col: 3.6, row: 5.0 },
            { col: 3.6, row: 8.4 }
          ]
        },
        {
          type: 'orb',
          radius: 13,
          speed: 92,
          points: [
            { col: 19.4, row: 8.0 },
            { col: 19.4, row: 5.2 }
          ]
        }
      ],
      hazards: [
        { type: 'briar', col: 6.8, row: 11.2, radius: 18 },
        { type: 'briar', col: 16.2, row: 1.9, radius: 18 }
      ]
    }
  ];

  // Deterministic tile hash
  function hash2D(x, y) {
    let n = x * 374761393 + y * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  /**
   * Pixel-art pine tree (drawn inside 20x20 art pixels, slightly tall/lush!).
   */
  function drawPixelTree(ctx, x, y, variant) {
    const shade = variant > 0.5 ? 0 : 1;
    // Soft dark ground shadow under canopy
    px(ctx, x + 2, y + 14, 16, 6, '#0d1b2e');
    px(ctx, x + 4, y + 13, 12, 2, '#102238');

    // Trunk
    px(ctx, x + 8, y + 14, 4, 6, '#4f3528');
    px(ctx, x + 9, y + 14, 2, 5, '#734d38');
    px(ctx, x + 8, y + 15, 1, 4, '#33221a');

    // Tier 3 (brighter, crisp moonlit blue-teal pine boughs!)
    const cDark = shade ? '#16384f' : '#123147';
    const cMid = shade ? '#22526b' : '#1d4961';
    const cLit = shade ? '#316f87' : '#2b647a';
    const cRim = '#4ea1b8';

    px(ctx, x + 1, y + 12, 18, 3, cDark);
    px(ctx, x + 2, y + 10, 16, 3, cMid);
    px(ctx, x + 3, y + 10, 12, 2, cLit);
    px(ctx, x + 2, y + 10, 6, 1, cRim);
    // Scalloped bottom pixels
    px(ctx, x + 2, y + 15, 2, 1, cDark);
    px(ctx, x + 7, y + 15, 3, 1, cDark);
    px(ctx, x + 14, y + 15, 3, 1, cDark);

    // Tier 2 (middle boughs)
    px(ctx, x + 3, y + 7, 14, 4, cDark);
    px(ctx, x + 4, y + 5, 12, 4, cMid);
    px(ctx, x + 4, y + 5, 9, 2, cLit);
    px(ctx, x + 4, y + 5, 5, 1, cRim);

    // Tier 1 (crown)
    px(ctx, x + 6, y + 2, 8, 4, cMid);
    px(ctx, x + 7, y + 1, 6, 3, cLit);
    px(ctx, x + 8, y + 0, 4, 2, cRim);
    px(ctx, x + 9, y - 1, 2, 1, '#6ec3d9');
  }

  /**
   * Pixel-art mossy forest rock boulder (20x20 art pixels).
   */
  function drawPixelRock(ctx, x, y, variant) {
    // Ground shadow
    px(ctx, x + 2, y + 15, 16, 4, '#0c1b2f');
    // Outer stone body (lifted contrast!)
    px(ctx, x + 3, y + 6, 14, 10, '#2e4059');
    px(ctx, x + 2, y + 8, 16, 7, '#2e4059');
    px(ctx, x + 5, y + 4, 10, 3, '#3b506e');
    // Mid facet
    px(ctx, x + 4, y + 6, 11, 8, '#526a8c');
    px(ctx, x + 3, y + 9, 13, 5, '#475e7d');
    // Highlighted moonlit top facet
    px(ctx, x + 5, y + 5, 8, 4, '#7691b5');
    px(ctx, x + 6, y + 5, 5, 2, '#9eb8db');
    px(ctx, x + 4, y + 7, 3, 2, '#86a2c7');
    // Crack detail
    px(ctx, x + 10, y + 9, 1, 3, '#253447');
    px(ctx, x + 11, y + 11, 2, 1, '#253447');
    // Moss cap on rock
    if (variant > 0.3) {
      px(ctx, x + 4, y + 6, 5, 2, '#357066');
      px(ctx, x + 5, y + 5, 3, 1, '#4c9987');
      px(ctx, x + 12, y + 12, 3, 2, '#357066');
    }
    // Dark bottom edge
    px(ctx, x + 3, y + 15, 14, 1, '#1d2b3d');
  }

  /**
   * Pixel-art split-rail wooden fence with automatic horizontal/vertical joining.
   */
  function drawPixelFence(ctx, grid, c, r, x, y) {
    const left = c > 0 && grid[r][c - 1] === 'F';
    const right = c < C.COLS - 1 && grid[r][c + 1] === 'F';
    const up = r > 0 && grid[r - 1][c] === 'F';
    const down = r < C.ROWS - 1 && grid[r + 1][c] === 'F';

    // Shadow on ground
    px(ctx, x + 1, y + 15, 18, 3, 'rgba(6, 12, 24, 0.55)');

    // Horizontal rails (warmer, brighter wood!)
    if (left || (!up && !down)) {
      px(ctx, x, y + 6, 10, 3, '#734d33');
      px(ctx, x, y + 6, 10, 1, '#a6744e');
      px(ctx, x, y + 12, 10, 3, '#63412b');
      px(ctx, x, y + 12, 10, 1, '#946644');
    }
    if (right || (!up && !down)) {
      px(ctx, x + 10, y + 6, 10, 3, '#734d33');
      px(ctx, x + 10, y + 6, 10, 1, '#a6744e');
      px(ctx, x + 10, y + 12, 10, 3, '#63412b');
      px(ctx, x + 10, y + 12, 10, 1, '#946644');
    }

    // Vertical rails
    if (up) {
      px(ctx, x + 8, y, 4, 10, '#734d33');
      px(ctx, x + 9, y, 1, 10, '#a6744e');
    }
    if (down) {
      px(ctx, x + 8, y + 10, 4, 10, '#63412b');
      px(ctx, x + 9, y + 10, 1, 10, '#946644');
    }

    // Central sturdy wooden post
    px(ctx, x + 7, y + 3, 6, 14, '#4a3021');
    px(ctx, x + 8, y + 3, 4, 13, '#85593b');
    px(ctx, x + 8, y + 3, 2, 12, '#ad7851');
    // Post top cap
    px(ctx, x + 7, y + 2, 6, 2, '#c79263');
    px(ctx, x + 7, y + 2, 3, 1, '#e3b07f');
    // Small iron nail dots
    px(ctx, x + 9, y + 7, 1, 1, '#262b36');
    px(ctx, x + 9, y + 13, 1, 1, '#262b36');
  }

  /**
   * Builds crisp 480x280 native pixel-art backdrop for the entire forest & central clearing.
   */
  function buildBackdropCanvas(grid, gateDef, campfireDef) {
    const canvas = document.createElement('canvas');
    canvas.width = C.COLS * PT;  // 480
    canvas.height = C.ROWS * PT; // 280
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const cfCol = campfireDef.col;
    const cfRow = campfireDef.row;

    // Pass 1: Night forest grass, dirt paths & warm central campsite clearing
    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        const x = c * PT;
        const y = r * PT;
        const h = hash2D(c, r);
        const distToFire = Math.hypot(c + 0.5 - cfCol, r + 0.5 - cfRow);

        const isDirt = ch === ',' || distToFire < 2.25;

        if (isDirt) {
          // Warm earthy campsite soil / brighter woodland footpath
          const base = distToFire < 1.9 ? '#543e34' : '#3a3a4a';
          px(ctx, x, y, PT, PT, base);
          // Stippled pixel soil texture
          for (let i = 0; i < 8; i++) {
            const ph = hash2D(c * 13 + i, r * 17 + i);
            const sx = x + Math.floor(ph * (PT - 2));
            const sy = y + Math.floor(hash2D(c * 5 + i, r * 29 + i) * (PT - 2));
            const col = distToFire < 2.0
              ? (i % 2 === 0 ? '#694e40' : '#45332b')
              : (i % 2 === 0 ? '#49495e' : '#303140');
            px(ctx, sx, sy, 2, 1, col);
          }
          // Subtle pebbles on trail
          if (h > 0.62) {
            px(ctx, x + 5 + Math.floor(h * 8), y + 6 + Math.floor((1 - h) * 14), 2, 2, '#6f7e99');
          }
        } else {
          // Bright crisp moonlit blue-teal night forest grass
          const turf = h > 0.65 ? '#1c3b57' : (h > 0.3 ? '#18344e' : '#142d45');
          px(ctx, x, y, PT, PT, turf);
          // Soft mottled moss patches
          for (let i = 0; i < 4; i++) {
            const mh = hash2D(c * 7 + i, r * 11 + i);
            const mx = x + Math.floor(mh * (PT - 4));
            const my = y + Math.floor(hash2D(c * 19 + i, r * 3 + i) * (PT - 4));
            px(ctx, mx, my, 4, 2, i % 2 === 0 ? '#224766' : '#12283d');
          }
          // Tiny night wildflowers / clover specks
          if (h > 0.88 && ch === '.') {
            px(ctx, x + 6, y + 8, 1, 1, '#79a8d9');
            px(ctx, x + 13, y + 12, 1, 1, '#a9d0f5');
          } else if (h < 0.08 && ch === '.') {
            // Glowing tiny forest mushrooms tucked near edge
            px(ctx, x + 4, y + 13, 2, 1, '#68e2d8');
            px(ctx, x + 4, y + 14, 1, 1, '#d8e8ea');
            px(ctx, x + 7, y + 14, 2, 1, '#4fb8c2');
          }
        }

        // Subtle pixel grass-edge overhang where dirt meets grass
        if (isDirt) {
          if (r > 0 && grid[r - 1][c] === '.') {
            for (let gx = 1; gx < PT - 1; gx += 4) {
              px(ctx, x + gx, y, 2, 1, '#1d3e59');
            }
          }
          if (r < C.ROWS - 1 && grid[r + 1][c] === '.') {
            for (let gx = 2; gx < PT - 1; gx += 4) {
              px(ctx, x + gx, y + PT - 1, 2, 1, '#1d3e59');
            }
          }
        }
      }
    }

    // Pass 2: Tiny pixel stars peeking softly along the very top dark-blue sky edge
    for (let s = 0; s < 14; s++) {
      const sh = hash2D(s * 31, 91);
      const sx = Math.floor(sh * (C.COLS * PT));
      const sy = Math.floor(hash2D(s * 17, 43) * 14);
      px(ctx, sx, sy, 1, 1, s % 3 === 0 ? '#dbeaff' : '#7ba4de');
    }

    // Pass 3: Soft campfire scorch ring right at the center dirt clearing
    const cx = Math.floor(cfCol * PT + PT * 0.5);
    const cy = Math.floor(cfRow * PT + PT * 0.5);
    px(ctx, cx - 16, cy - 11, 32, 22, '#47332b');
    px(ctx, cx - 13, cy - 9, 26, 18, '#5c4034');
    px(ctx, cx - 10, cy - 7, 20, 14, '#734f3d');

    // Pass 4: Trees, Rocks & Wooden Fences (drawn row-by-row for clean depth overlap!)
    for (let r = 0; r < C.ROWS; r++) {
      for (let c = 0; c < C.COLS; c++) {
        const ch = grid[r][c];
        const x = c * PT;
        const y = r * PT;
        const h = hash2D(c + 11, r + 29);

        if (ch === 'T') {
          drawPixelTree(ctx, x, y, h);
        } else if (ch === 'R') {
          drawPixelRock(ctx, x, y, h);
        } else if (ch === 'F') {
          drawPixelFence(ctx, grid, c, r, x, y);
        }
      }
    }

    // Pass 5: Timber Forest Archway (Dawn Gate frame at north border)
    const archX = gateDef.col * PT - 4;
    const archW = gateDef.wTiles * PT + 8;
    // Left & right thick log posts
    px(ctx, archX, 0, 7, PT + 2, '#3b2518');
    px(ctx, archX + 1, 0, 5, PT + 1, '#6a442b');
    px(ctx, archX + 2, 0, 2, PT, '#8e5d3a');

    px(ctx, archX + archW - 7, 0, 7, PT + 2, '#3b2518');
    px(ctx, archX + archW - 6, 0, 5, PT + 1, '#6a442b');
    px(ctx, archX + archW - 5, 0, 2, PT, '#8e5d3a');

    // Overhead timber crossbeam
    px(ctx, archX - 2, 2, archW + 4, 6, '#342014');
    px(ctx, archX - 1, 3, archW + 2, 4, '#734a2e');
    px(ctx, archX, 3, archW, 1, '#9b6c48');

    // Hanging unlit gate lanterns (glow once Dawn Gate opens!)
    px(ctx, archX + 8, 8, 3, 4, '#4b5b73');
    px(ctx, archX + archW - 11, 8, 3, 4, '#4b5b73');

    return canvas;
  }

  /**
   * Generates animated grass tuft positions so blades sway subtly in the breeze.
   */
  function buildGrassTufts(grid) {
    const tufts = [];
    for (let r = 1; r < C.ROWS - 1; r++) {
      for (let c = 1; c < C.COLS - 1; c++) {
        if (grid[r][c] !== '.') continue;
        const h = hash2D(c * 23, r * 37);
        if (h > 0.42) {
          tufts.push({
            x: c * TS + 8 + hash2D(c, r * 7) * 24,
            y: r * TS + 10 + hash2D(c * 9, r) * 20,
            phase: h * Math.PI * 2,
            tall: h > 0.72
          });
        }
      }
    }
    return tufts;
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
        if (ch === 'T' || ch === 'R' || ch === 'F') {
          const rect = { x: c * TS, y: r * TS, w: TS, h: TS, kind: ch };
          walls.push(rect);
          // Trees & rocks cast dramatic crisp shadows; wooden fences let warm light spill through!
          if (ch === 'T' || ch === 'R') {
            occluders.push(rect);
          }
        }
      }
    }

    const campfire = {
      x: def.campfire.col * TS + TS * 0.5,
      y: def.campfire.row * TS + TS * 0.5,
      radius: 17,
      safeRadius: 122,
      maxHp: 100,
      hp: 100,
      maxFuel: 100,
      fuel: 100,
      burnRate: (def.campBurnRate || 1.05) + cycle * 0.12,
      damageFlash: 0,
      stokeFlash: 0
    };
    // Campfire stone ring keeps entities from walking straight into the flames.
    walls.push({
      x: campfire.x - 16,
      y: campfire.y - 14,
      w: 32,
      h: 28,
      kind: 'CF'
    });

    const props = (def.props || []).map((p) => {
      const pxPos = p.col * TS + TS * 0.5;
      const pyPos = p.row * TS + TS * 0.5;
      if (p.type === 'tent') {
        walls.push({ x: pxPos - 20, y: pyPos - 14, w: 40, h: 26, kind: 'PROP' });
      } else if (p.type === 'woodpile') {
        walls.push({ x: pxPos - 14, y: pyPos - 9, w: 28, h: 18, kind: 'PROP' });
      } else if (p.type === 'crate') {
        walls.push({ x: pxPos - 10, y: pyPos - 10, w: 20, h: 20, kind: 'PROP' });
      }
      return { type: p.type, x: pxPos, y: pyPos };
    });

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
      interactRadius: 44,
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
      respawnTimer: 0,
      seed: i * 2.41 + 0.5
    }));

    const enemies = def.enemies.map((e, i) => ({
      type: e.type,
      approach: e.approach || 'N',
      initialDelay: e.initialDelay !== undefined ? e.initialDelay : 4 + i * 2.5,
      speedScale: 1 + cycle * 0.1,
      waypoints: e.waypoints.map((wp) => ({
        x: wp.col * TS + TS * 0.5,
        y: wp.row * TS + TS * 0.5
      })),
      seed: i * 1.9 + 0.3
    }));

    const hazards = (def.hazards || []).map((h, i) => ({
      type: h.type || 'briar',
      x: h.col * TS + TS * 0.5,
      y: h.row * TS + TS * 0.5,
      radius: h.radius || 18,
      seed: i * 2.1 + 0.4
    }));

    const tutorialSpawns = (def.tutorialSpawns || []).map((s) => ({
      type: s.type,
      approach: s.approach,
      x: s.col * TS + TS * 0.5,
      y: s.row * TS + TS * 0.5,
      speedScale: s.speedScale || 0.85
    }));

    const wavePairs = (def.wavePairs || []).map((wp) => ({
      label: wp.label,
      targets: wp.targets.map((t) => ({
        type: t.type,
        approach: t.approach,
        x: t.col * TS + TS * 0.5,
        y: t.row * TS + TS * 0.5,
        speedScale: t.speedScale || 1.0
      }))
    }));

    const movingHazards = (def.movingHazards || []).map((mh, i) => {
      const pts = mh.points.map((pt) => ({
        x: pt.col * TS + TS * 0.5,
        y: pt.row * TS + TS * 0.5
      }));
      return {
        type: mh.type || 'orb',
        x: pts[0].x,
        y: pts[0].y,
        radius: mh.radius || 13,
        speed: mh.speed || 74,
        points: pts,
        targetIndex: 1 % pts.length,
        hitCooldown: 0,
        seed: i * 1.9 + 0.7
      };
    });

    const emergencyLanterns = (def.emergencyLanterns || []).map((l, i) => ({
      id: `el_${nightIndex}_${i}`,
      x: l.col * TS + TS * 0.5,
      y: l.row * TS + TS * 0.5,
      radius: 10,
      lit: false,
      timer: 0,
      duration: 24,
      seed: i * 2.17 + 0.5
    }));

    const tripleWaves = (def.tripleWaves || []).map((tw) => ({
      label: tw.label,
      targets: tw.targets.map((t) => ({
        type: t.type,
        approach: t.approach,
        x: t.col * TS + TS * 0.5,
        y: t.row * TS + TS * 0.5,
        speedScale: t.speedScale || 1.06
      }))
    }));

    const defencePoints = (def.defencePoints || []).map((d, i) => ({
      id: d.id || `def_${nightIndex}_${i}`,
      label: d.label || 'N',
      x: d.col * TS + TS * 0.5,
      y: d.row * TS + TS * 0.5,
      maxHp: 100,
      hp: 100,
      damageFlash: 0,
      repairFlash: 0,
      hitCooldown: 0,
      seed: i * 1.7 + 0.3
    }));

    const movingObstacles = (def.movingObstacles || []).map((mo, i) => {
      const pts = mo.points.map((pt) => ({
        x: pt.col * TS + TS * 0.5,
        y: pt.row * TS + TS * 0.5
      }));
      return {
        x: pts[0].x,
        y: pts[0].y,
        w: mo.w || 24,
        h: mo.h || 44,
        speed: mo.speed || 68,
        points: pts,
        targetIndex: 1 % pts.length,
        seed: i * 1.5
      };
    });

    const sunriseWaves = (def.sunriseWaves || []).map((sw) => ({
      phase: sw.phase || 1,
      label: sw.label,
      targets: sw.targets.map((t) => ({
        type: t.type,
        approach: t.approach,
        x: t.col * TS + TS * 0.5,
        y: t.row * TS + TS * 0.5,
        speedScale: t.speedScale || 1.0
      }))
    }));

    const backdropCanvas = buildBackdropCanvas(grid, def.gate, def.campfire);
    const grassTufts = buildGrassTufts(grid);

    return {
      nightNumber: nightIndex,
      roman: toRoman(nightIndex),
      name: cycle > 0 ? `${def.name} · Cycle ${cycle + 1}` : def.name,
      parSeconds: def.parSeconds,
      survivalSeconds: def.survivalSeconds || 90,
      tutorialMode: cycle === 0 && Boolean(def.tutorialMode),
      doubleTroubleMode: Boolean(def.doubleTroubleMode),
      fogLevelMode: Boolean(def.fogLevelMode),
      stormLevelMode: Boolean(def.stormLevelMode),
      sunriseMode: Boolean(def.sunriseMode),
      heavyRain: Boolean(def.heavyRain),
      windEnabled: Boolean(def.windEnabled),
      unstableFire: Boolean(def.unstableFire),
      thickFog: Boolean(def.thickFog),
      visibilityScale: def.visibilityScale || 1.0,
      flashlightHalfCone: def.flashlightHalfCone || 0.56,
      resourceRespawnScale: def.resourceRespawnScale || 1.0,
      maxActiveTargets: def.maxActiveTargets || 0,
      tutorialSpawns,
      wavePairs,
      tripleWaves,
      sunriseWaves,
      emergencyLanterns,
      defencePoints,
      movingObstacles,
      movingHazards,
      cycle,
      grid,
      walls,
      occluders,
      playerSpawn,
      gate,
      campfire,
      props,
      braziers,
      resources,
      enemies,
      hazards,
      grassTufts,
      backdropCanvas
    };
  }

  NW.Levels = {
    TOTAL_CAMPAIGN_NIGHTS: LEVEL_DEFS.length,
    PIXEL_TILE: PT,
    loadLevel,
    toRoman
  };
})(window.NightWatch = window.NightWatch || {});
