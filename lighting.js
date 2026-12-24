(function (NW) {
  'use strict';

  const C = NW.Collision;

  // Pre-allocated flat ray buffer eliminates hundreds of per-frame object allocations for silky 60 FPS!
  const MAX_RAY_STEPS = 64;
  const fanX = new Float32Array(MAX_RAY_STEPS + 1);
  const fanY = new Float32Array(MAX_RAY_STEPS + 1);

  function traceFan(ox, oy, startAngle, endAngle, range, steps, occluders) {
    const count = Math.min(steps, MAX_RAY_STEPS);
    const span = endAngle - startAngle;
    for (let i = 0; i <= count; i++) {
      const a = startAngle + (span * i) / count;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let closest = range;
      for (let j = 0; j < occluders.length; j++) {
        const t = C.rayVsRect(ox, oy, dx, dy, closest, occluders[j]);
        if (t < closest) closest = t;
      }
      fanX[i] = ox + dx * closest;
      fanY[i] = oy + dy * closest;
    }
    return count + 1;
  }

  function tracePolygonPath(ctx, ox, oy, ptCount, closeToOrigin) {
    ctx.beginPath();
    if (closeToOrigin) {
      ctx.moveTo(ox, oy);
      for (let i = 0; i < ptCount; i++) {
        ctx.lineTo(fanX[i], fanY[i]);
      }
      ctx.closePath();
    } else if (ptCount > 0) {
      ctx.moveTo(fanX[0], fanY[0]);
      for (let i = 1; i < ptCount; i++) {
        ctx.lineTo(fanX[i], fanY[i]);
      }
      ctx.closePath();
    }
  }

  /**
   * Renders stepped pixel-art radial light rings onto a target context for an authentic retro glow.
   */
  function drawSteppedGlow(ctx, x, y, maxR, colorStops) {
    for (let i = colorStops.length - 1; i >= 0; i--) {
      const stop = colorStops[i];
      ctx.fillStyle = stop.color;
      ctx.beginPath();
      ctx.arc(Math.round(x), Math.round(y), Math.round(maxR * stop.r), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function createLightingEngine() {
    // Low-res native pixel-art lighting buffers (480x280 -> 2x crisp pixel scaling!)
    const PW = C.WORLD_W / 2;
    const PH = C.WORLD_H / 2;

    const lightCanvas = document.createElement('canvas');
    lightCanvas.width = PW;
    lightCanvas.height = PH;
    const lctx = lightCanvas.getContext('2d');
    lctx.imageSmoothingEnabled = false;

    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = PW;
    tintCanvas.height = PH;
    const tctx = tintCanvas.getContext('2d');
    tctx.imageSmoothingEnabled = false;

    function getLanternFlicker(player, time) {
      const ratio = player.oil / player.maxOil;
      const base = Math.sin(time * 9.3) * 0.03 + Math.sin(time * 22.7) * 0.018;
      if (ratio <= 0.01) return 0.14;
      if (ratio < 0.25) {
        const sputter = Math.sin(time * 32) * 0.12 + (Math.sin(time * 7.5) > 0.72 ? -0.22 : 0);
        return C.clamp(0.42 + ratio * 1.8 + base + sputter, 0.18, 1);
      }
      return C.clamp(0.95 + base, 0.85, 1.05);
    }

    /**
     * Renders lighting directly onto a 480x280 pixel-art frame context (coords halved inside).
     */
    function render(mainCtx, state) {
      const { player, level, braziers, gate, resources, flares, time, dawnProgress } = state;
      const occluders = level.occluders;

      const oilRatio = C.clamp(player.oil / player.maxOil, 0, 1);
      const flicker = getLanternFlicker(player, time);

      // Bright luminous moonlit-blue night forest (higher clarity & contrast without altering gameplay!)
      const fogBoost = level.thickFog ? 0.08 : 0;
      const visScale = level.visibilityScale || 1.0;
      const sunriseAmt = state.sunriseGlow || 0; // 0 in deep night -> 1 at 6:00 AM sunrise!
      const darknessAlpha = C.clamp(
        0.60 + fogBoost - dawnProgress * 0.14 - sunriseAmt * 0.36 - (state.mode === 'title' ? 0.12 : 0),
        0.22,
        0.72
      );
      const rCol = Math.round(C.lerp(C.lerp(13, 28, dawnProgress), 162, sunriseAmt));
      const gCol = Math.round(C.lerp(C.lerp(28, 46, dawnProgress), 96, sunriseAmt));
      const bCol = Math.round(C.lerp(C.lerp(58, 86, dawnProgress), 78, sunriseAmt));

      lctx.save();
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, PW, PH);
      lctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${darknessAlpha.toFixed(3)})`;
      lctx.fillRect(0, 0, PW, PH);
      lctx.scale(0.5, 0.5);

      tctx.save();
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, PW, PH);
      tctx.scale(0.5, 0.5);

      lctx.globalCompositeOperation = 'destination-out';

      // Subtle moonlit break over central clearing on title screen
      if (state.mode === 'title') {
        drawSteppedGlow(lctx, C.WORLD_W * 0.5, C.WORLD_H * 0.5, 430, [
          { r: 0.45, color: 'rgba(255,255,255,0.42)' },
          { r: 0.72, color: 'rgba(255,255,255,0.22)' },
          { r: 1.0, color: 'rgba(255,255,255,0.08)' }
        ]);
      }

      // ---- 1. Central Roaring Campfire (unstable wind-whipped flicker in storms!) ----
      if (level.campfire) {
        const cf = level.campfire;
        const fuelRatio = C.clamp(cf.fuel / cf.maxFuel, 0, 1);
        const fStep = Math.floor(time * (level.unstableFire ? 18 : (fuelRatio > 0.3 ? 10 : 16)));
        let cfFlick = Math.sin(fStep * 1.9) * 0.045 + Math.cos(fStep * 3.1) * 0.025;
        let gustDip = 1.0;
        if (level.unstableFire) {
          // Dramatic wind-gust instability dips campfire warmth briefly!
          const gust = Math.sin(time * 2.1) * Math.sin(time * 5.7);
          gustDip = C.clamp(0.84 + gust * 0.24, 0.58, 1.06);
          cfFlick += Math.sin(fStep * 4.3) * 0.08;
        }
        const cfRad = Math.max(44, C.lerp(56, 232 * visScale * gustDip, Math.pow(fuelRatio, 0.68)) + cfFlick * 130);
        const cfFan = traceFan(cf.x, cf.y, 0, Math.PI * 2, cfRad, 52, occluders);

        lctx.save();
        tracePolygonPath(lctx, cf.x, cf.y, cfFan, false);
        lctx.clip();
        drawSteppedGlow(lctx, cf.x, cf.y, cfRad, [
          { r: 0.34, color: 'rgba(255,255,255,1)' },
          { r: 0.56, color: 'rgba(255,255,255,0.88)' },
          { r: 0.78, color: 'rgba(255,255,255,0.52)' },
          { r: 1.0, color: 'rgba(255,255,255,0.18)' }
        ]);
        lctx.restore();

        // Stepped warm orange-gold campfire bloom (briefly flares crimson when damaged!)
        const isHit = cf.damageFlash > 0;
        tctx.save();
        tracePolygonPath(tctx, cf.x, cf.y, cfFan, false);
        tctx.clip();
        drawSteppedGlow(tctx, cf.x, cf.y, cfRad, isHit ? [
          { r: 0.35, color: 'rgba(255, 110, 90, 0.36)' },
          { r: 0.68, color: 'rgba(220, 48, 56, 0.22)' },
          { r: 1.0, color: 'rgba(140, 28, 36, 0.10)' }
        ] : [
          { r: 0.28, color: `rgba(255, 232, 146, ${(0.34 * (0.45 + fuelRatio * 0.55)).toFixed(3)})` },
          { r: 0.52, color: `rgba(255, 162, 56, ${(0.26 * (0.45 + fuelRatio * 0.55)).toFixed(3)})` },
          { r: 0.78, color: `rgba(240, 108, 32, ${(0.17 * (0.45 + fuelRatio * 0.55)).toFixed(3)})` },
          { r: 1.0, color: `rgba(196, 78, 24, ${(0.09 * (0.45 + fuelRatio * 0.55)).toFixed(3)})` }
        ]);
        tctx.restore();
      }

      // ---- 2. Forest Trail Braziers ----
      for (let i = 0; i < braziers.length; i++) {
        const b = braziers[i];
        const pulse = Math.sin(Math.floor(time * 9) * 1.4 + b.seed) * 0.04;
        if (b.lit) {
          const rad = 148 + pulse * 120;
          const fan = traceFan(b.x, b.y, 0, Math.PI * 2, rad, 42, occluders);
          lctx.save();
          tracePolygonPath(lctx, b.x, b.y, fan, false);
          lctx.clip();
          drawSteppedGlow(lctx, b.x, b.y, rad, [
            { r: 0.4, color: 'rgba(255,255,255,0.96)' },
            { r: 0.7, color: 'rgba(255,255,255,0.62)' },
            { r: 1.0, color: 'rgba(255,255,255,0.16)' }
          ]);
          lctx.restore();

          tctx.save();
          tracePolygonPath(tctx, b.x, b.y, fan, false);
          tctx.clip();
          drawSteppedGlow(tctx, b.x, b.y, rad, [
            { r: 0.3, color: 'rgba(255, 210, 108, 0.26)' },
            { r: 0.65, color: 'rgba(255, 130, 38, 0.15)' },
            { r: 1.0, color: 'rgba(210, 82, 24, 0.06)' }
          ]);
          tctx.restore();
        } else {
          // Faint pulsing ember cue in the dark woods
          const hintRad = 52 + Math.sin(time * 3.1 + b.seed) * 6;
          drawSteppedGlow(lctx, b.x, b.y, hintRad, [
            { r: 0.5, color: 'rgba(255,255,255,0.34)' },
            { r: 1.0, color: 'rgba(255,255,255,0.12)' }
          ]);
        }
      }

      // ---- 2b. Lit Emergency Lanterns (carve wide golden domes through thick fog!) ----
      if (level.emergencyLanterns) {
        for (let i = 0; i < level.emergencyLanterns.length; i++) {
          const el = level.emergencyLanterns[i];
          if (!el.lit) {
            drawSteppedGlow(lctx, el.x, el.y, 44, [
              { r: 0.45, color: 'rgba(255,255,255,0.34)' },
              { r: 1.0, color: 'rgba(255,255,255,0.08)' }
            ]);
            continue;
          }
          const pulse = Math.sin(Math.floor(time * 9) * 1.3 + el.seed) * 0.04;
          const fade = el.timer < 4 ? C.clamp(el.timer / 4, 0.35, 1) : 1;
          const rad = (165 + pulse * 100) * fade;
          const fan = traceFan(el.x, el.y, 0, Math.PI * 2, rad, 42, occluders);
          lctx.save();
          tracePolygonPath(lctx, el.x, el.y, fan, false);
          lctx.clip();
          drawSteppedGlow(lctx, el.x, el.y, rad, [
            { r: 0.42, color: 'rgba(255,255,255,0.98)' },
            { r: 0.72, color: 'rgba(255,255,255,0.68)' },
            { r: 1.0, color: 'rgba(255,255,255,0.2)' }
          ]);
          lctx.restore();

          tctx.save();
          tracePolygonPath(tctx, el.x, el.y, fan, false);
          tctx.clip();
          drawSteppedGlow(tctx, el.x, el.y, rad, [
            { r: 0.34, color: 'rgba(255, 224, 128, 0.3)' },
            { r: 0.7, color: 'rgba(255, 154, 52, 0.16)' },
            { r: 1.0, color: 'rgba(220, 96, 26, 0.07)' }
          ]);
          tctx.restore();
        }
      }

      // ---- 3. Collectible Resource Halos ----
      for (let i = 0; i < resources.length; i++) {
        const res = resources[i];
        if (res.collected) continue;
        const bob = Math.sin(time * 4 + res.seed) * 4;
        const rad = (res.type === 'key' ? 54 : 40) + bob;
        drawSteppedGlow(lctx, res.x, res.y, rad, [
          { r: 0.45, color: res.type === 'key' ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.42)' },
          { r: 1.0, color: 'rgba(255,255,255,0.12)' }
        ]);
      }

      // ---- 4. Timber Dawn Gate ----
      if (gate) {
        const gx = gate.x + gate.w * 0.5;
        const gy = gate.y + gate.h * 0.5;
        const rad = gate.open ? 136 + Math.sin(time * 4.5) * 10 : 62;
        drawSteppedGlow(lctx, gx, gy, rad, [
          { r: 0.45, color: gate.open ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.3)' },
          { r: 1.0, color: gate.open ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)' }
        ]);
        if (gate.open) {
          drawSteppedGlow(tctx, gx, gy, rad, [
            { r: 0.45, color: 'rgba(138, 245, 224, 0.28)' },
            { r: 1.0, color: 'rgba(255, 222, 132, 0.12)' }
          ]);
        }
      }

      // ---- 5. Watchman Lantern Halo & Directional Beam ----
      if (player) {
        const lx = player.getLanternX();
        const ly = player.getLanternY();
        const beamOn = player.isBeamActive ? player.isBeamActive() : oilRatio > 0.01;

        const auraRad = (beamOn ? C.lerp(56, 108, oilRatio) : 44) * (0.86 + 0.14 * flicker);
        const auraFan = traceFan(player.x, player.y, 0, Math.PI * 2, auraRad, 32, occluders);
        lctx.save();
        tracePolygonPath(lctx, player.x, player.y, auraFan, false);
        lctx.clip();
        drawSteppedGlow(lctx, player.x, player.y, auraRad, [
          { r: 0.45, color: 'rgba(255,255,255,0.96)' },
          { r: 0.78, color: beamOn ? 'rgba(255,255,255,0.58)' : 'rgba(255,255,255,0.3)' },
          { r: 1.0, color: 'rgba(255,255,255,0.14)' }
        ]);
        lctx.restore();

        if (beamOn) {
          const coneRange = player.getLanternRange() * visScale * flicker;
          const halfCone = player.lanternHalfCone;
          const coneFan = traceFan(lx, ly, player.aimAngle - halfCone, player.aimAngle + halfCone, coneRange, 36, occluders);

          // Punch bright crisp raycast cone out of darkness!
          lctx.save();
          tracePolygonPath(lctx, lx, ly, coneFan, true);
          lctx.clip();
          drawSteppedGlow(lctx, lx, ly, coneRange, [
            { r: 0.42, color: 'rgba(255,255,255,1)' },
            { r: 0.74, color: 'rgba(255,255,255,0.88)' },
            { r: 1.0, color: 'rgba(255,255,255,0.38)' }
          ]);
          lctx.restore();

          // Warm golden volumetric beam fill (brightens pale-gold when locked onto a target!)
          const locked = Boolean(player.targetLocked);
          tctx.save();
          tracePolygonPath(tctx, lx, ly, coneFan, true);
          tctx.clip();
          drawSteppedGlow(tctx, lx, ly, coneRange, locked ? [
            { r: 0.38, color: 'rgba(255, 248, 198, 0.42)' },
            { r: 0.72, color: 'rgba(255, 214, 102, 0.30)' },
            { r: 1.0, color: 'rgba(255, 162, 56, 0.14)' }
          ] : [
            { r: 0.38, color: 'rgba(255, 242, 182, 0.34)' },
            { r: 0.72, color: 'rgba(255, 188, 86, 0.22)' },
            { r: 1.0, color: 'rgba(232, 126, 38, 0.10)' }
          ]);
          // Crisp visible cone boundary rays so the flashlight shape reads unmistakably even over campfire light
          tctx.strokeStyle = locked ? 'rgba(255, 248, 190, 0.68)' : 'rgba(255, 232, 152, 0.42)';
          tctx.lineWidth = 2;
          tracePolygonPath(tctx, lx, ly, coneFan, true);
          tctx.stroke();
          tctx.restore();
        }
      }

      // ---- 6. Active Flare Pulses ----
      for (let i = 0; i < flares.length; i++) {
        const f = flares[i];
        const alpha = C.clamp(1 - f.age / f.duration, 0, 1);
        drawSteppedGlow(lctx, f.x, f.y, f.radius, [
          { r: 0.55, color: `rgba(255,255,255,${alpha.toFixed(3)})` },
          { r: 1.0, color: `rgba(255,255,255,${(alpha * 0.48).toFixed(3)})` }
        ]);
        drawSteppedGlow(tctx, f.x, f.y, f.radius, [
          { r: 0.4, color: `rgba(255, 240, 178, ${(alpha * 0.36).toFixed(3)})` },
          { r: 1.0, color: `rgba(255, 146, 48, ${(alpha * 0.18).toFixed(3)})` }
        ]);
      }

      lctx.restore();
      tctx.restore();

      // Blit onto main pixel canvas (480x280) with crisp nearest-neighbor scaling
      mainCtx.save();
      mainCtx.imageSmoothingEnabled = false;
      mainCtx.drawImage(lightCanvas, 0, 0);
      mainCtx.globalCompositeOperation = 'lighter';
      mainCtx.drawImage(tintCanvas, 0, 0);

      // Subtle cool-blue diagonal moonlight shafts drifting across the upper forest clearing
      if (!level.thickFog || sunriseAmt > 0.2) {
        const moonAlpha = C.clamp(0.035 + Math.sin(time * 0.45) * 0.01 + sunriseAmt * 0.04, 0.02, 0.09);
        mainCtx.fillStyle = sunriseAmt > 0.35
          ? `rgba(255, 206, 138, ${moonAlpha.toFixed(3)})`
          : `rgba(138, 184, 240, ${moonAlpha.toFixed(3)})`;
        mainCtx.beginPath();
        mainCtx.moveTo(110, 0); mainCtx.lineTo(155, 0); mainCtx.lineTo(95, PH); mainCtx.lineTo(42, PH);
        mainCtx.closePath();
        mainCtx.fill();
        mainCtx.beginPath();
        mainCtx.moveTo(310, 0); mainCtx.lineTo(352, 0); mainCtx.lineTo(295, PH); mainCtx.lineTo(246, PH);
        mainCtx.closePath();
        mainCtx.fill();
      }
      mainCtx.restore();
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
