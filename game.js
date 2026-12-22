(function (NW) {
  'use strict';

  const C = NW.Collision;
  const BEST_SCORE_KEY = 'nightwatch_best_score_v1';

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

    let mode = 'title'; // title | playing | paused | levelComplete | victory | gameOver
    let currentNight = 1;
    let level = null;
    let player = null;
    let enemies = [];
    let flares = [];
    let particles = [];
    let floatingTexts = [];
    let fireflies = [];

    let score = 0;
    let nightStartScore = 0;
    let bestScore = loadBestScore();
    let elapsedNight = 0;
    let totalTime = 0;
    let shakeTime = 0;
    let shakeIntensity = 0;
    let lastFrameTime = performance.now();

    const input = {
      up: false,
      down: false,
      left: false,
      right: false,
      sprint: false,
      pointerActive: false,
      pointerX: C.WORLD_W * 0.5,
      pointerY: C.WORLD_H * 0.5
    };

    const ui = NW.UI.createUI({
      onStart: startNewGame,
      onResume: () => setPaused(false),
      onRestartLevel: () => startNight(currentNight, true),
      onReturnTitle: returnToTitle,
      onNextNight: () => startNight(currentNight + 1, false),
      onTogglePause: togglePause,
      onFlare: triggerFlare,
      onTouchInput(key, active) {
        if (key in input) input[key] = active;
      }
    });

    // ---- Ambient Fireflies ----
    function spawnFireflies() {
      fireflies = [];
      for (let i = 0; i < 22; i++) {
        fireflies.push({
          x: 60 + Math.random() * (C.WORLD_W - 120),
          y: 60 + Math.random() * (C.WORLD_H - 120),
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14,
          phase: Math.random() * Math.PI * 2,
          size: 1.2 + Math.random() * 1.4
        });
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
          size: 1.8 + Math.random() * 2.6,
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
        color: color || '#ffe29a',
        age: 0,
        life: 1.05
      });
    }

    function shake(intensity, duration) {
      shakeIntensity = Math.max(shakeIntensity, intensity);
      shakeTime = Math.max(shakeTime, duration);
    }

    // ---- Responsive Canvas Sizing (HiDPI crisp single-screen fit) ----
    function resizeCanvas() {
      const rect = stage.getBoundingClientRect();
      const pad = window.innerWidth <= 780 ? 12 : 20;
      const availW = Math.max(240, rect.width - pad);
      const availH = Math.max(180, rect.height - pad);
      const aspect = C.WORLD_W / C.WORLD_H;

      let cssW = availW;
      let cssH = cssW / aspect;
      if (cssH > availH) {
        cssH = availH;
        cssW = cssH * aspect;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${Math.floor(cssW)}px`;
      canvas.style.height = `${Math.floor(cssH)}px`;
      canvas.width = Math.floor(C.WORLD_W * dpr);
      canvas.height = Math.floor(C.WORLD_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      enemies = level.enemies.map((def) => NW.Enemies.createEnemy(def));
      flares = [];
      particles = [];
      floatingTexts = [];
      elapsedNight = 0;
      if (!keepScore) {
        score = 0;
      }
      spawnFireflies();
      syncHUD();
    }

    function startNewGame() {
      score = 0;
      startNight(1, false);
    }

    function startNight(nightNum, isRetry) {
      if (isRetry) {
        score = nightStartScore;
      } else {
        nightStartScore = score;
      }
      loadNightState(nightNum, true);
      mode = 'playing';
      ui.setMode('playing');
      ui.showToast(`NIGHT ${level.roman} — ${level.name.toUpperCase()}`, 2400);
      canvas.focus({ preventScroll: true });
      syncHUD();
    }

    function returnToTitle() {
      loadNightState(1, false);
      // Light first brazier gently on the title scene for cozy ambiance
      if (level.braziers[0]) level.braziers[0].lit = true;
      mode = 'title';
      ui.setMode('title');
      syncHUD();
    }

    function setPaused(paused) {
      if (paused && mode === 'playing') {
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

      // Stun and knock back every enemy within range!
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

      addParticles(player.x, player.y, 26, '#ffe59c', 60, 210, 0.35, 0.85);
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
      ui.updateHUD({
        roman: level.roman,
        hp: player.hp,
        maxHp: player.maxHp,
        oil: player.oil,
        maxOil: player.maxOil,
        flares: player.flares,
        maxFlares: player.maxFlares,
        litBraziers: counts.litBraziers,
        totalBraziers: counts.totalBraziers,
        keysCollected: counts.keysCollected,
        totalKeys: counts.totalKeys,
        dawnProgress: getDawnProgress(),
        score,
        bestScore
      });
    }

    function handleNightCleared() {
      const timeBonus = Math.max(50, Math.round((level.parSeconds - elapsedNight) * 4));
      const oilBonus = Math.round(player.oil * 2);
      const hpBonus = player.hp * 75;
      const bonus = timeBonus + oilBonus + hpBonus;
      score += bonus;
      if (score > bestScore) {
        bestScore = score;
        saveBestScore(bestScore);
      }
      ui.sound.play('victory');
      syncHUD();

      if (currentNight === NW.Levels.TOTAL_CAMPAIGN_NIGHTS) {
        mode = 'victory';
        ui.showVictory({
          nightsCleared: currentNight,
          hp: player.hp,
          maxHp: player.maxHp,
          score,
          bestScore
        });
      } else {
        mode = 'levelComplete';
        ui.showLevelComplete(level, {
          elapsed: elapsedNight,
          oil: player.oil,
          bonus,
          score
        });
      }
    }

    function handleGameOver(reason) {
      if (score > bestScore) {
        bestScore = score;
        saveBestScore(bestScore);
      }
      const counts = NW.Resources.getCounts(level.braziers, level.resources);
      mode = 'gameOver';
      ui.sound.play('gameOver');
      ui.showGameOver(reason, {
        roman: level.roman,
        litBraziers: counts.litBraziers,
        totalBraziers: counts.totalBraziers,
        score,
        bestScore
      });
      syncHUD();
    }

    // ---- Simulation Update ----
    function updateAmbient(dt) {
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        f.phase += dt * 2.4;
        f.x += (f.vx + Math.sin(f.phase * 0.7) * 8) * dt;
        f.y += (f.vy + Math.cos(f.phase * 0.6) * 8) * dt;
        if (f.x < 40) f.vx = Math.abs(f.vx);
        if (f.x > C.WORLD_W - 40) f.vx = -Math.abs(f.vx);
        if (f.y < 40) f.vy = Math.abs(f.vy);
        if (f.y > C.WORLD_H - 40) f.vy = -Math.abs(f.vy);
      }

      // Embers rising from lit braziers
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        if (b.lit && Math.random() < dt * 8.5) {
          particles.push({
            x: b.x + (Math.random() - 0.5) * 10,
            y: b.y - 4,
            vx: (Math.random() - 0.5) * 18,
            vy: -22 - Math.random() * 28,
            color: Math.random() > 0.4 ? '#ffbe55' : '#ff7b33',
            size: 1.4 + Math.random() * 1.8,
            age: 0,
            life: 0.6 + Math.random() * 0.6
          });
        }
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
        p.vx *= Math.pow(0.18, dt);
        p.vy *= Math.pow(0.18, dt);
      }

      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.age += dt;
        ft.y -= 28 * dt;
        if (ft.age >= ft.life) floatingTexts.splice(i, 1);
      }
    }

    function updatePlaying(dt) {
      elapsedNight += dt;

      // Check if player stands inside any lit brazier sanctuary
      let inLitBrazier = false;
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        const d = C.dist(player.x, player.y, b.x, b.y);
        if (b.lit && d < 96) {
          inLitBrazier = true;
        }
      }

      player.update(dt, input, level.walls, inLitBrazier);

      // Update braziers lighting progress
      let justChangedObjective = false;
      for (let i = 0; i < level.braziers.length; i++) {
        const b = level.braziers[i];
        if (b.lit) continue;
        const d = C.dist(player.x, player.y, b.x, b.y);
        if (d <= b.interactRadius) {
          b.progress = Math.min(1, b.progress + dt * 1.45);
          if (b.progress >= 1) {
            b.lit = true;
            score += 150;
            player.oil = Math.min(player.maxOil, player.oil + 12);
            addParticles(b.x, b.y, 24, '#ffd478', 40, 150, 0.35, 0.9);
            addFloatingText(b.x, b.y - 22, '+150 LIT!', '#ffe29a');
            shake(4.5, 0.18);
            ui.sound.play('ignite');
            justChangedObjective = true;
          }
        } else if (b.progress > 0) {
          b.progress = Math.max(0, b.progress - dt * 0.9);
        }
      }

      // Collect resources
      for (let i = 0; i < level.resources.length; i++) {
        const res = level.resources[i];
        if (res.collected) continue;
        if (C.circlesOverlap(player.x, player.y, player.radius, res.x, res.y, res.radius + 4)) {
          res.collected = true;
          if (res.type === 'oil') {
            player.oil = Math.min(player.maxOil, player.oil + 42);
            score += 50;
            ui.sound.play('oil');
            addParticles(res.x, res.y, 12, '#ffca6b', 25, 85, 0.25, 0.55);
            addFloatingText(res.x, res.y - 14, '+OIL', '#ffe29a');
          } else if (res.type === 'key') {
            score += 200;
            ui.sound.play('key');
            addParticles(res.x, res.y, 18, '#8af0e6', 35, 115, 0.3, 0.7);
            addFloatingText(res.x, res.y - 14, '+200 KEY', '#9ff7ee');
            justChangedObjective = true;
          } else if (res.type === 'flare') {
            player.flares = Math.min(player.maxFlares, player.flares + 1);
            score += 75;
            ui.sound.play('flarePickup');
            addParticles(res.x, res.y, 12, '#ff9966', 25, 90, 0.25, 0.6);
            addFloatingText(res.x, res.y - 14, '+1 FLARE', '#ffd1a8');
          } else if (res.type === 'elixir') {
            if (player.hp < player.maxHp) {
              player.hp++;
              addFloatingText(res.x, res.y - 14, '+1 VIT', '#ffadb5');
            } else {
              score += 120;
              addFloatingText(res.x, res.y - 14, '+120', '#ffadb5');
            }
            ui.sound.play('elixir');
            addParticles(res.x, res.y, 14, '#f0767e', 25, 95, 0.25, 0.65);
          }
        }
      }

      // Check Dawn Gate unlock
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

      // Check win condition at open Dawn Gate
      if (level.gate.open && C.pointInRect(player.x, player.y, level.gate)) {
        handleNightCleared();
        return;
      }

      // Active flare pulse rings
      for (let i = flares.length - 1; i >= 0; i--) {
        const f = flares[i];
        f.age += dt;
        const t = C.clamp(f.age / f.duration, 0, 1);
        f.radius = C.lerp(18, f.maxRadius, 1 - Math.pow(1 - t, 3));
        if (f.age >= f.duration) flares.splice(i, 1);
      }

      // Update enemies
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const result = e.update(dt, player, level, level.braziers, totalTime);
        if (result.oilDrain > 0) {
          player.oil = Math.max(0, player.oil - result.oilDrain);
        }
        if (result.hitPlayer && player.invulnTimer <= 0) {
          player.hp -= 1;
          player.invulnTimer = 1.6;
          // Knock enemy & player slightly apart
          const dx = player.x - e.x;
          const dy = player.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          player.vx = (dx / d) * 195;
          player.vy = (dy / d) * 195;
          e.vx = -(dx / d) * 140;
          e.vy = -(dy / d) * 140;
          e.stunTimer = 1.0;

          addParticles(player.x, player.y, 18, '#e0525c', 45, 160, 0.25, 0.7);
          addFloatingText(player.x, player.y - 18, '-1 VIT', '#ff8b94');
          shake(8, 0.3);
          ui.sound.play('damage');

          if (player.hp <= 0) {
            handleGameOver('A shadow creature claimed the watchman.');
            return;
          }
        }
      }

      // Soft warning if lantern runs dry
      if (player.oil <= 0.01 && Math.floor(totalTime * 1.5) !== Math.floor((totalTime - dt) * 1.5)) {
        addFloatingText(player.x, player.y - 20, 'OUT OF OIL!', '#ff9666');
      }

      if (shakeTime > 0) {
        shakeTime = Math.max(0, shakeTime - dt);
        if (shakeTime === 0) shakeIntensity = 0;
      }

      updateAmbient(dt);
      syncHUD();
    }

    function updateTitle(dt) {
      // Gentle living courtyard preview behind the title screen
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].update(dt, {
          x: -999,
          y: -999,
          oil: 0,
          maxOil: 100,
          radius: 1,
          aimAngle: 0,
          lanternHalfCone: 0.4,
          getLanternX: () => -999,
          getLanternY: () => -999,
          getLanternRange: () => 0
        }, level, level.braziers, totalTime);
      }
      // Subtle lantern breathing sway on title screen
      player.aimAngle = -Math.PI * 0.35 + Math.sin(totalTime * 0.65) * 0.42;
      updateAmbient(dt);
    }

    // ---- Render ----
    function render() {
      ctx.save();

      if (shakeTime > 0 && shakeIntensity > 0) {
        const sx = (Math.random() - 0.5) * shakeIntensity * 2;
        const sy = (Math.random() - 0.5) * shakeIntensity * 2;
        ctx.translate(sx, sy);
      }

      // 1. Static stone courtyard backdrop
      ctx.drawImage(level.backdropCanvas, 0, 0);

      // 2. Dawn Gate threshold
      NW.Resources.drawGate(ctx, level.gate, totalTime);

      // 3. Collectibles & Braziers
      NW.Resources.drawResources(ctx, level.resources, totalTime);
      NW.Resources.drawBraziers(ctx, level.braziers, totalTime, mode === 'playing' ? player : null);

      // 4. Enemy bodies (lit naturally underneath the darkness mask)
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].drawBody(ctx, totalTime);
      }

      // 5. Player Watchman
      player.draw(ctx, totalTime);

      // 6. Active Flare expanding shockwave ring
      for (let i = 0; i < flares.length; i++) {
        const f = flares[i];
        const alpha = C.clamp(1 - f.age / f.duration, 0, 1);
        ctx.strokeStyle = `rgba(255, 232, 165, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 4 * alpha + 1;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 7. Dynamic Lighting & Raycast Shadows
      lighting.render(ctx, {
        mode,
        player,
        level,
        braziers: level.braziers,
        gate: level.gate,
        resources: level.resources,
        flares,
        time: totalTime,
        dawnProgress: getDawnProgress()
      });

      // 8. Menacing Eye Glints (visible through darkness for thrilling stealth!)
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].drawEyes(ctx, totalTime);
      }

      // 9. Ambient Fireflies & Embers (drawn on top so they glow crisply!)
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        const a = 0.25 + Math.sin(f.phase) * 0.25;
        ctx.fillStyle = `rgba(255, 232, 155, ${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = C.clamp(1 - p.age / p.life, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 10. Floating diegetic popups
      ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < floatingTexts.length; i++) {
        const ft = floatingTexts[i];
        const a = C.clamp(1 - ft.age / ft.life, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    }

    // ---- Main Loop ----
    function tick(now) {
      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;
      totalTime += dt;

      if (mode === 'playing') {
        updatePlaying(dt);
      } else if (mode === 'title') {
        updateTitle(dt);
      } else {
        updateAmbient(dt * 0.25);
      }

      render();
      requestAnimationFrame(tick);
    }

    // ---- Input Events ----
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
      else if (isDown && !e.repeat) {
        if (code === 'Space') {
          if (mode === 'playing') triggerFlare();
          else if (mode === 'title') startNewGame();
          else if (mode === 'levelComplete' || mode === 'victory') startNight(currentNight + 1, false);
          else if (mode === 'gameOver') startNight(currentNight, true);
        } else if (code === 'KeyP' || code === 'Escape') {
          togglePause();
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
      input.up = input.down = input.left = input.right = input.sprint = false;
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = screenToWorld(e.clientX, e.clientY);
      input.pointerX = pos.x;
      input.pointerY = pos.y;
      input.pointerActive = true;
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      ui.sound.unlock();
      const pos = screenToWorld(e.clientX, e.clientY);
      input.pointerX = pos.x;
      input.pointerY = pos.y;
      input.pointerActive = true;
      if (mode === 'playing') {
        triggerFlare();
      }
    });

    window.addEventListener('resize', resizeCanvas);

    // Debug/inspection accessor
    NW.getState = () => ({
      mode,
      currentNight,
      score,
      bestScore,
      player: player ? { x: Math.round(player.x), y: Math.round(player.y), hp: player.hp, oil: Math.round(player.oil), flares: player.flares } : null,
      gateOpen: level ? level.gate.open : false,
      counts: level ? NW.Resources.getCounts(level.braziers, level.resources) : null
    });

    // Boot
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
