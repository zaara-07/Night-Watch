(function (NW) {
  'use strict';

  const C = NW.Collision;
  const BEST_SCORE_KEY = 'nightwatch_best_score_v1';
  const PROGRESS_KEY = 'nightwatch_progress_v1';
  const SETTINGS_KEY = 'nightwatch_settings_v1';

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { screenShake: true, showHints: true };
      const parsed = JSON.parse(raw);
      return {
        screenShake: parsed.screenShake !== false,
        showHints: parsed.showHints !== false
      };
    } catch (_e) {
      return { screenShake: true, showHints: true };
    }
  }

  function saveSettings(s) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch (_e) {
      // Ignore storage errors.
    }
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (!raw) return { unlockedUpTo: 1, completed: [], levelBest: {}, levelRatings: {} };
      const parsed = JSON.parse(raw);
      return {
        unlockedUpTo: Math.max(1, Math.min(NW.Levels.TOTAL_CAMPAIGN_NIGHTS, parseInt(parsed.unlockedUpTo, 10) || 1)),
        completed: Array.isArray(parsed.completed) ? parsed.completed : [],
        levelBest: parsed.levelBest && typeof parsed.levelBest === 'object' ? parsed.levelBest : {},
        levelRatings: parsed.levelRatings && typeof parsed.levelRatings === 'object' ? parsed.levelRatings : {}
      };
    } catch (_e) {
      return { unlockedUpTo: 1, completed: [], levelBest: {}, levelRatings: {} };
    }
  }

  function saveProgress(prog) {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(prog));
    } catch (_e) {
      // Ignore storage errors in restricted contexts.
    }
  }

  // Crisp native pixel-art resolution (24x14 tiles @ 20x20 art pixels = 480x280, scaled 2x!)
  const PIX_W = C.WORLD_W / 2;
  const PIX_H = C.WORLD_H / 2;

  function loadBestScore() {
    try {
      return parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10) || 0;
    } catch (_e) {
      return 0;
    }
  }

  function saveBestScore(score) {
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(score));
    } catch (_e) {
      // Ignore storage errors in restricted contexts.
    }
  }

  function init() {
    const canvas = document.getElementById('gameCanvas');
    const stage = document.getElementById('stage');
    const ctx = canvas.getContext('2d');
    const lighting = NW.Lighting.createLightingEngine();

    // Offscreen native 480x280 pixel-art render target
    const pixelCanvas = document.createElement('canvas');
    pixelCanvas.width = PIX_W;
    pixelCanvas.height = PIX_H;
    const pctx = pixelCanvas.getContext('2d');
    pctx.imageSmoothingEnabled = false;

    let mode = 'title'; // title | playing | paused | levelComplete | victory | gameOver
    let currentNight = 1;
    let level = null;
    let player = null;
    let enemies = [];
    let flares = [];
    let particles = [];
    let smoke = [];
    let mist = [];
    let floatingTexts = [];
    let fireflies = [];

    let lastCampAlertTime = -10;
    let campAutoRefilling = false;
    let inventory = { wood: 0, fuel: 0, repair: 0 };
    let nightStartInventory = { wood: 0, fuel: 0, repair: 0 };
    let nearbyResource = null;
    let nearbyLantern = null;
    let nearbyDefence = null;
    let rainDrops = [];
    let rainSplashes = [];
    let wind = { x: 0.35, targetX: 0.65, timer: 5.0 };
    let lightning = { flash: 0, timer: 11.0 };
    let tutorial = { step: 1, aimed: false, banished: 0, collected: 0, usedAtCamp: false, spawnIndex: 0, nextSpawnTimer: 0 };
    let doubleWave = { index: 0, nextTimer: 0 };
    let tripleWave = { index: 0, nextTimer: 0 };
    let sunriseState = { phase: 1, waveIndex: 0, nextTimer: 0 };
    let nightStats = { survivalPts: 0, resourcePts: 0, defencePts: 0, campHitsTaken: 0, playerHitsTaken: 0, banished: 0, survivalTickAccum: 0 };
    let score = 0;
    let nightStartScore = 0;
    let bestScore = loadBestScore();
    let progress = loadProgress();
    let settings = loadSettings();
    let prevModeBeforeSelect = 'title';
    let elapsedNight = 0;
    let totalTime = 0;
    let footstepTimer = 0;
    let shakeTime = 0;
    let shakeIntensity = 0;
    let fadeAlpha = 0.9;
    let screenFlash = { alpha: 0, color: '#ffe59c' };
    let lastFrameTime = performance.now();

    const input = {
      up: false,
      down: false,
      left: false,
      right: false,
      sprint: false,
      defend: false,
      pointerActive: false,
      pointerX: C.WORLD_W * 0.5,
      pointerY: C.WORLD_H * 0.5
    };

    const ui = NW.UI.createUI({
      onStart: startNewGame,
      onOpenLevelSelect: openLevelSelect,
      onCloseLevelSelect: closeLevelSelect,
      onOpenInstructions: () => {
        prevModeBeforeSelect = mode === 'paused' ? 'paused' : 'title';
        mode = 'instructions';
        ui.setMode('instructions');
      },
      onOpenSettings: () => {
        prevModeBeforeSelect = mode === 'paused' ? 'paused' : 'title';
        ui.syncSettings(settings);
        mode = 'settings';
        ui.setMode('settings');
      },
      onCloseSubMenu: closeLevelSelect,
      onToggleSetting: (key) => {
        if (key in settings) {
          settings[key] = !settings[key];
          saveSettings(settings);
          ui.syncSettings(settings);
          if (!settings.showHints) ui.updateTutorial(null);
          else syncHUD();
        }
      },
      onSelectLevel: (nightNum) => {
        if (nightNum <= progress.unlockedUpTo) {
          score = 0;
          nightStartScore = 0;
          inventory = { wood: 0, fuel: 0, repair: 0 };
          nightStartInventory = { wood: 0, fuel: 0, repair: 0 };
          startNight(nightNum, false);
        }
      },
      onResetProgress: () => {
        progress = { unlockedUpTo: 1, completed: [], levelBest: {}, levelRatings: {} };
        saveProgress(progress);
        ui.renderLevelSelect(progress);
        syncHUD();
        ui.showToast('PROGRESS RESET', 1800);
      },
      onResume: () => setPaused(false),
      onRestartLevel: () => startNight(currentNight, true),
      onReturnTitle: returnToTitle,
      onNextNight: () => startNight(currentNight + 1, false),
      onTogglePause: togglePause,
      onFlare: triggerFlare,
      onUseResource: (type) => useResourceAtCamp(type),
      onTouchInput(key, active) {
        if (key in input) input[key] = active;
      }
    });

    function spawnAmbientFX() {
      fireflies = [];
      for (let i = 0; i < 24; i++) {
        fireflies.push({
          x: 60 + Math.random() * (C.WORLD_W - 120),
          y: 60 + Math.random() * (C.WORLD_H - 120),
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14,
          phase: Math.random() * Math.PI * 2,
          cool: Math.random() > 0.65
        });
      }
      mist = [];
      const mistCount = level && level.thickFog ? 26 : 8;
      for (let i = 0; i < mistCount; i++) {
        mist.push({
          x: Math.random() * PIX_W,
          y: 18 + Math.random() * (PIX_H - 36),
          w: level && level.thickFog ? (42 + Math.floor(Math.random() * 54)) : (26 + Math.floor(Math.random() * 24)),
          h: level && level.thickFog ? (10 + Math.floor(Math.random() * 12)) : (5 + Math.floor(Math.random() * 4)),
          vx: (level && level.thickFog ? 7 : 3) + Math.random() * (level && level.thickFog ? 11 : 4),
          alpha: (level && level.thickFog ? 0.14 : 0.04) + Math.random() * (level && level.thickFog ? 0.13 : 0.04),
          phase: Math.random() * Math.PI * 2
        });
      }
      rainDrops = [];
      rainSplashes = [];
      if (level && level.heavyRain) {
        for (let i = 0; i < 95; i++) {
          rainDrops.push({
            x: Math.random() * PIX_W,
            y: Math.random() * PIX_H,
            len: 5 + Math.floor(Math.random() * 5),
            speed: 170 + Math.random() * 90
          });
        }
      }
    }

    function addParticles(x, y, count, color, speedMin, speedMax, lifeMin, lifeMax) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speedMin + Math.random() * (speedMax - speedMin);
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          color,
          size: Math.random() > 0.55 ? 2 : 1,
          age: 0,
          life: lifeMin + Math.random() * (lifeMax - lifeMin)
        });
      }
    }

    function addFloatingText(x, y, text, color) {
      floatingTexts.push({
        x,
        y,
        text,
        color: color || '#ffe294',
        age: 0,
        life: 1.05
      });
    }

    function triggerFlash(color, alpha) {
      screenFlash.color = color || '#ffe59c';
      screenFlash.alpha = Math.max(screenFlash.alpha, alpha || 0.22);
    }

    function shake(intensity, duration) {
      if (!settings.screenShake) return;
      shakeIntensity = Math.max(shakeIntensity, intensity);
      shakeTime = Math.max(shakeTime, duration);
    }

    // ---- Permanent Crisp HiDPI + Integer Pixel Canvas Sizing ----
    function resizeCanvas() {
      const rect = stage.getBoundingClientRect();
      // Account for 2px canvas border on each side (content-box) plus breathing margin
      const borderPx = 4;
      const pad = (window.innerWidth <= 780 ? 10 : 20) + borderPx;
      const availW = Math.max(240, rect.width - pad);
      const availH = Math.max(180, rect.height - pad);
      const aspect = C.WORLD_W / C.WORLD_H;

      // Prefer exact integer multiples of the 480x280 pixel-art buffer for square pixels
      const maxIntScale = Math.floor(Math.min(availW / PIX_W, availH / PIX_H));
      let snapW;
      let snapH;
      if (maxIntScale >= 2 && (maxIntScale * PIX_W >= availW * 0.72 || maxIntScale * PIX_H >= availH * 0.72)) {
        snapW = maxIntScale * PIX_W;
        snapH = maxIntScale * PIX_H;
      } else {
        let cssW = availW;
        let cssH = cssW / aspect;
        if (cssH > availH) {
          cssH = availH;
          cssW = cssH * aspect;
        }
        snapW = Math.max(240, Math.floor(cssW / 2) * 2);
        snapH = Math.max(140, Math.floor(cssH / 2) * 2);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const backingW = Math.round(snapW * dpr);
      const backingH = Math.round(snapH * dpr);

      canvas.style.width = `${snapW}px`;
      canvas.style.height = `${snapH}px`;
      // Exact 1:1 physical pixel backing eliminates ALL browser bitmap rescaling blur on text & sprites!
      if (canvas.width !== backingW || canvas.height !== backingH) {
        canvas.width = backingW;
        canvas.height = backingH;
      }
      ctx.setTransform(backingW / C.WORLD_W, 0, 0, backingH / C.WORLD_H, 0, 0);
      ctx.imageSmoothingEnabled = false;
    }

    function screenToWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: C.WORLD_W * 0.5, y: C.WORLD_H * 0.5 };
      return {
        x: C.clamp(((clientX - rect.left) / rect.width) * C.WORLD_W, 0, C.WORLD_W),
        y: C.clamp(((clientY - rect.top) / rect.height) * C.WORLD_H, 0, C.WORLD_H)
      };
    }

    // ---- State Transitions ----
    function loadNightState(nightNum, keepScore) {
      currentNight = nightNum;
      level = NW.Levels.loadLevel(nightNum);
      player = NW.Player.createPlayer(level.playerSpawn);
      player.lanternHalfCone = level.flashlightHalfCone || 0.56;
      enemies = level.enemies.map((def) => NW.Enemies.createEnemy(def));
      flares = [];
      particles = [];
      smoke = [];
      floatingTexts = [];
      elapsedNight = 0;
      lastCampAlertTime = -10;
      campAutoRefilling = false;
      nearbyResource = null;
      nearbyLantern = null;
      nearbyDefence = null;
      wind = { x: 0.35, targetX: 0.65, timer: 5.0 };
      lightning = { flash: 0, timer: 11.0 };
      tutorial = { step: 1, aimed: false, banished: 0, collected: 0, usedAtCamp: false, spawnIndex: 0, nextSpawnTimer: 0 };
      doubleWave = { index: 0, nextTimer: 0 };
      tripleWave = { index: 0, nextTimer: 0 };
      sunriseState = { phase: 1, waveIndex: 0, nextTimer: 0 };
      nightStats = { survivalPts: 0, resourcePts: 0, defencePts: 0, campHitsTaken: 0, playerHitsTaken: 0, banished: 0, survivalTickAccum: 0 };
      if (!keepScore) {
        score = 0;
        inventory = { wood: 0, fuel: 0, repair: 0 };
      }
      spawnAmbientFX();
      syncHUD();
    }

    function startNewGame() {
      score = 0;
      nightStartScore = 0;
      inventory = { wood: 0, fuel: 0, repair: 0 };
      nightStartInventory = { wood: 0, fuel: 0, repair: 0 };
      startNight(1, false);
    }

    function startNight(nightNum, isRetry) {
      if (isRetry) {
        score = nightStartScore;
        inventory = { ...nightStartInventory };
      } else {
        nightStartScore = score;
        nightStartInventory = { ...inventory };
      }
      loadNightState(nightNum, true);
      fadeAlpha = 0.95;
      mode = 'playing';
      ui.setMode('playing');
      ui.showToast(`NIGHT ${level.roman} — ${level.name.toUpperCase()}`, 2400);
      canvas.focus({ preventScroll: true });
      syncHUD();
    }

    function clearMovementInputs() {
      input.up = false;
      input.down = false;
      input.left = false;
      input.right = false;
      input.sprint = false;
      input.defend = false;
    }

    function returnToTitle() {
      clearMovementInputs();
      loadNightState(1, false);
      mode = 'title';
      ui.setMode('title');
      syncHUD();
    }

    function openLevelSelect() {
      if (mode !== 'levelSelect' && mode !== 'instructions' && mode !== 'settings') {
        prevModeBeforeSelect = mode;
      }
      ui.renderLevelSelect(progress);
      mode = 'levelSelect';
      ui.setMode('levelSelect');
    }

    function closeLevelSelect() {
      const validReturnModes = ['title', 'paused', 'levelComplete', 'victory', 'gameOver'];
      const target = validReturnModes.includes(prevModeBeforeSelect) ? prevModeBeforeSelect : 'title';
      mode = target;
      ui.setMode(target);
      if (target === 'title') syncHUD();
    }

    function setPaused(paused) {
      if (paused && mode === 'playing') {
        clearMovementInputs();
        mode = 'paused';
        ui.setMode('paused');
      } else if (!paused && mode === 'paused') {
        mode = 'playing';
        ui.setMode('playing');
        canvas.focus({ preventScroll: true });
      }
    }

    function togglePause() {
      if (mode === 'playing') setPaused(true);
      else if (mode === 'paused') setPaused(false);
    }

    function triggerFlare() {
      if (mode !== 'playing' || !player) return;
      if (player.flares <= 0 || player.flareCooldown > 0) return;

      player.flares--;
      player.flareCooldown = 0.65;
      flares.push({
        x: player.x,
        y: player.y,
        radius: 18,
        maxRadius: 270,
        age: 0,
        duration: 1.05
      });

      let stunnedCount = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const d = C.dist(player.x, player.y, e.x, e.y);
        if (d < 235) {
          e.stunTimer = e.type === 'warden' ? 2.6 : 4.2;
          const dx = e.x - player.x;
          const dy = e.y - player.y;
          const nd = Math.hypot(dx, dy) || 1;
          e.vx = (dx / nd) * 190;
          e.vy = (dy / nd) * 190;
          stunnedCount++;
        }
      }

      addParticles(player.x, player.y, 28, '#ffe59c', 65, 220, 0.35, 0.85);
      triggerFlash('#fff0b3', 0.24);
      addFloatingText(
        player.x,
        player.y - 18,
        stunnedCount > 0 ? `FLARE! ${stunnedCount} STUNNED` : 'FLARE!',
        '#ffe59c'
      );
      shake(6, 0.25);
      ui.sound.play('flare');
      syncHUD();
    }

    function getDawnProgress() {
      const counts = NW.Resources.getCounts(level.braziers, level.resources);
      const totalTasks = counts.totalBraziers + counts.totalKeys;
      if (totalTasks <= 0) return 0;
      return C.clamp((counts.litBraziers + counts.keysCollected) / totalTasks, 0, 1);
    }

    function syncHUD() {
      if (!level || !player) return;
      const counts = NW.Resources.getCounts(level.braziers, level.resources);
      const nearCamp = Boolean(
        level.campfire && player && C.dist(player.x, player.y, level.campfire.x, level.campfire.y) <= 80
      );
      const survivalRemaining = level.survivalSeconds > 0 ? Math.max(0, level.survivalSeconds - elapsedNight) : null;
      ui.updateHUD({
        roman: level.roman,
        levelName: level.name,
        clearedCount: progress.completed.filter((n) => n >= 1 && n <= NW.Levels.TOTAL_CAMPAIGN_NIGHTS).length,
        hp: player.hp,
        maxHp: player.maxHp,
        oil: player.oil,
        maxOil: player.maxOil,
        flashlightOn: player.flashlightOn,
        flashlightRecharging: player.flashlightRechargeLock,
        campHp: level.campfire ? level.campfire.hp : 100,
        campMaxHp: level.campfire ? level.campfire.maxHp : 100,
        campFuel: level.campfire ? level.campfire.fuel : 100,
        campMaxFuel: level.campfire ? level.campfire.maxFuel : 100,
        inventory,
        nearCamp,
        flares: player.flares,
        maxFlares: player.maxFlares,
        litBraziers: counts.litBraziers,
        totalBraziers: counts.totalBraziers,
        keysCollected: counts.keysCollected,
        totalKeys: counts.totalKeys,
        survivalRemaining,
        useClockDisplay: Boolean(level.sunriseMode),
        dawnProgress: level.survivalSeconds > 0 ? C.clamp(elapsedNight / level.survivalSeconds, 0, 1) : getDawnProgress(),
        score,
        bestScore
      });

      const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
      if (!settings.showHints) {
        ui.updateTutorial(null);
      } else if (mode === 'playing' && level.tutorialMode) {
        const secsLeft = Math.max(0, Math.ceil(level.survivalSeconds - elapsedNight));
        const mm = Math.floor(secsLeft / 60);
        const ss = String(secsLeft % 60).padStart(2, '0');
        if (tutorial.step === 1) {
          ui.updateTutorial({
            active: true,
            kicker: 'STEP 1 OF 2 · FLASHLIGHT',
            text: isTouch
              ? 'Drag on the screen to aim the flashlight and banish the shadow approaching camp.'
              : 'Move your mouse to aim the flashlight and banish the shadow approaching camp.',
            checks: [
              { label: isTouch ? 'Aim flashlight by touching the screen' : 'Aim flashlight with Mouse', done: tutorial.aimed },
              { label: `Protect camp (${Math.min(1, tutorial.banished)}/1 shadow)`, done: tutorial.banished >= 1 }
            ]
          });
        } else {
          ui.updateTutorial({
            active: true,
            kicker: 'STEP 2 OF 2 · CAMP SUPPLIES',
            text: isTouch
              ? 'Use the D-pad to move, walk up to supplies, and tap them in the bar below near camp.'
              : 'Collect Wood, Fuel, or Repair [E] around the obstacles, then press [E] at the campfire.',
            checks: [
              { label: isTouch ? 'Collect a supply' : 'Collect a supply [E]', done: tutorial.collected >= 1 },
              { label: isTouch ? 'Tap supply at campfire' : 'Use supply at campfire [E]', done: tutorial.usedAtCamp },
              { label: `Survive timer (${mm}:${ss})`, done: secsLeft <= 0 }
            ]
          });
        }
      } else if (mode === 'playing' && level.doubleTroubleMode) {
        const secsLeft = Math.max(0, Math.ceil(level.survivalSeconds - elapsedNight));
        const mm = Math.floor(secsLeft / 60);
        const ss = String(secsLeft % 60).padStart(2, '0');
        const activeDirs = enemies.filter((en) => !en.banished).map((en) => en.approach);
        const dirText = activeDirs.length > 0 ? activeDirs.join(' + ') : 'Next wave soon';
        ui.updateTutorial({
          active: true,
          kicker: 'LEVEL 2 · DOUBLE TROUBLE',
          text: 'Defend two sides at once with your precision beam while dodging moving orbs.',
          checks: [
            { label: `Targets: ${dirText}`, done: activeDirs.length === 0 },
            { label: `Moving hazards: ${(level.movingHazards || []).length} active`, done: false },
            { label: `Survive timer (${mm}:${ss})`, done: secsLeft <= 0 }
          ]
        });
      } else if (mode === 'playing' && level.fogLevelMode) {
        const secsLeft = Math.max(0, Math.ceil(level.survivalSeconds - elapsedNight));
        const mm = Math.floor(secsLeft / 60);
        const ss = String(secsLeft % 60).padStart(2, '0');
        const activeDirs = enemies.filter((en) => !en.banished).map((en) => en.approach);
        const dirText = activeDirs.length > 0 ? activeDirs.join(' + ') : 'Next wave soon';
        const litEl = (level.emergencyLanterns || []).filter((l) => l.lit).length;
        const totEl = (level.emergencyLanterns || []).length;
        ui.updateTutorial({
          active: true,
          kicker: 'LEVEL 3 · FOGBOUND WATCH',
          text: 'Thick fog limits sight! Light Emergency Lanterns [E] with Fuel and repel 3 threats.',
          checks: [
            { label: `Targets: ${dirText}`, done: activeDirs.length === 0 },
            { label: `Lanterns lit: ${litEl}/${totEl}`, done: litEl >= 2 },
            { label: `Survive timer (${mm}:${ss})`, done: secsLeft <= 0 }
          ]
        });
      } else if (mode === 'playing' && level.stormLevelMode) {
        const secsLeft = Math.max(0, Math.ceil(level.survivalSeconds - elapsedNight));
        const mm = Math.floor(secsLeft / 60);
        const ss = String(secsLeft % 60).padStart(2, '0');
        const activeDirs = enemies.filter((en) => !en.banished).map((en) => en.approach);
        const dirText = activeDirs.length > 0 ? activeDirs.join(' + ') : 'Next wave soon';
        const intactDef = (level.defencePoints || []).filter((d) => d.hp >= d.maxHp * 0.35).length;
        const totDef = (level.defencePoints || []).length;
        const windArrow = wind.x > 0.25 ? '→ EAST' : (wind.x < -0.25 ? '← WEST' : 'CALM');
        ui.updateTutorial({
          active: true,
          kicker: 'LEVEL 4 · STORMBOUND WATCH',
          text: `Heavy storm! Wind ${windArrow}. Repair barricades [E] & dodge rolling logs.`,
          checks: [
            { label: `Targets: ${dirText}`, done: activeDirs.length === 0 },
            { label: `Defences intact: ${intactDef}/${totDef}`, done: intactDef === totDef },
            { label: `Survive timer (${mm}:${ss})`, done: secsLeft <= 0 }
          ]
        });
      } else if (mode === 'playing' && level.sunriseMode) {
        const secsLeft = Math.max(0, Math.ceil(level.survivalSeconds - elapsedNight));
        const mm = Math.floor(secsLeft / 60);
        const ss = String(secsLeft % 60).padStart(2, '0');
        const activeDirs = enemies.filter((en) => !en.banished).map((en) => en.approach);
        const dirText = activeDirs.length > 0 ? activeDirs.join(' + ') : 'Wave incoming';
        const intactDef = (level.defencePoints || []).filter((d) => d.hp >= d.maxHp * 0.35).length;
        const totDef = (level.defencePoints || []).length;
        ui.updateTutorial({
          active: true,
          kicker: `FINAL NIGHT · UNTIL SUNRISE (P${sunriseState.phase}/3)`,
          text: 'All threats converge! Manage limited supplies & hold the camp until 6:00 AM.',
          checks: [
            { label: `Targets (${activeDirs.length}): ${dirText}`, done: activeDirs.length === 0 },
            { label: `Defences: ${intactDef}/${totDef} intact`, done: intactDef === totDef },
            { label: `Sunrise in ${mm}:${ss}`, done: secsLeft <= 0 }
          ]
        });
      } else {
        ui.updateTutorial(null);
      }
    }

    function addPoints(pts, category) {
      score += pts;
      if (category === 'survival') nightStats.survivalPts += pts;
      else if (category === 'resource') nightStats.resourcePts += pts;
      else if (category === 'defence') nightStats.defencePts += pts;
    }

    function computePerformanceRating(campHpRatio, fuelRatio, hpRatio, campHits, banishedCount) {
      // Weighted 0..100 performance score across all 5 nights
      let ratingScore =
        campHpRatio * 34 +
        fuelRatio * 20 +
        hpRatio * 22 +
        Math.min(14, banishedCount * 2.5) +
        (campHits === 0 ? 15 : Math.max(0, 10 - campHits * 3));
      ratingScore = C.clamp(Math.round(ratingScore), 0, 100);

      if (ratingScore >= 90) return { grade: 'S', label: 'LEGENDARY WATCH', score: ratingScore };
      if (ratingScore >= 76) return { grade: 'A', label: 'STALWART GUARD', score: ratingScore };
      if (ratingScore >= 60) return { grade: 'B', label: 'STEADY WATCH', score: ratingScore };
      if (ratingScore >= 44) return { grade: 'C', label: 'SURVIVOR', score: ratingScore };
      return { grade: 'D', label: 'CLOSE CALL', score: ratingScore };
    }

    function handleNightCleared() {
      const cfHp = level.campfire ? level.campfire.hp : 100;
      const cfFuel = level.campfire ? level.campfire.fuel : 100;
      const campBonus = Math.round(cfHp * 2.5 + cfFuel * 1.5);
      const flawlessBonus = nightStats.campHitsTaken === 0 ? 250 : 0;
      const vitBonus = player.hp * 75 + Math.round(player.oil);
      const totalBonus = campBonus + flawlessBonus + vitBonus;
      score += totalBonus;

      const nightFinalScore = nightStats.survivalPts + nightStats.resourcePts + nightStats.defencePts + totalBonus;
      const rating = computePerformanceRating(
        cfHp / (level.campfire ? level.campfire.maxHp : 100),
        cfFuel / (level.campfire ? level.campfire.maxFuel : 100),
        player.hp / player.maxHp,
        nightStats.campHitsTaken,
        nightStats.banished
      );

      if (score > bestScore) {
        bestScore = score;
        saveBestScore(bestScore);
      }

      // Mark campaign night completed, unlock next, and save best score & rating!
      if (currentNight >= 1 && currentNight <= NW.Levels.TOTAL_CAMPAIGN_NIGHTS) {
        if (!progress.completed.includes(currentNight)) {
          progress.completed.push(currentNight);
        }
        const nextUnlock = Math.min(NW.Levels.TOTAL_CAMPAIGN_NIGHTS, currentNight + 1);
        if (nextUnlock > progress.unlockedUpTo) {
          progress.unlockedUpTo = nextUnlock;
        }
        const prevBest = progress.levelBest[currentNight] || 0;
        if (nightFinalScore > prevBest) {
          progress.levelBest[currentNight] = nightFinalScore;
        }
        const gradeOrder = { D: 1, C: 2, B: 3, A: 4, S: 5 };
        const prevGrade = progress.levelRatings[currentNight];
        if (!prevGrade || (gradeOrder[rating.grade] || 0) >= (gradeOrder[prevGrade] || 0)) {
          progress.levelRatings[currentNight] = rating.grade;
        }
        saveProgress(progress);
      }

      clearMovementInputs();
      ui.sound.play('victory');
      syncHUD();

      const summaryStats = {
        elapsed: elapsedNight,
        oil: player.oil,
        survivalPts: nightStats.survivalPts,
        resourcePts: nightStats.resourcePts,
        defencePts: nightStats.defencePts,
        campBonus,
        flawlessBonus,
        vitBonus,
        nightFinalScore,
        rating,
        nightsCleared: currentNight,
        hp: player.hp,
        maxHp: player.maxHp,
        score,
        bestScore
      };

      if (currentNight >= NW.Levels.TOTAL_CAMPAIGN_NIGHTS && level.cycle === 0) {
        mode = 'victory';
        ui.showVictory(summaryStats);
      } else {
        mode = 'levelComplete';
        ui.showLevelComplete(level, summaryStats);
      }
    }

    function handleGameOver(reason) {
      if (score > bestScore) {
        bestScore = score;
        saveBestScore(bestScore);
      }
      const counts = NW.Resources.getCounts(level.braziers, level.resources);
      clearMovementInputs();
      mode = 'gameOver';
      ui.sound.play('gameOver');
      ui.showGameOver(reason, {
        roman: level.roman,
        elapsed: elapsedNight,
        survivalTarget: level.survivalSeconds || 0,
        campHp: level.campfire ? level.campfire.hp : 0,
        campFuel: level.campfire ? level.campfire.fuel : 0,
        score,
        bestScore
      });
      syncHUD();
    }

    // ---- Ambient & Pixel FX Simulation ----
    function updateAmbient(dt) {
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        f.phase += dt * 2.5;
        f.x += (f.vx + Math.sin(f.phase * 0.7) * 8) * dt;
        f.y += (f.vy + Math.cos(f.phase * 0.6) * 8) * dt;
        if (f.x < 44) f.vx = Math.abs(f.vx);
        if (f.x > C.WORLD_W - 44) f.vx = -Math.abs(f.vx);
        if (f.y < 44) f.vy = Math.abs(f.vy);
        if (f.y > C.WORLD_H - 44) f.vy = -Math.abs(f.vy);
      }

      for (let i = 0; i < mist.length; i++) {
        const m = mist[i];
        m.x += m.vx * dt;
        if (m.x > PIX_W + 10) m.x = -m.w - 10;
      }

      // Roaring central campfire embers & rising smoke puffs (whipped sideways by storm wind!)
      if (level.campfire && level.campfire.fuel > 0.5 && level.campfire.hp > 0) {
        const cf = level.campfire;
        const fuelRatio = C.clamp(cf.fuel / cf.maxFuel, 0, 1);
        const windPushX = level.windEnabled ? wind.x * 55 : 0;
        if (Math.random() < dt * (5 + 12 * fuelRatio)) {
          particles.push({
            x: cf.x + (Math.random() - 0.5) * 18,
            y: cf.y - 6,
            vx: windPushX + (Math.random() - 0.5) * 26,
            vy: -28 - Math.random() * 44,
            color: Math.random() > 0.45 ? '#ffc447' : '#ff7722',
            size: Math.random() > 0.65 ? 2 : 1,
            age: 0,
            life: 0.65 + Math.random() * 0.7
          });
        }
        if (Math.random() < dt * (2.5 + 3.2 * fuelRatio)) {
          smoke.push({
            x: cf.x * 0.5 + (Math.random() - 0.5) * 5,
            y: cf.y * 0.5 - 9,
            vx: (level.windEnabled ? wind.x * 26 : 3) + Math.random() * 4,
            vy: -11 - Math.random() * 7,
            size: 3 + Math.floor(Math.random() * 2),
            age: 0,
            life: 1.5 + Math.random() * 1.1
          });
        }
      }

      // Heavy diagonal rain streaks & pixel splash ripples (Level 4!)
      if (level.heavyRain && rainDrops.length > 0) {
        const rvx = (level.windEnabled ? wind.x : 0.35) * 115;
        for (let i = 0; i < rainDrops.length; i++) {
          const rd = rainDrops[i];
          rd.x += rvx * dt;
          rd.y += rd.speed * dt;
          if (rd.y > PIX_H) {
            if (rainSplashes.length < 28 && Math.random() < 0.32) {
              rainSplashes.push({ x: rd.x, y: Math.random() * (PIX_H - 20) + 10, age: 0, life: 0.22 });
            }
            rd.y = -rd.len - Math.random() * 24;
            rd.x = Math.random() * PIX_W;
          }
          if (rd.x < -10) rd.x += PIX_W + 20;
          if (rd.x > PIX_W + 10) rd.x -= PIX_W + 20;
        }
        for (let i = rainSplashes.length - 1; i >= 0; i--) {
          rainSplashes[i].age += dt;
          if (rainSplashes[i].age >= rainSplashes[i].life) rainSplashes.splice(i, 1);
        }
      }

      // Occasional distant storm lightning flash
      if (level.heavyRain) {
        if (lightning.flash > 0) lightning.flash = Math.max(0, lightning.flash - dt * 3.8);
        lightning.timer -= dt;
        if (lightning.timer <= 0 && mode === 'playing') {
          lightning.flash = 0.42;
          lightning.timer = 13 + Math.random() * 8;
          ui.sound.play('thunder');
        }
      }

      // Embers from lit trail braziers
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        if (b.lit && Math.random() < dt * 9) {
          particles.push({
            x: b.x + (Math.random() - 0.5) * 10,
            y: b.y - 4,
            vx: (Math.random() - 0.5) * 18,
            vy: -22 - Math.random() * 28,
            color: Math.random() > 0.4 ? '#ffbe55' : '#ff7722',
            size: 1,
            age: 0,
            life: 0.55 + Math.random() * 0.55
          });
        }
      }

      for (let i = smoke.length - 1; i >= 0; i--) {
        const s = smoke[i];
        s.age += dt;
        if (s.age >= s.life) {
          smoke.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.age > s.life * 0.5) s.size = Math.min(7, s.size + dt * 2.5);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.28, dt);
        p.vy *= Math.pow(0.35, dt);
      }

      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.age += dt;
        ft.y -= 28 * dt;
        if (ft.age >= ft.life) floatingTexts.splice(i, 1);
      }
    }

    function findNearbyCollectible() {
      if (!level || !player) return null;
      let best = null;
      let bestDist = 48;
      for (let i = 0; i < level.resources.length; i++) {
        const res = level.resources[i];
        if (res.collected || !NW.Resources.isInteractResource(res.type)) continue;
        const d = C.dist(player.x, player.y, res.x, res.y);
        if (d <= bestDist) {
          bestDist = d;
          best = res;
        }
      }
      return best;
    }

    function collectResourceNode(res) {
      if (!res || res.collected) return false;
      res.collected = true;
      const rScale = level && level.resourceRespawnScale ? level.resourceRespawnScale : 1.0;
      res.respawnTimer = Math.round((res.type === 'wood' ? 28 : (res.type === 'fuel' ? 32 : 36)) * rScale);
      addPoints(40, 'resource');
      tutorial.collected++;

      if (res.type === 'wood') {
        inventory.wood++;
        ui.sound.play('wood');
        addParticles(res.x, res.y, 12, '#d9ab7c', 25, 85, 0.25, 0.55);
        addFloatingText(res.x, res.y - 16, '+1 WOOD', '#f0caa0');
      } else if (res.type === 'fuel') {
        inventory.fuel++;
        ui.sound.play('oil');
        addParticles(res.x, res.y, 14, '#ffaa38', 25, 95, 0.25, 0.6);
        addFloatingText(res.x, res.y - 16, '+1 FUEL', '#ffe294');
      } else if (res.type === 'repair') {
        inventory.repair++;
        ui.sound.play('repair');
        addParticles(res.x, res.y, 14, '#7cd1a0', 25, 95, 0.25, 0.6);
        addFloatingText(res.x, res.y - 16, '+1 REPAIR', '#b5f5cc');
      }
      syncHUD();
      return true;
    }

    function useResourceAtCamp(type) {
      if (mode !== 'playing' || !level || !level.campfire || !player) return false;
      const cf = level.campfire;
      if (C.dist(player.x, player.y, cf.x, cf.y) > 84) {
        addFloatingText(player.x, player.y - 18, 'MOVE TO CAMPFIRE', '#ffd58a');
        return false;
      }

      if (type === 'wood') {
        if (inventory.wood <= 0) {
          addFloatingText(player.x, player.y - 18, 'NO WOOD', '#e0a97b');
          return false;
        }
        if (cf.fuel >= cf.maxFuel - 1 && cf.hp >= cf.maxHp - 1) return false;
        inventory.wood--;
        cf.fuel = Math.min(cf.maxFuel, cf.fuel + 22);
        cf.hp = Math.min(cf.maxHp, cf.hp + 4);
        cf.stokeFlash = 0.4;
        addPoints(30, 'defence');
        addParticles(cf.x, cf.y, 18, '#ffb85c', 35, 130, 0.3, 0.75);
        addFloatingText(cf.x, cf.y - 24, '+22 FUEL (WOOD)', '#ffe294');
        ui.sound.play('stoke');
      } else if (type === 'fuel') {
        if (inventory.fuel <= 0) {
          addFloatingText(player.x, player.y - 18, 'NO FUEL', '#ff9b7a');
          return false;
        }
        if (cf.fuel >= cf.maxFuel - 1 && player.oil >= player.maxOil - 1) return false;
        inventory.fuel--;
        cf.fuel = Math.min(cf.maxFuel, cf.fuel + 34);
        player.oil = Math.min(player.maxOil, player.oil + 10);
        cf.stokeFlash = 0.48;
        addPoints(30, 'defence');
        addParticles(cf.x, cf.y, 24, '#ffd478', 45, 150, 0.35, 0.85);
        addFloatingText(cf.x, cf.y - 24, '+34 FUEL', '#ffe294');
        ui.sound.play('stoke');
      } else if (type === 'repair') {
        if (inventory.repair <= 0) {
          addFloatingText(player.x, player.y - 18, 'NO REPAIR KITS', '#9ce0b6');
          return false;
        }
        if (cf.hp >= cf.maxHp - 1) return false;
        inventory.repair--;
        cf.hp = Math.min(cf.maxHp, cf.hp + 28);
        cf.stokeFlash = 0.45;
        addPoints(35, 'defence');
        addParticles(cf.x, cf.y, 20, '#7cd1a0', 35, 130, 0.3, 0.8);
        addFloatingText(cf.x, cf.y - 24, '+28 CAMP HP', '#b5f5cc');
        ui.sound.play('repair');
      } else {
        return false;
      }

      tutorial.usedAtCamp = true;
      syncHUD();
      return true;
    }

    function findNearbyEmergencyLantern() {
      if (!level || !level.emergencyLanterns || !player) return null;
      let best = null;
      let bestDist = 48;
      for (let i = 0; i < level.emergencyLanterns.length; i++) {
        const el = level.emergencyLanterns[i];
        if (el.lit) continue;
        const d = C.dist(player.x, player.y, el.x, el.y);
        if (d <= bestDist) {
          bestDist = d;
          best = el;
        }
      }
      return best;
    }

    function igniteEmergencyLantern(el) {
      if (!el || el.lit) return false;
      // Uses 1 Fuel canister (or 12 flashlight energy as fallback!)
      if (inventory.fuel > 0) {
        inventory.fuel--;
      } else if (player.oil >= 12) {
        player.oil = Math.max(0, player.oil - 12);
      } else {
        addFloatingText(el.x, el.y - 18, 'NEED FUEL!', '#ff9b7a');
        return false;
      }
      el.lit = true;
      el.timer = el.duration;
      addPoints(80, 'defence');
      addParticles(el.x, el.y, 18, '#ffe294', 35, 130, 0.3, 0.75);
      addFloatingText(el.x, el.y - 20, '+80 LANTERN LIT!', '#fff0b3');
      shake(3.5, 0.14);
      ui.sound.play('ignite');
      syncHUD();
      return true;
    }

    function findNearbyDamagedDefence() {
      if (!level || !level.defencePoints || !player) return null;
      let best = null;
      let bestDist = 52;
      for (let i = 0; i < level.defencePoints.length; i++) {
        const d = level.defencePoints[i];
        if (d.hp >= d.maxHp - 2) continue;
        const dist = C.dist(player.x, player.y, d.x, d.y);
        if (dist <= bestDist) {
          bestDist = dist;
          best = d;
        }
      }
      return best;
    }

    function repairDefencePoint(def) {
      if (!def || def.hp >= def.maxHp - 1) return false;
      let gain = 0;
      if (inventory.repair > 0) {
        inventory.repair--;
        gain = 60;
      } else if (inventory.wood > 0) {
        inventory.wood--;
        gain = 32;
      } else {
        addFloatingText(def.x, def.y - 18, 'NEED REPAIR / WOOD', '#9cf5c4');
        return false;
      }
      def.hp = Math.min(def.maxHp, def.hp + gain);
      def.repairFlash = 0.45;
      addPoints(95, 'defence');
      addParticles(def.x, def.y, 16, '#8ff0b8', 30, 120, 0.25, 0.65);
      addFloatingText(def.x, def.y - 18, `+${gain} REPAIRED`, '#b5f5cc');
      ui.sound.play('repair');
      syncHUD();
      return true;
    }

    function handleInteractKey() {
      if (mode !== 'playing' || !level || !player) return;
      // 1. Prioritize collecting nearby wood / fuel / repair supplies with E
      const targetRes = findNearbyCollectible();
      if (targetRes) {
        collectResourceNode(targetRes);
        return;
      }
      // 2. Repair nearby damaged perimeter Camp Defence Point (Level 4!)
      const targetDef = findNearbyDamagedDefence();
      if (targetDef) {
        repairDefencePoint(targetDef);
        return;
      }
      // 3. Light nearby unlit Emergency Lantern with E (Levels 3–4!)
      const targetLantern = findNearbyEmergencyLantern();
      if (targetLantern) {
        igniteEmergencyLantern(targetLantern);
        return;
      }
      // 4. Otherwise, if standing near the campfire, apply the most-needed supply!
      if (level.campfire && C.dist(player.x, player.y, level.campfire.x, level.campfire.y) <= 84) {
        const cf = level.campfire;
        if (cf.hp < cf.maxHp * 0.85 && inventory.repair > 0) {
          useResourceAtCamp('repair');
        } else if (cf.fuel < cf.maxFuel * 0.85 && inventory.fuel > 0) {
          useResourceAtCamp('fuel');
        } else if (cf.fuel < cf.maxFuel * 0.96 && inventory.wood > 0) {
          useResourceAtCamp('wood');
        } else if (cf.hp < cf.maxHp && inventory.repair > 0) {
          useResourceAtCamp('repair');
        } else if (cf.fuel < cf.maxFuel && inventory.fuel > 0) {
          useResourceAtCamp('fuel');
        } else if (inventory.wood === 0 && inventory.fuel === 0 && inventory.repair === 0) {
          addFloatingText(player.x, player.y - 18, 'GATHER SUPPLIES [E]', '#ffd58a');
        }
      }
    }

    function stokeCampfire() {
      if (mode !== 'playing' || !level || !level.campfire || !player) return;
      const cf = level.campfire;
      if (C.dist(player.x, player.y, cf.x, cf.y) > 84) {
        addFloatingText(player.x, player.y - 18, 'MOVE NEAR FIRE', '#ffd58a');
        return;
      }
      if (inventory.wood > 0 && useResourceAtCamp('wood')) return;
      if (inventory.fuel > 0 && useResourceAtCamp('fuel')) return;
      if (player.oil < 15) {
        addFloatingText(player.x, player.y - 18, 'NEED WOOD / FUEL', '#ff9b7a');
        return;
      }
      if (cf.fuel >= cf.maxFuel - 1 && cf.hp >= cf.maxHp - 1) return;

      player.oil = Math.max(0, player.oil - 15);
      cf.fuel = Math.min(cf.maxFuel, cf.fuel + 26);
      cf.hp = Math.min(cf.maxHp, cf.hp + 8);
      cf.stokeFlash = 0.4;
      addParticles(cf.x, cf.y, 18, '#ffd478', 35, 130, 0.3, 0.75);
      addFloatingText(cf.x, cf.y - 24, '+FUEL STOKED', '#ffe294');
      ui.sound.play('stoke');
      syncHUD();
    }

    function spawnNextTutorialTarget() {
      if (!level || !level.tutorialSpawns || level.tutorialSpawns.length === 0) return;
      tutorial.spawnIndex = (tutorial.spawnIndex + 1) % level.tutorialSpawns.length;
      const spec = level.tutorialSpawns[tutorial.spawnIndex];
      const e = NW.Enemies.createEnemy({
        type: spec.type,
        approach: spec.approach,
        speedScale: spec.speedScale || 0.85,
        initialDelay: 1.8,
        waypoints: [
          { x: spec.x, y: spec.y },
          { x: spec.x + (spec.approach === 'W' ? 50 : spec.approach === 'E' ? -50 : 0), y: spec.y + (spec.approach === 'N' ? 40 : spec.approach === 'S' ? -40 : 0) }
        ],
        seed: tutorial.spawnIndex * 2.3 + 0.5
      });
      enemies = [e];
      ui.showToast(`SHADOW APPROACHING FROM ${spec.approach}`, 2000);
    }

    function spawnNextDoubleTroubleWave() {
      if (!level || !level.wavePairs || level.wavePairs.length === 0) return;
      doubleWave.index = (doubleWave.index + 1) % level.wavePairs.length;
      const pair = level.wavePairs[doubleWave.index];
      enemies = pair.targets.map((spec, idx) => NW.Enemies.createEnemy({
        type: spec.type,
        approach: spec.approach,
        speedScale: spec.speedScale || 1.0,
        initialDelay: 1.4 + idx * 0.6,
        waypoints: [
          { x: spec.x, y: spec.y },
          { x: spec.x + (spec.approach === 'W' ? 40 : spec.approach === 'E' ? -40 : 0), y: spec.y + (spec.approach === 'N' ? 35 : spec.approach === 'S' ? -35 : 0) }
        ],
        seed: doubleWave.index * 3.1 + idx * 1.7 + 0.4
      }));
      ui.showToast(`INCOMING: ${pair.label}!`, 2400);
      ui.sound.play('spot');
    }

    function updateMovingHazards(dt) {
      if (!level || !level.movingHazards) return;
      for (let i = 0; i < level.movingHazards.length; i++) {
        const m = level.movingHazards[i];
        if (m.hitCooldown > 0) m.hitCooldown = Math.max(0, m.hitCooldown - dt);
        const target = m.points[m.targetIndex];
        const dx = target.x - m.x;
        const dy = target.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) {
          m.targetIndex = (m.targetIndex + 1) % m.points.length;
        } else {
          m.x += (dx / d) * m.speed * dt;
          m.y += (dy / d) * m.speed * dt;
        }

        // Player collision with dynamic moving hazard (gentle knockback + brief slow + small light drain!)
        if (mode === 'playing' && player && m.hitCooldown <= 0 && C.circlesOverlap(player.x, player.y, player.radius, m.x, m.y, m.radius)) {
          m.hitCooldown = 1.1;
          const pxDx = player.x - m.x;
          const pxDy = player.y - m.y;
          const pd = Math.hypot(pxDx, pxDy) || 1;
          player.vx = (pxDx / pd) * 165;
          player.vy = (pxDy / pd) * 165;
          if (!player.canBlockAttack(m.x, m.y)) {
            player.slowTimer = 1.25;
            player.oil = Math.max(0, player.oil - 5);
            addParticles(player.x, player.y, 12, '#d48cff', 30, 110, 0.25, 0.55);
            addFloatingText(player.x, player.y - 18, 'SLOWED!', '#e6b8ff');
            shake(4, 0.16);
            ui.sound.play('damage');
          } else {
            player.defendFlash = 0.22;
            addPoints(25, 'defence');
            addParticles(player.x, player.y, 10, '#ffe59c', 35, 115, 0.2, 0.45);
            addFloatingText(player.x, player.y - 18, '+25 DEFLECTED!', '#ffe89c');
            ui.sound.play('block');
          }
        }
      }
    }

    function spawnNextTripleWave() {
      if (!level || !level.tripleWaves || level.tripleWaves.length === 0) return;
      tripleWave.index = (tripleWave.index + 1) % level.tripleWaves.length;
      const wave = level.tripleWaves[tripleWave.index];
      enemies = wave.targets.map((spec, idx) => NW.Enemies.createEnemy({
        type: spec.type,
        approach: spec.approach,
        speedScale: spec.speedScale || 1.06,
        initialDelay: 1.2 + idx * 0.5,
        waypoints: [
          { x: spec.x, y: spec.y },
          { x: spec.x + (spec.approach.includes('W') ? 38 : spec.approach.includes('E') ? -38 : 0), y: spec.y + (spec.approach.includes('N') ? 34 : spec.approach.includes('S') ? -34 : 0) }
        ],
        seed: tripleWave.index * 4.1 + idx * 1.9 + 0.3
      }));
      ui.showToast(`INCOMING: ${wave.label}!`, 2600);
      ui.sound.play('spot');
    }

    function updateMovingObstacles(dt) {
      if (!level || !level.movingObstacles) return;
      for (let i = 0; i < level.movingObstacles.length; i++) {
        const m = level.movingObstacles[i];
        const target = m.points[m.targetIndex];
        const dx = target.x - m.x;
        const dy = target.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) {
          m.targetIndex = (m.targetIndex + 1) % m.points.length;
        } else {
          m.x += (dx / d) * m.speed * dt;
          m.y += (dy / d) * m.speed * dt;
        }
        const rect = { x: m.x - m.w * 0.5, y: m.y - m.h * 0.5, w: m.w, h: m.h };
        // Solid physical collision for both watchman and raiding targets!
        if (player) {
          C.resolveCircleRect(player, rect);
          player.x = C.clamp(player.x, player.radius + 2, C.WORLD_W - player.radius - 2);
          player.y = C.clamp(player.y, player.radius + 2, C.WORLD_H - player.radius - 2);
        }
        for (let j = 0; j < enemies.length; j++) {
          if (!enemies[j].banished) {
            C.resolveCircleRect(enemies[j], rect);
          }
        }
      }
    }

    function updateDefencePoints(dt) {
      if (!level || !level.defencePoints) return;
      for (let i = 0; i < level.defencePoints.length; i++) {
        const dp = level.defencePoints[i];
        if (dp.damageFlash > 0) dp.damageFlash = Math.max(0, dp.damageFlash - dt);
        if (dp.repairFlash > 0) dp.repairFlash = Math.max(0, dp.repairFlash - dt);
        if (dp.hitCooldown > 0) dp.hitCooldown = Math.max(0, dp.hitCooldown - dt);

        // Storm wind slowly erodes exposed wooden barricades during heavy rain
        if (level.heavyRain && dp.hp > 0) {
          dp.hp = Math.max(0, dp.hp - (0.38 + Math.abs(wind.x) * 0.25) * dt);
        }

        // Raiding targets strike intact perimeter barricades before breaching campfire!
        if (dp.hp > 0 && dp.hitCooldown <= 0) {
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.banished || e.stunTimer > 0) continue;
            if (C.dist(e.x, e.y, dp.x, dp.y) < 30 + e.radius) {
              const dmg = e.type === 'warden' ? 20 : 14;
              dp.hp = Math.max(0, dp.hp - dmg);
              dp.damageFlash = 0.35;
              dp.hitCooldown = 1.4;
              const dx = e.x - dp.x;
              const dy = e.y - dp.y;
              const nd = Math.hypot(dx, dy) || 1;
              e.vx = (dx / nd) * 145;
              e.vy = (dy / nd) * 145;
              addParticles(dp.x, dp.y, 10, '#d9ab7c', 25, 95, 0.2, 0.5);
              addFloatingText(dp.x, dp.y - 16, `-${dmg} DEF`, '#ff9c82');
              ui.sound.play('wood');
              if (dp.hp <= 0) {
                ui.showToast(`${dp.label} DEFENCE BREACHED — REPAIR [E]!`, 2400);
              }
              break;
            }
          }
        }
      }
    }

    function spawnNextSunriseWave() {
      if (!level || !level.sunriseWaves || level.sunriseWaves.length === 0) return;
      const phaseWaves = level.sunriseWaves.filter((w) => w.phase === sunriseState.phase);
      const pool = phaseWaves.length > 0 ? phaseWaves : level.sunriseWaves;
      const wave = pool[sunriseState.waveIndex % pool.length];
      sunriseState.waveIndex++;

      enemies = wave.targets.map((spec, idx) => NW.Enemies.createEnemy({
        type: spec.type,
        approach: spec.approach,
        speedScale: spec.speedScale || (0.98 + (sunriseState.phase - 1) * 0.08),
        initialDelay: 1.2 + idx * 0.45,
        waypoints: [
          { x: spec.x, y: spec.y },
          { x: spec.x + (spec.approach.includes('W') ? 36 : spec.approach.includes('E') ? -36 : 0), y: spec.y + (spec.approach.includes('N') ? 32 : spec.approach.includes('S') ? -32 : 0) }
        ],
        seed: sunriseState.waveIndex * 3.7 + idx * 1.9 + 0.2
      }));
      ui.showToast(`INCOMING: ${wave.label}!`, 2600);
      ui.sound.play('spot');
    }

    function updatePlaying(dt) {
      elapsedNight += dt;

      // Award steady survival points (+2 PTS every second survived!)
      nightStats.survivalTickAccum += dt;
      if (nightStats.survivalTickAccum >= 1.0) {
        const secs = Math.floor(nightStats.survivalTickAccum);
        nightStats.survivalTickAccum -= secs;
        addPoints(secs * 2, 'survival');
      }

      // Gradual 3-phase difficulty escalation in Level 5 (Until Sunrise!)
      if (level.sunriseMode) {
        const newPhase = elapsedNight >= 120 ? 3 : (elapsedNight >= 60 ? 2 : 1);
        if (newPhase > sunriseState.phase) {
          sunriseState.phase = newPhase;
          sunriseState.waveIndex = 0;
          if (level.campfire) {
            level.campfire.burnRate = newPhase === 2 ? 1.62 : 1.90;
          }
          if (newPhase === 2) {
            ui.showToast('2:00 AM — THE STORM INTENSIFIES!', 3000);
          } else {
            ui.showToast('4:00 AM — HOLD UNTIL SUNRISE!', 3200);
          }
          ui.sound.play('thunder');
          shake(5.5, 0.25);
        }
      }

      // Dynamic storm wind gusts (Level 4!)
      if (level.windEnabled) {
        wind.timer -= dt;
        if (wind.timer <= 0) {
          wind.timer = 5.5 + Math.random() * 4.0;
          wind.targetX = (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55);
        }
        wind.x = C.lerp(wind.x, wind.targetX, C.clamp(dt * 1.1, 0, 1));
      }

      updateMovingObstacles(dt);
      updateMovingHazards(dt);
      updateDefencePoints(dt);

      // Tick Emergency Lantern burn timers (Level 3!)
      if (level.emergencyLanterns) {
        for (let i = 0; i < level.emergencyLanterns.length; i++) {
          const el = level.emergencyLanterns[i];
          if (!el.lit) continue;
          el.timer -= dt;
          if (Math.random() < dt * 5) {
            particles.push({
              x: el.x + (Math.random() - 0.5) * 6,
              y: el.y - 10,
              vx: (Math.random() - 0.5) * 14,
              vy: -16 - Math.random() * 18,
              color: '#ffd478',
              size: 1,
              age: 0,
              life: 0.45
            });
          }
          if (el.timer <= 0) {
            el.lit = false;
            el.timer = 0;
            addFloatingText(el.x, el.y - 18, 'LANTERN OUT', '#ffb088');
          }
        }
      }

      if (input.pointerActive && level.tutorialMode) {
        tutorial.aimed = true;
      }

      // Level 1: complete automatically when player survives the required timer!
      if (level.survivalSeconds > 0 && elapsedNight >= level.survivalSeconds) {
        handleNightCleared();
        return;
      }

      // Advance tutorial from Step 1 -> Step 2 once first shadow is banished (or after 26s)
      if (level.tutorialMode && tutorial.step === 1 && (tutorial.banished >= 1 || elapsedNight >= 26)) {
        tutorial.step = 2;
        tutorial.nextSpawnTimer = 4.5;
        ui.sound.play('gateOpen');
        ui.showToast('STEP 2: GATHER & STOKE CAMP SUPPLIES [E]', 3200);
      }

      // Central campfire fuel burn & flash timers (extra gentle in Step 1; harsher in gusts / breached defences!)
      if (level.campfire) {
        const cf = level.campfire;
        if (cf.damageFlash > 0) cf.damageFlash = Math.max(0, cf.damageFlash - dt);
        if (cf.stokeFlash > 0) cf.stokeFlash = Math.max(0, cf.stokeFlash - dt);
        let burn = level.tutorialMode && tutorial.step === 1 ? 0.22 : cf.burnRate;
        if (level.windEnabled) {
          const brokenCount = (level.defencePoints || []).filter((d) => d.hp < d.maxHp * 0.35).length;
          burn *= (1 + Math.abs(wind.x) * 0.22);
          burn += brokenCount * 0.22;
        }
        cf.fuel = Math.max(0, cf.fuel - burn * dt);
        if (currentNight === 4 || currentNight === 5) {
          const triggerFuel = currentNight === 4 ? 35 : 25;
          const targetFuel = currentNight === 4 ? 70 : 55;
          if (!campAutoRefilling && cf.fuel <= triggerFuel) {
            campAutoRefilling = true;
            ui.showToast('Campfire auto-refill', 2000);
          }
          if (campAutoRefilling) {
            cf.fuel = Math.min(cf.maxFuel, cf.fuel + 5 * dt);
            if (cf.fuel >= targetFuel) {
              campAutoRefilling = false;
            }
          }
        }
        if (cf.fuel <= 0) {
          handleGameOver('The central campfire ran out of fuel.');
          return;
        }
        if (!campAutoRefilling && cf.fuel <= 25 && totalTime - lastCampAlertTime > 6) {
          lastCampAlertTime = totalTime;
          ui.showToast('CAMPFIRE FUEL LOW — PRESS F NEAR FIRE', 2400);
        }
      }

      // Central campfire & lit braziers both act as warm sanctuaries!
      let inWarmSanctuary = false;
      if (level.campfire && level.campfire.fuel > 10 && C.dist(player.x, player.y, level.campfire.x, level.campfire.y) < 118) {
        inWarmSanctuary = true;
      }
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        if (b.lit && C.dist(player.x, player.y, b.x, b.y) < 96) {
          inWarmSanctuary = true;
        }
      }

      // Gentle Shadow Briar ground hazard slowdown (no harsh instant damage — beginner-friendly!)
      let speedMultiplier = 1.0;
      if (level.hazards) {
        for (let i = 0; i < level.hazards.length; i++) {
          const h = level.hazards[i];
          if (C.dist(player.x, player.y, h.x, h.y) <= h.radius + player.radius * 0.6) {
            speedMultiplier = 0.62;
            if (player.moving && Math.random() < dt * 8) {
              particles.push({
                x: player.x + (Math.random() - 0.5) * 10,
                y: player.y + 8,
                vx: (Math.random() - 0.5) * 18,
                vy: -8 - Math.random() * 12,
                color: '#c77dff',
                size: 1,
                age: 0,
                life: 0.35
              });
            }
            break;
          }
        }
      }

      player.update(dt, input, level.walls, inWarmSanctuary, speedMultiplier);

      // Gentle sideways wind push on watchman during strong storm gusts
      if (level.windEnabled && Math.abs(wind.x) > 0.25) {
        player.x += wind.x * 22 * dt;
        C.resolveCircleWalls(player, level.walls);
        player.x = C.clamp(player.x, player.radius + 2, C.WORLD_W - player.radius - 2);
      }

      // Subtle pixel boot dust puffs + surface-aware footstep foley!
      if (player.moving) {
        footstepTimer += dt * (player.sprinting ? 1.8 : 1.0);
        if (footstepTimer > 0.24) {
          footstepTimer = 0;
          const col = C.clamp(Math.floor(player.x / C.TILE_SIZE), 0, C.COLS - 1);
          const row = C.clamp(Math.floor(player.y / C.TILE_SIZE), 0, C.ROWS - 1);
          const onDirt = level.grid[row] && level.grid[row][col] === ',';
          ui.sound.playFootstep(onDirt, player.sprinting);
          particles.push({
            x: player.x + (Math.random() - 0.5) * 6,
            y: player.y + 8,
            vx: (Math.random() - 0.5) * 14,
            vy: -4 - Math.random() * 8,
            color: onDirt ? '#7a6350' : '#5b6f8a',
            size: 1,
            age: 0,
            life: 0.35
          });
        }
      }

      // Update trail brazier lighting progress
      let justChangedObjective = false;
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        if (b.lit) continue;
        if (C.dist(player.x, player.y, b.x, b.y) <= b.interactRadius) {
          b.progress = Math.min(1, b.progress + dt * 1.45);
          if (b.progress >= 1) {
            b.lit = true;
            addPoints(150, 'defence');
            player.oil = Math.min(player.maxOil, player.oil + 12);
            if (level.campfire) {
              level.campfire.fuel = Math.min(level.campfire.maxFuel, level.campfire.fuel + 15);
              level.campfire.hp = Math.min(level.campfire.maxHp, level.campfire.hp + 10);
              level.campfire.stokeFlash = 0.35;
            }
            addParticles(b.x, b.y, 26, '#ffd478', 40, 155, 0.35, 0.9);
            addFloatingText(b.x, b.y - 22, '+150 LIT!', '#ffe294');
            shake(4.5, 0.18);
            ui.sound.play('ignite');
            justChangedObjective = true;
          }
        } else if (b.progress > 0) {
          b.progress = Math.max(0, b.progress - dt * 0.9);
        }
      }

      // Collect walk-over pickups (keys, flares, elixirs) & tick respawns for wood/fuel/repair!
      for (let i = 0; i < level.resources.length; i++) {
        const res = level.resources[i];
        if (res.collected) {
          if (NW.Resources.isInteractResource(res.type) && res.respawnTimer > 0) {
            res.respawnTimer -= dt;
            if (res.respawnTimer <= 0) {
              res.collected = false;
              res.respawnTimer = 0;
              addParticles(res.x, res.y, 8, '#ffe6a8', 15, 45, 0.25, 0.55);
            }
          }
          continue;
        }
        // Wood, fuel, and repair supplies require pressing E to collect!
        if (NW.Resources.isInteractResource(res.type)) continue;

        if (C.circlesOverlap(player.x, player.y, player.radius, res.x, res.y, res.radius + 4)) {
          res.collected = true;
          if (res.type === 'oil') {
            player.oil = Math.min(player.maxOil, player.oil + 40);
            if (level.campfire) {
              level.campfire.fuel = Math.min(level.campfire.maxFuel, level.campfire.fuel + 18);
              level.campfire.stokeFlash = 0.25;
            }
            addPoints(50, 'resource');
            ui.sound.play('oil');
            addParticles(res.x, res.y, 12, '#ffca6b', 25, 85, 0.25, 0.55);
            addFloatingText(res.x, res.y - 14, '+LIGHT / +FUEL', '#ffe294');
          } else if (res.type === 'key') {
            addPoints(200, 'resource');
            ui.sound.play('key');
            addParticles(res.x, res.y, 18, '#8af0e6', 35, 115, 0.3, 0.7);
            addFloatingText(res.x, res.y - 14, '+200 KEY', '#9ff7ee');
            justChangedObjective = true;
          } else if (res.type === 'flare') {
            player.flares = Math.min(player.maxFlares, player.flares + 1);
            addPoints(75, 'resource');
            ui.sound.play('flarePickup');
            addParticles(res.x, res.y, 12, '#ff9966', 25, 90, 0.25, 0.6);
            addFloatingText(res.x, res.y - 14, '+1 FLARE', '#ffd1a8');
          } else if (res.type === 'elixir') {
            if (player.hp < player.maxHp) {
              player.hp++;
              addPoints(60, 'resource');
              addFloatingText(res.x, res.y - 14, '+1 VIT', '#ffadb5');
            } else {
              addPoints(120, 'resource');
              addFloatingText(res.x, res.y - 14, '+120', '#ffadb5');
            }
            ui.sound.play('elixir');
            addParticles(res.x, res.y, 14, '#f0767e', 25, 95, 0.25, 0.65);
          }
        }
      }

      // Check Timber Dawn Gate unlock (Nights 2+ use braziers + keys + Dawn Gate; Level 1 uses survival timer)
      if (!level.survivalSeconds) {
        const counts = NW.Resources.getCounts(level.braziers, level.resources);
        if (!level.gate.open && counts.litBraziers === counts.totalBraziers && counts.keysCollected === counts.totalKeys) {
          level.gate.open = true;
          ui.sound.play('gateOpen');
          ui.showToast('DAWN GATE UNLOCKED — HEAD NORTH ↑', 3200);
          shake(5, 0.25);
          addParticles(level.gate.x + level.gate.w * 0.5, level.gate.y + level.gate.h * 0.5, 28, '#c5fff0', 40, 140, 0.4, 1.0);
        } else if (justChangedObjective) {
          const bLeft = counts.totalBraziers - counts.litBraziers;
          const kLeft = counts.totalKeys - counts.keysCollected;
          if (bLeft === 0 && kLeft > 0) {
            ui.showToast(`ALL BRAZIERS LIT — ${kLeft} KEY${kLeft > 1 ? 'S' : ''} REMAIN`, 2200);
          } else if (kLeft === 0 && bLeft > 0) {
            ui.showToast(`ALL KEYS FOUND — LIGHT ${bLeft} BRAZIER${bLeft > 1 ? 'S' : ''}`, 2200);
          }
        }

        if (level.gate.open && C.pointInRect(player.x, player.y, level.gate)) {
          handleNightCleared();
          return;
        }
      }

      for (let i = flares.length - 1; i >= 0; i--) {
        const f = flares[i];
        f.age += dt;
        const t = C.clamp(f.age / f.duration, 0, 1);
        f.radius = C.lerp(18, f.maxRadius, 1 - Math.pow(1 - t, 3));
        if (f.age >= f.duration) flares.splice(i, 1);
      }

      // Target update: flashlight burn, reveal feedback, camp raids, player hits & banishment
      let anyTargetInBeam = false;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const result = e.update(dt, player, level, level.braziers, totalTime, false);

        if (e.inBeam && !e.banished) {
          anyTargetInBeam = true;
        }

        if (result.justRevealed) {
          addParticles(e.x, e.y, 10, '#fff2b0', 30, 105, 0.2, 0.48);
          addFloatingText(e.x, e.y - 20, 'SPOTTED!', '#fff2b0');
          ui.sound.play('spot');
        }

        if (result.banishedNow) {
          addPoints(e.spec.scoreValue, 'defence');
          nightStats.banished++;
          tutorial.banished++;
          if (level.tutorialMode) {
            tutorial.nextSpawnTimer = 5.5;
          } else if (level.doubleTroubleMode && enemies.every((en) => en.banished)) {
            doubleWave.nextTimer = 3.8;
          } else if (level.fogLevelMode && enemies.every((en) => en.banished)) {
            tripleWave.nextTimer = 3.4;
          } else if (level.stormLevelMode && enemies.every((en) => en.banished)) {
            tripleWave.nextTimer = 2.6;
          } else if (level.sunriseMode && enemies.every((en) => en.banished)) {
            sunriseState.nextTimer = sunriseState.phase === 3 ? 2.4 : (sunriseState.phase === 2 ? 3.2 : 4.0);
          }
          addParticles(e.x, e.y, 22, '#ffe59c', 45, 165, 0.25, 0.72);
          addFloatingText(e.x, e.y - 16, `+${e.spec.scoreValue} BANISHED`, '#ffe89c');
          ui.sound.play('banish');
          shake(3.5, 0.14);
          continue;
        }

        if (e.inBeam && !e.banished && Math.random() < dt * 16) {
          particles.push({
            x: e.x + (Math.random() - 0.5) * 14,
            y: e.y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 40,
            vy: -16 - Math.random() * 24,
            color: '#ffe59c',
            size: 1,
            age: 0,
            life: 0.35
          });
        }

        if (result.hitCamp && level.campfire) {
          const cf = level.campfire;
          nightStats.campHitsTaken++;
          cf.hp = Math.max(0, cf.hp - result.hitCamp.hpDamage);
          cf.fuel = Math.max(0, cf.fuel - result.hitCamp.fuelDrain);
          cf.damageFlash = 0.38;
          addParticles(cf.x, cf.y, 20, '#ff6b57', 40, 145, 0.25, 0.7);
          triggerFlash('#ff5e57', 0.22);
          addFloatingText(cf.x, cf.y - 24, `-${result.hitCamp.hpDamage} CAMP`, '#ff8a80');
          shake(7.5, 0.28);
          ui.sound.play('campHit');
          if (totalTime - lastCampAlertTime > 4.2) {
            lastCampAlertTime = totalTime;
            ui.showToast('CAMP UNDER ATTACK!', 2000);
          }
          if (cf.hp <= 0) {
            handleGameOver('Camp health reached zero. The shadows extinguished the fire.');
            return;
          }
          if (cf.fuel <= 0) {
            handleGameOver('The central campfire ran out of fuel.');
            return;
          }
        }

        if (result.oilDrain > 0) {
          player.oil = Math.max(0, player.oil - result.oilDrain);
        }
        if (result.hitPlayer && player.invulnTimer <= 0) {
          const dx = player.x - e.x;
          const dy = player.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          const nx = dx / d;
          const ny = dy / d;

          // Physical sprite separation so player & enemy never clip inside each other
          const minSep = player.radius + e.radius + 2;
          if (d < minSep) {
            const push = (minSep - d) * 0.55;
            player.x += nx * push;
            player.y += ny * push;
            e.x -= nx * push;
            e.y -= ny * push;
            C.resolveCircleWalls(player, level.walls);
            C.resolveCircleWalls(e, level.walls);
          }

          if (player.canBlockAttack(e.x, e.y)) {
            // Heroic shield block! Zero HP damage, knocks back & briefly stuns attacker.
            player.oil = Math.max(0, player.oil - 6);
            player.defendFlash = 0.28;
            player.invulnTimer = 0.38;
            addPoints(35, 'defence');
            e.vx = -nx * 235;
            e.vy = -ny * 235;
            e.stunTimer = e.type === 'warden' ? 1.4 : 2.1;
            player.vx = nx * 65;
            player.vy = ny * 65;

            addParticles((player.x + e.x) * 0.5, (player.y + e.y) * 0.5, 16, '#ffe59c', 50, 175, 0.2, 0.55);
            addFloatingText(player.x, player.y - 20, '+35 BLOCKED!', '#ffe89c');
            shake(5, 0.18);
            ui.sound.play('block');
          } else {
            nightStats.playerHitsTaken++;
            player.hp -= 1;
            player.invulnTimer = 1.6;
            player.vx = nx * 195;
            player.vy = ny * 195;
            e.vx = -nx * 140;
            e.vy = -ny * 140;
            e.stunTimer = 1.0;

            addParticles(player.x, player.y, 18, '#e0525c', 45, 160, 0.25, 0.7);
            triggerFlash('#e0525c', 0.26);
            addFloatingText(player.x, player.y - 18, '-1 VIT', '#ff8b94');
            shake(8, 0.3);
            ui.sound.play('damage');

            if (player.hp <= 0) {
              handleGameOver('A forest spirit claimed the watchman.');
              return;
            }
          }
        }
      }

      player.targetLocked = anyTargetInBeam;

      // Level 1: gently spawn the next single target one at a time after a breather!
      if (level.tutorialMode && enemies.every((en) => en.banished)) {
        if (tutorial.nextSpawnTimer > 0) {
          tutorial.nextSpawnTimer -= dt;
        } else if (tutorial.step === 2) {
          spawnNextTutorialTarget();
        }
      }

      // Level 2 (Double Trouble): spawn rotating twin-direction pairs!
      if (level.doubleTroubleMode && enemies.every((en) => en.banished)) {
        if (doubleWave.nextTimer > 0) {
          doubleWave.nextTimer -= dt;
        } else {
          spawnNextDoubleTroubleWave();
        }
      }

      // Pairwise solid target-vs-target separation so raiders don't stack together
      for (let i = 0; i < enemies.length; i++) {
        const a = enemies[i];
        if (a.banished) continue;
        for (let j = i + 1; j < enemies.length; j++) {
          const b = enemies[j];
          if (b.banished) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minD = a.radius + b.radius + 1;
          const dSq = dx * dx + dy * dy;
          if (dSq > 0.0001 && dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            const push = (minD - d) * 0.5;
            const nx = dx / d;
            const ny = dy / d;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
            C.resolveCircleWalls(a, level.walls);
            C.resolveCircleWalls(b, level.walls);
          }
        }
      }

      if (player.flashlightRechargeLock && Math.floor(totalTime * 1.4) !== Math.floor((totalTime - dt) * 1.4)) {
        addFloatingText(player.x, player.y - 20, 'RECHARGING...', '#96f0e8');
      }

      if (shakeTime > 0) {
        shakeTime = Math.max(0, shakeTime - dt);
        if (shakeTime === 0) shakeIntensity = 0;
      }

      // Levels 3 & 4: spawn rotating 3-direction waves!
      if ((level.fogLevelMode || level.stormLevelMode) && enemies.every((en) => en.banished)) {
        if (tripleWave.nextTimer > 0) {
          tripleWave.nextTimer -= dt;
        } else {
          spawnNextTripleWave();
        }
      }

      // Level 5 (Until Sunrise): spawn escalating 2 → 3 → 4 simultaneous target waves!
      if (level.sunriseMode && enemies.every((en) => en.banished)) {
        if (sunriseState.nextTimer > 0) {
          sunriseState.nextTimer -= dt;
        } else {
          spawnNextSunriseWave();
        }
      }

      nearbyResource = findNearbyCollectible();
      nearbyLantern = findNearbyEmergencyLantern();
      nearbyDefence = findNearbyDamagedDefence();

      updateAmbient(dt);
      syncHUD();
    }

    function updateTitle(dt) {
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].update(dt, {
          x: -999,
          y: -999,
          oil: 0,
          maxOil: 100,
          radius: 1,
          aimAngle: 0,
          lanternHalfCone: 0.4,
          isBeamActive: () => false,
          getLanternX: () => -999,
          getLanternY: () => -999,
          getLanternRange: () => 0
        }, level, level.braziers, totalTime, true);
      }
      player.aimAngle = -Math.PI * 0.5 + Math.sin(totalTime * 0.75) * 0.5;
      updateAmbient(dt);
    }

    // ---- Crisp Pixel-Art Render Pass ----
    function render() {
      pctx.save();
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.imageSmoothingEnabled = false;

      // 1. Static pixel-art forest, trees, rocks, fences, dirt trails & sky stars
      pctx.drawImage(level.backdropCanvas, 0, 0);

      // 2. Animated swaying pixel grass blades, static briars, moving logs & moving orb hazards
      NW.Resources.drawGrassTufts(pctx, level.grassTufts, totalTime);
      NW.Resources.drawHazards(pctx, level.hazards, totalTime);
      NW.Resources.drawMovingObstacles(pctx, level.movingObstacles);
      NW.Resources.drawMovingHazards(pctx, level.movingHazards, totalTime);

      // 3. Timber Dawn Gate threshold
      NW.Resources.drawGate(pctx, level.gate, totalTime);

      // 4. Campsite props (tent, log benches, woodpile, supply crate) & central Campfire
      NW.Resources.drawProps(pctx, level.props);
      NW.Resources.drawCampfire(pctx, level.campfire, totalTime);

      // 5. Collectibles, Defence Points, Emergency Lanterns & trail braziers
      NW.Resources.drawResources(pctx, level.resources, totalTime, mode === 'playing' && nearbyResource ? nearbyResource.id : null);
      NW.Resources.drawDefencePoints(pctx, level.defencePoints, totalTime, mode === 'playing' && nearbyDefence ? nearbyDefence.id : null);
      NW.Resources.drawEmergencyLanterns(pctx, level.emergencyLanterns, totalTime, mode === 'playing' && nearbyLantern ? nearbyLantern.id : null);
      NW.Resources.drawBraziers(pctx, level.braziers, totalTime, mode === 'playing' ? player : null);

      // 6. Enemy bodies & Watchman player sprite (depth-sorted cleanly by Y!)
      const drawList = enemies.map((e) => ({ y: e.y, draw: () => e.drawBody(pctx, totalTime) }));
      drawList.push({ y: player.y, draw: () => player.draw(pctx, totalTime) });
      drawList.sort((a, b) => a.y - b.y);
      for (let i = 0; i < drawList.length; i++) {
        drawList[i].draw();
      }

      // 7. Rising campfire smoke puffs (subtle pixel circles)
      for (let i = 0; i < smoke.length; i++) {
        const s = smoke[i];
        const a = C.clamp(1 - s.age / s.life, 0, 1) * 0.34;
        pctx.fillStyle = `rgba(92, 108, 138, ${a.toFixed(3)})`;
        const sz = Math.round(s.size);
        pctx.fillRect(Math.floor(s.x - sz * 0.5), Math.floor(s.y - sz * 0.5), sz, sz);
      }

      // 8. Expanding pixel flare shockwave ring
      for (let i = 0; i < flares.length; i++) {
        const f = flares[i];
        const alpha = C.clamp(1 - f.age / f.duration, 0, 1);
        pctx.strokeStyle = `rgba(255, 232, 155, ${(alpha * 0.92).toFixed(3)})`;
        pctx.lineWidth = Math.max(1, Math.round(2 * alpha));
        pctx.beginPath();
        pctx.arc(Math.round(f.x * 0.5), Math.round(f.y * 0.5), Math.round(f.radius * 0.5), 0, Math.PI * 2);
        pctx.stroke();
      }

      // 9. Dark-blue night darkness + warm orange campfire lighting + dawn sunrise glow!
      const sunriseGlow = level.sunriseMode
        ? C.clamp((elapsedNight - 110) / 70, 0, 1)
        : 0;
      lighting.render(pctx, {
        mode,
        player,
        level,
        braziers: level.braziers,
        gate: level.gate,
        resources: level.resources,
        flares,
        time: totalTime,
        dawnProgress: level.survivalSeconds > 0 ? C.clamp(elapsedNight / level.survivalSeconds, 0, 1) : getDawnProgress(),
        sunriseGlow
      });

      // Subtle warm golden sunrise band sweeping across the northern sky during final approach!
      if (sunriseGlow > 0.02) {
        const sunGrad = pctx.createLinearGradient(0, 0, 0, 120);
        sunGrad.addColorStop(0, `rgba(255, 198, 124, ${(sunriseGlow * 0.36).toFixed(3)})`);
        sunGrad.addColorStop(0.55, `rgba(240, 134, 92, ${(sunriseGlow * 0.16).toFixed(3)})`);
        sunGrad.addColorStop(1, 'rgba(240, 134, 92, 0)');
        pctx.fillStyle = sunGrad;
        pctx.fillRect(0, 0, PIX_W, 120);
      }

      // 10. Subtle drifting night mist / thick moving fog banks (Level 3!)
      for (let i = 0; i < mist.length; i++) {
        const m = mist[i];
        const driftY = level.thickFog ? Math.sin(totalTime * 0.65 + (m.phase || 0)) * 3 : 0;
        pctx.fillStyle = level.thickFog
          ? `rgba(116, 146, 188, ${m.alpha.toFixed(3)})`
          : `rgba(110, 152, 206, ${m.alpha.toFixed(3)})`;
        pctx.fillRect(Math.floor(m.x), Math.floor(m.y + driftY), m.w, m.h);
        if (level.thickFog) {
          // Soft stepped inner fog core for atmospheric depth
          pctx.fillStyle = `rgba(148, 176, 214, ${(m.alpha * 0.48).toFixed(3)})`;
          pctx.fillRect(Math.floor(m.x + 6), Math.floor(m.y + 2 + driftY), Math.max(4, m.w - 12), Math.max(2, m.h - 4));
        }
      }

      // 11. Glowing pixel eyes visible through dark blue forest shadows
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].drawEyes(pctx, totalTime);
      }

      // 12. Twinkling pixel fireflies & rising orange campfire sparks (with crisp faint halo on fireflies!)
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        const wave = Math.sin(f.phase);
        if (wave <= -0.25) continue;
        const fx = Math.floor(f.x * 0.5);
        const fy = Math.floor(f.y * 0.5);
        if (wave > 0.35) {
          pctx.fillStyle = f.cool ? 'rgba(130, 245, 232, 0.26)' : 'rgba(255, 226, 128, 0.26)';
          pctx.fillRect(fx - 1, fy - 1, 3, 3);
        }
        pctx.fillStyle = f.cool ? '#9ef5e8' : '#ffe88a';
        pctx.fillRect(fx, fy, 1, 1);
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = C.clamp(1 - p.age / p.life, 0, 1);
        pctx.globalAlpha = a;
        pctx.fillStyle = p.color;
        pctx.fillRect(Math.floor(p.x * 0.5), Math.floor(p.y * 0.5), p.size, p.size);
      }
      pctx.globalAlpha = 1;

      // 13. Heavy diagonal pixel rain streaks & splash ripples (Level 4!)
      if (level.heavyRain) {
        const slant = Math.round((level.windEnabled ? wind.x : 0.35) * 4);
        pctx.strokeStyle = 'rgba(155, 196, 245, 0.42)';
        pctx.lineWidth = 1;
        pctx.beginPath();
        for (let i = 0; i < rainDrops.length; i++) {
          const rd = rainDrops[i];
          const rx = Math.floor(rd.x);
          const ry = Math.floor(rd.y);
          pctx.moveTo(rx, ry);
          pctx.lineTo(rx + slant, ry + rd.len);
        }
        pctx.stroke();

        pctx.fillStyle = 'rgba(195, 224, 255, 0.48)';
        for (let i = 0; i < rainSplashes.length; i++) {
          const sp = rainSplashes[i];
          const spread = Math.ceil((sp.age / sp.life) * 3);
          pctx.fillRect(Math.floor(sp.x - spread), Math.floor(sp.y), 1, 1);
          pctx.fillRect(Math.floor(sp.x + spread), Math.floor(sp.y), 1, 1);
        }

        if (lightning.flash > 0.01) {
          pctx.fillStyle = `rgba(186, 218, 255, ${(lightning.flash * 0.45).toFixed(3)})`;
          pctx.fillRect(0, 0, PIX_W, PIX_H);
        }
      }
      pctx.restore();

      // Blit 480x280 pixel buffer onto native physical-pixel canvas with crisp nearest-neighbor scaling!
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, C.WORLD_W, C.WORLD_H);
      if (shakeTime > 0 && shakeIntensity > 0) {
        const sx = Math.round((Math.random() - 0.5) * shakeIntensity * 2);
        const sy = Math.round((Math.random() - 0.5) * shakeIntensity * 2);
        ctx.translate(sx, sy);
      }
      ctx.drawImage(pixelCanvas, 0, 0, PIX_W, PIX_H, 0, 0, C.WORLD_W, C.WORLD_H);

      // Subtle outer vignette (lightened so forest corners remain bright & readable!)
      const vig = ctx.createRadialGradient(
        C.WORLD_W * 0.5, C.WORLD_H * 0.5, C.WORLD_H * 0.42,
        C.WORLD_W * 0.5, C.WORLD_H * 0.5, C.WORLD_W * 0.68
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(6, 14, 30, 0.20)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);

      // Clear directional target indicators around the central camp (crisp outlined badges!)
      if (mode === 'playing' && level.campfire) {
        const cf = level.campfire;
        const ringR = 56;
        ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.banished) continue;
          const dx = e.x - cf.x;
          const dy = e.y - cf.y;
          const d = Math.hypot(dx, dy);
          if (d < 46) continue;
          const ang = Math.atan2(dy, dx);
          const ix = cf.x + Math.cos(ang) * ringR;
          const iy = cf.y + Math.sin(ang) * ringR;
          const pulse = 0.86 + Math.sin(totalTime * 10 + e.seed) * 0.14;
          const color = e.state === 'raid'
            ? `rgba(255, 92, 106, ${pulse.toFixed(2)})`
            : `rgba(255, 214, 102, ${pulse.toFixed(2)})`;

          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(ang);
          ctx.fillStyle = color;
          ctx.strokeStyle = 'rgba(6, 12, 24, 0.9)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(8, 0);
          ctx.lineTo(-4, -5.5);
          ctx.lineTo(-2, 0);
          ctx.lineTo(-4, 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // High-contrast crisp direction badge behind arrow
          if (e.approach) {
            const tx = cf.x + Math.cos(ang) * (ringR - 16);
            const ty = cf.y + Math.sin(ang) * (ringR - 16);
            ctx.fillStyle = 'rgba(8, 16, 32, 0.9)';
            ctx.strokeStyle = e.state === 'raid' ? '#ff6f7d' : '#ffd166';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(tx, ty, 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = e.state === 'raid' ? '#ffb0b8' : '#fff0b3';
            ctx.fillText(e.approach, tx, ty + 0.5);
          }
        }
        ctx.textBaseline = 'alphabetic';
      }

      // Crisp readable interaction prompt ([E] WOOD / FUEL / REPAIR or campfire use!)
      if (mode === 'playing' && settings.showHints) {
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const drawPrompt = (px, py, label, accent) => {
          const w = Math.max(72, Math.ceil(ctx.measureText(label).width) + 18);
          const x0 = Math.round(px - w * 0.5);
          const y0 = Math.round(py - 11);
          ctx.fillStyle = 'rgba(7, 14, 28, 0.96)';
          ctx.fillRect(x0, y0, w, 20);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, 19);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, Math.round(px), y0 + 10.5);
        };

        if (nearbyResource) {
          const lbl = `[E] ${nearbyResource.type.toUpperCase()}`;
          const col = nearbyResource.type === 'repair' ? '#8ff0b8' : (nearbyResource.type === 'wood' ? '#f0caa0' : '#ffe294');
          drawPrompt(nearbyResource.x, nearbyResource.y - 20, lbl, col);
        } else if (nearbyDefence) {
          const lbl = inventory.repair > 0 ? '[E] REPAIR DEFENCE (1 KIT)' : (inventory.wood > 0 ? '[E] PATCH DEFENCE (1 WOOD)' : '[E] NEED REPAIR/WOOD');
          drawPrompt(nearbyDefence.x, nearbyDefence.y - 24, lbl, '#8ff0b8');
        } else if (nearbyLantern) {
          const costLbl = inventory.fuel > 0 ? '[E] LIGHT LANTERN (1 FUEL)' : '[E] LIGHT LANTERN';
          drawPrompt(nearbyLantern.x, nearbyLantern.y - 24, costLbl, '#ffe294');
        } else if (level.campfire && C.dist(player.x, player.y, level.campfire.x, level.campfire.y) <= 84) {
          const cf = level.campfire;
          if (cf.hp < cf.maxHp * 0.85 && inventory.repair > 0) {
            drawPrompt(cf.x, cf.y - 46, '[E] REPAIR CAMP', '#8ff0b8');
          } else if (cf.fuel < cf.maxFuel * 0.9 && inventory.fuel > 0) {
            drawPrompt(cf.x, cf.y - 46, '[E] ADD FUEL', '#ffe294');
          } else if (cf.fuel < cf.maxFuel * 0.96 && inventory.wood > 0) {
            drawPrompt(cf.x, cf.y - 46, '[E] ADD WOOD', '#f0caa0');
          }
        }
      }

      // Crisp readable floating popups on top (high-contrast dark stroke + larger font!)
      ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = 0; i < floatingTexts.length; i++) {
        const ft = floatingTexts[i];
        const a = C.clamp(1 - ft.age / ft.life, 0, 1);
        ctx.globalAlpha = a;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(4, 9, 20, 0.94)';
        ctx.strokeText(ft.text, Math.round(ft.x), Math.round(ft.y));
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
      }
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = 1;
      // Crisp impact flash & smooth cinematic fade-in curtain
      if (screenFlash.alpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = screenFlash.alpha;
        ctx.fillStyle = screenFlash.color;
        ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
        ctx.restore();
      }
      if (fadeAlpha > 0.01) {
        ctx.fillStyle = `rgba(5, 10, 22, ${fadeAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
      }
      ctx.restore();
    }

    function tick(now) {
      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;
      totalTime += dt;
      if (fadeAlpha > 0) fadeAlpha = Math.max(0, fadeAlpha - dt * 2.2);
      if (screenFlash.alpha > 0) screenFlash.alpha = Math.max(0, screenFlash.alpha - dt * 1.6);

      if (mode === 'playing') {
        updatePlaying(dt);
      } else if (mode === 'title') {
        updateTitle(dt);
      } else {
        updateAmbient(dt * 0.3);
      }

      render();

      // Update continuous campfire, forest wind/crickets, and rain ambience!
      const cf = level && level.campfire ? level.campfire : null;
      const fireRatio = cf ? C.clamp(cf.fuel / cf.maxFuel, 0, 1) : 0;
      const fireProx = cf && player ? C.clamp(1 - C.dist(player.x, player.y, cf.x, cf.y) / 420, 0.25, 1) : 0.6;
      ui.sound.updateAmbience(dt, {
        active: mode === 'playing',
        fireRatio,
        fireProximity: fireProx,
        raining: Boolean(level && level.heavyRain),
        wind: level && level.windEnabled ? wind.x : 0.18
      });

      requestAnimationFrame(tick);
    }

    function handleKey(e, isDown) {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (isDown) ui.sound.unlock();

      if (code === 'KeyW' || code === 'ArrowUp') input.up = isDown;
      else if (code === 'KeyS' || code === 'ArrowDown') input.down = isDown;
      else if (code === 'KeyA' || code === 'ArrowLeft') input.left = isDown;
      else if (code === 'KeyD' || code === 'ArrowRight') input.right = isDown;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') input.sprint = isDown;
      else if (code === 'KeyC' || code === 'KeyK') input.defend = isDown;
      else if (isDown && !e.repeat) {
        if (code === 'KeyE') {
          if (mode === 'playing') handleInteractKey();
        } else if (code === 'Digit1') {
          if (mode === 'playing') useResourceAtCamp('wood');
        } else if (code === 'Digit2') {
          if (mode === 'playing') useResourceAtCamp('fuel');
        } else if (code === 'Digit3') {
          if (mode === 'playing') useResourceAtCamp('repair');
        } else if (code === 'Space') {
          if (mode === 'playing') triggerFlare();
          else if (mode === 'title') startNewGame();
          else if (mode === 'levelComplete' || mode === 'victory') startNight(currentNight + 1, false);
          else if (mode === 'gameOver') startNight(currentNight, true);
        } else if (code === 'KeyP' || code === 'Escape') {
          if (mode === 'levelSelect' || mode === 'instructions' || mode === 'settings') closeLevelSelect();
          else togglePause();
        } else if (code === 'KeyR' && (mode === 'paused' || mode === 'gameOver' || mode === 'levelComplete')) {
          startNight(currentNight, true);
        } else if (code === 'KeyF' && mode === 'playing') {
          stokeCampfire();
        } else if (code === 'KeyQ' && mode === 'playing') {
          if (player.flashlightRechargeLock) {
            addFloatingText(player.x, player.y - 18, 'RECHARGING...', '#96f0e8');
          } else {
            const on = player.toggleFlashlight();
            ui.sound.play('click');
            addFloatingText(player.x, player.y - 18, on ? 'LIGHT ON' : 'LIGHT OFF — REGEN', on ? '#ffe294' : '#96f0e8');
            syncHUD();
          }
        } else if (code === 'KeyM') {
          ui.setMuteIcon(ui.sound.toggleMute());
        } else if (code === 'Enter' && mode === 'title') {
          startNewGame();
        }
      }
    }

    window.addEventListener('keydown', (e) => handleKey(e, true));
    window.addEventListener('keyup', (e) => handleKey(e, false));
    window.addEventListener('blur', () => {
      clearMovementInputs();
    });

    // Auto-pause cleanly on desktop tab switch so campfire never burns down unseen!
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'playing') {
        setPaused(true);
      } else if (!document.hidden) {
        lastFrameTime = performance.now();
      }
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = screenToWorld(e.clientX, e.clientY);
      input.pointerX = pos.x;
      input.pointerY = pos.y;
      input.pointerActive = true;
    });

    canvas.addEventListener('pointerdown', (e) => {
      ui.sound.unlock();
      const pos = screenToWorld(e.clientX, e.clientY);
      input.pointerX = pos.x;
      input.pointerY = pos.y;
      input.pointerActive = true;
      if (e.button === 2) {
        e.preventDefault();
        input.defend = true;
        return;
      }
      if (e.button === 0 && mode === 'playing') {
        triggerFlare();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) {
        input.defend = false;
      }
    });

    window.addEventListener('resize', resizeCanvas);

    NW.getState = () => ({
      mode,
      currentNight,
      score,
      bestScore,
      progress: {
        unlockedUpTo: progress.unlockedUpTo,
        completed: [...progress.completed],
        levelBest: { ...progress.levelBest },
        levelRatings: { ...progress.levelRatings }
      },
      nightStats: { ...nightStats },
      player: player ? {
        x: Math.round(player.x),
        y: Math.round(player.y),
        hp: player.hp,
        oil: Math.round(player.oil),
        flares: player.flares,
        animState: player.animState,
        animFrame: player.animFrame,
        facing: player.facing,
        defending: player.defending,
        flashlightOn: player.flashlightOn,
        flashlightRecharging: player.flashlightRechargeLock,
        targetLocked: player.targetLocked
      } : null,
      gateOpen: level ? level.gate.open : false,
      tutorialStep: level && level.tutorialMode ? tutorial.step : 0,
      doubleTroubleWave: level && level.doubleTroubleMode ? doubleWave.index + 1 : 0,
      fogLevelWave: level && level.fogLevelMode ? tripleWave.index + 1 : 0,
      stormLevelMode: level ? Boolean(level.stormLevelMode) : false,
      sunriseMode: level ? Boolean(level.sunriseMode) : false,
      sunrisePhase: level && level.sunriseMode ? sunriseState.phase : 0,
      heavyRain: level ? Boolean(level.heavyRain) : false,
      windX: Number(wind.x.toFixed(2)),
      defencePoints: level && level.defencePoints ? level.defencePoints.map((d) => ({ label: d.label, hp: Math.round(d.hp) })) : [],
      thickFog: level ? Boolean(level.thickFog) : false,
      emergencyLanternsLit: level && level.emergencyLanterns ? level.emergencyLanterns.filter((l) => l.lit).length : 0,
      movingHazards: level && level.movingHazards ? level.movingHazards.map((m) => ({ x: Math.round(m.x), y: Math.round(m.y) })) : [],
      survivalRemaining: level && level.survivalSeconds > 0 ? Math.max(0, Math.round(level.survivalSeconds - elapsedNight)) : null,
      inventory: { ...inventory },
      campfire: level && level.campfire ? {
        hp: Math.round(level.campfire.hp),
        maxHp: level.campfire.maxHp,
        fuel: Math.round(level.campfire.fuel),
        maxFuel: level.campfire.maxFuel
      } : null,
      enemies: enemies.map((e) => ({
        type: e.type,
        approach: e.approach,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: Number(e.hp.toFixed(2)),
        state: e.banished ? 'banished' : e.state
      })),
      counts: level ? NW.Resources.getCounts(level.braziers, level.resources) : null
    });

    resizeCanvas();
    returnToTitle();
    lastFrameTime = performance.now();
    requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.NightWatch = window.NightWatch || {});
