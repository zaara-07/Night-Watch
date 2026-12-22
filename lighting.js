(function (NW) {
  'use strict';

  const C = NW.Collision;

  /**
   * Builds a smooth raycast visibility fan polygon for a directional cone or full circle.
   */
  function traceFan(ox, oy, startAngle, endAngle, range, steps, occluders) {
    const pts = [];
    const span = endAngle - startAngle;
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + (span * i) / steps;
      const hit = C.raycastWalls(ox, oy, a, range, occluders);
      pts.push(hit);
    }
    return pts;
  }

  function tracePolygonPath(ctx, ox, oy, pts, closeToOrigin) {
    ctx.beginPath();
    if (closeToOrigin) {
      ctx.moveTo(ox, oy);
      for (let i = 0; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
    } else if (pts.length > 0) {
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
    }
  }

  function createLightingEngine() {
    const lightCanvas = document.createElement('canvas');
    lightCanvas.width = C.WORLD_W;
    lightCanvas.height = C.WORLD_H;
    const lctx = lightCanvas.getContext('2d');

    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = C.WORLD_W;
    tintCanvas.height = C.WORLD_H;
    const tctx = tintCanvas.getContext('2d');

    /**
     * Computes live lantern intensity/flicker factor based on oil and time.
     */
    function getLanternFlicker(player, time) {
      const ratio = player.oil / player.maxOil;
      const base = Math.sin(time * 9.3) * 0.025 + Math.sin(time * 23.1) * 0.015;
      if (ratio <= 0.01) return 0.14;
      if (ratio < 0.25) {
        const sputter = Math.sin(time * 34) * 0.12 + (Math.sin(time * 7.5) > 0.72 ? -0.22 : 0);
        return C.clamp(0.42 + ratio * 1.8 + base + sputter, 0.18, 1);
      }
      return C.clamp(0.95 + base, 0.85, 1.05);
    }

    /**
     * Draws warm additive ground light pools + cuts out darkness using offscreen buffers.
     */
    function render(mainCtx, state) {
      const { player, level, braziers, gate, resources, flares, time, dawnProgress } = state;
      const occluders = level.occluders;

      const oilRatio = C.clamp(player.oil / player.maxOil, 0, 1);
      const flicker = getLanternFlicker(player, time);

      // Ambient darkness softens slightly as braziers are lit (dawn approaches).
      const darknessAlpha = C.clamp(0.90 - dawnProgress * 0.24 - (state.mode === 'title' ? 0.12 : 0), 0.56, 0.92);

      // ---- 1. Prepare darkness mask ----
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, C.WORLD_W, C.WORLD_H);
      // Cool indigo-midnight darkness rather than flat pure black.
      const rCol = Math.round(C.lerp(7, 20, dawnProgress));
      const gCol = Math.round(C.lerp(10, 24, dawnProgress));
      const bCol = Math.round(C.lerp(20, 42, dawnProgress));
      lctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${darknessAlpha.toFixed(3)})`;
      lctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);

      // Prepare warm/cool additive color bloom layer
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, C.WORLD_W, C.WORLD_H);

      // Use destination-out to carve light out of the darkness mask
      lctx.globalCompositeOperation = 'destination-out';

      // Moonlight subtle rim over the whole courtyard on later dawn progress
      if (state.mode === 'title') {
        const titleGlow = lctx.createRadialGradient(
          C.WORLD_W * 0.5, C.WORLD_H * 0.5, 40,
          C.WORLD_W * 0.5, C.WORLD_H * 0.5, 460
        );
        titleGlow.addColorStop(0, 'rgba(255,255,255,0.42)');
        titleGlow.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = titleGlow;
        lctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
      }

      // ---- 2. Lit Braziers ----
      for (let i = 0; i < braziers.length; i++) {
        const b = braziers[i];
        const pulse = Math.sin(time * 7.2 + b.seed) * 0.04 + Math.sin(time * 17.5 + b.seed * 2) * 0.02;
        if (b.lit) {
          const rad = (148 + pulse * 130);
          const fan = traceFan(b.x, b.y, 0, Math.PI * 2, rad, 48, occluders);
          lctx.save();
          tracePolygonPath(lctx, b.x, b.y, fan, false);
          lctx.clip();
          const g = lctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, rad);
          g.addColorStop(0, 'rgba(255,255,255,1)');
          g.addColorStop(0.5, 'rgba(255,255,255,0.82)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          lctx.fillStyle = g;
          lctx.beginPath();
          lctx.arc(b.x, b.y, rad, 0, Math.PI * 2);
          lctx.fill();
          lctx.restore();

          // Warm amber glow onto bloom layer
          tctx.save();
          tracePolygonPath(tctx, b.x, b.y, fan, false);
          tctx.clip();
          const tg = tctx.createRadialGradient(b.x, b.y, 6, b.x, b.y, rad);
          tg.addColorStop(0, 'rgba(255, 200, 105, 0.34)');
          tg.addColorStop(0.55, 'rgba(240, 132, 48, 0.14)');
          tg.addColorStop(1, 'rgba(240, 132, 48, 0)');
          tctx.fillStyle = tg;
          tctx.beginPath();
          tctx.arc(b.x, b.y, rad, 0, Math.PI * 2);
          tctx.fill();
          tctx.restore();
        } else {
          // Faint beckoning ember/moonlight ring so players can spot unlit braziers
          const hintRad = 52 + Math.sin(time * 3.1 + b.seed) * 6;
          const g = lctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, hintRad);
          g.addColorStop(0, 'rgba(255,255,255,0.42)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          lctx.fillStyle = g;
          lctx.beginPath();
          lctx.arc(b.x, b.y, hintRad, 0, Math.PI * 2);
          lctx.fill();
        }
      }

      // ---- 3. Collectible Resource Halos ----
      for (let i = 0; i < resources.length; i++) {
        const res = resources[i];
        if (res.collected) continue;
        const bob = Math.sin(time * 4 + res.seed) * 5;
        const rad = (res.type === 'key' ? 58 : 44) + bob;
        const g = lctx.createRadialGradient(res.x, res.y, 2, res.x, res.y, rad);
        g.addColorStop(0, res.type === 'key' ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.48)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(res.x, res.y, rad, 0, Math.PI * 2);
        lctx.fill();
      }

      // ---- 4. Dawn Gate Glow ----
      if (gate) {
        const gx = gate.x + gate.w * 0.5;
        const gy = gate.y + gate.h * 0.5;
        const gradRad = gate.open ? 140 + Math.sin(time * 4.5) * 10 : 66;
        const g = lctx.createRadialGradient(gx, gy, 8, gx, gy, gradRad);
        g.addColorStop(0, gate.open ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.34)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(gx, gy, gradRad, 0, Math.PI * 2);
        lctx.fill();

        if (gate.open) {
          const tg = tctx.createRadialGradient(gx, gy, 8, gx, gy, gradRad);
          tg.addColorStop(0, 'rgba(180, 245, 226, 0.36)');
          tg.addColorStop(0.55, 'rgba(255, 224, 150, 0.16)');
          tg.addColorStop(1, 'rgba(255, 224, 150, 0)');
          tctx.fillStyle = tg;
          tctx.beginPath();
          tctx.arc(gx, gy, gradRad, 0, Math.PI * 2);
          tctx.fill();
        }
      }

      // ---- 5. Player Lantern Halo & Directional Raycast Cone ----
      if (player) {
        const lanternX = player.getLanternX();
        const lanternY = player.getLanternY();

        // Ambient radial aura around player (always keeps player readable)
        const auraRad = C.lerp(46, 108, oilRatio) * (0.85 + 0.15 * flicker);
        const auraFan = traceFan(player.x, player.y, 0, Math.PI * 2, auraRad, 32, occluders);
        lctx.save();
        tracePolygonPath(lctx, player.x, player.y, auraFan, false);
        lctx.clip();
        const ag = lctx.createRadialGradient(player.x, player.y, 6, player.x, player.y, auraRad);
        ag.addColorStop(0, 'rgba(255,255,255,0.98)');
        ag.addColorStop(0.55, oilRatio > 0.01 ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.34)');
        ag.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = ag;
        lctx.beginPath();
        lctx.arc(player.x, player.y, auraRad, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();

        // Directional lantern beam (only strong while oil remains)
        if (oilRatio > 0.01) {
          const coneRange = player.getLanternRange() * flicker;
          const halfCone = player.lanternHalfCone;
          const startA = player.aimAngle - halfCone;
          const endA = player.aimAngle + halfCone;
          const coneFan = traceFan(lanternX, lanternY, startA, endA, coneRange, 40, occluders);

          lctx.save();
          tracePolygonPath(lctx, lanternX, lanternY, coneFan, true);
          lctx.clip();
          const cg = lctx.createRadialGradient(lanternX, lanternY, 4, lanternX, lanternY, coneRange);
          cg.addColorStop(0, 'rgba(255,255,255,1)');
          cg.addColorStop(0.62, 'rgba(255,255,255,0.9)');
          cg.addColorStop(1, 'rgba(255,255,255,0)');
          lctx.fillStyle = cg;
          lctx.beginPath();
          lctx.arc(lanternX, lanternY, coneRange, 0, Math.PI * 2);
          lctx.fill();
          lctx.restore();

          // Warm golden beam tint on additive canvas
          tctx.save();
          tracePolygonPath(tctx, lanternX, lanternY, coneFan, true);
          tctx.clip();
          const tg = tctx.createRadialGradient(lanternX, lanternY, 2, lanternX, lanternY, coneRange);
          tg.addColorStop(0, 'rgba(255, 226, 154, 0.36)');
          tg.addColorStop(0.48, 'rgba(247, 173, 72, 0.17)');
          tg.addColorStop(1, 'rgba(240, 128, 38, 0)');
          tctx.fillStyle = tg;
          tctx.beginPath();
          tctx.arc(lanternX, lanternY, coneRange, 0, Math.PI * 2);
          tctx.fill();
          tctx.restore();
        }
      }

      // ---- 6. Active Flare Pulses ----
      for (let i = 0; i < flares.length; i++) {
        const f = flares[i];
        const alpha = C.clamp(1 - f.age / f.duration, 0, 1);
        const rad = f.radius;
        const g = lctx.createRadialGradient(f.x, f.y, rad * 0.1, f.x, f.y, rad);
        g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
        g.addColorStop(0.75, `rgba(255,255,255,${(alpha * 0.75).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
        lctx.fill();

        const tg = tctx.createRadialGradient(f.x, f.y, 8, f.x, f.y, rad);
        tg.addColorStop(0, `rgba(255, 244, 196, ${(alpha * 0.55).toFixed(3)})`);
        tg.addColorStop(0.6, `rgba(255, 192, 82, ${(alpha * 0.28).toFixed(3)})`);
        tg.addColorStop(1, 'rgba(255, 140, 42, 0)');
        tctx.fillStyle = tg;
        tctx.beginPath();
        tctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
        tctx.fill();
      }

      // Composite darkness over the scene
      mainCtx.drawImage(lightCanvas, 0, 0);

      // Composite warm additive bloom
      mainCtx.save();
      mainCtx.globalCompositeOperation = 'lighter';
      mainCtx.drawImage(tintCanvas, 0, 0);
      mainCtx.restore();

      // Subtle edge vignette for depth
      const vig = mainCtx.createRadialGradient(
        C.WORLD_W * 0.5, C.WORLD_H * 0.5, C.WORLD_H * 0.34,
        C.WORLD_W * 0.5, C.WORLD_H * 0.5, C.WORLD_W * 0.64
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 6, 12, 0.42)');
      mainCtx.fillStyle = vig;
      mainCtx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
    }

    return {
      render,
      getLanternFlicker
    };
  }

  NW.Lighting = {
    createLightingEngine
  };
})(window.NightWatch = window.NightWatch || {});
