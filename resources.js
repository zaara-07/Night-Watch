(function (NW) {
  'use strict';

  const C = NW.Collision;

  const ITEM_COLORS = {
    oil: { core: '#fff0a8', mid: '#ff9c38', glow: 'rgba(255, 156, 56, 0.36)' },
    wood: { core: '#e3b584', mid: '#8c5a32', glow: 'rgba(214, 152, 92, 0.34)' },
    fuel: { core: '#ffe29a', mid: '#e8682c', glow: 'rgba(255, 134, 48, 0.42)' },
    repair: { core: '#d4f5df', mid: '#4eb87d', glow: 'rgba(89, 212, 140, 0.42)' },
    key: { core: '#dcfff9', mid: '#56d1c6', glow: 'rgba(86, 209, 198, 0.42)' },
    flare: { core: '#fff2bf', mid: '#ff6f3c', glow: 'rgba(255, 118, 56, 0.42)' },
    elixir: { core: '#ffd6dd', mid: '#e04f5f', glow: 'rgba(224, 79, 95, 0.42)' }
  };

  function isInteractResource(type) {
    return type === 'wood' || type === 'fuel' || type === 'repair';
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  function getCounts(braziers, resources) {
    let litBraziers = 0;
    for (let i = 0; i < braziers.length; i++) {
      if (braziers[i].lit) litBraziers++;
    }
    let keysCollected = 0;
    let totalKeys = 0;
    for (let i = 0; i < resources.length; i++) {
      if (resources[i].type === 'key') {
        totalKeys++;
        if (resources[i].collected) keysCollected++;
      }
    }
    return {
      litBraziers,
      totalBraziers: braziers.length,
      keysCollected,
      totalKeys
    };
  }

  /**
   * Animated pixel-art swaying grass tufts scattered across the forest floor.
   * Drawn in 480x280 native pixel space!
   */
  function drawGrassTufts(ctx, tufts, time) {
    for (let i = 0; i < tufts.length; i++) {
      const t = tufts[i];
      const gx = Math.floor(t.x * 0.5);
      const gy = Math.floor(t.y * 0.5);
      const sway = Math.round(Math.sin(time * 2.1 + t.phase) * 0.8);
      px(ctx, gx, gy, 1, 2, '#1d445c');
      px(ctx, gx + sway, gy - 1, 1, 1, t.tall ? '#2f6a7a' : '#26586b');
      px(ctx, gx + 2, gy, 1, 2, '#16354a');
      if (t.tall) {
        px(ctx, gx + 2 + sway, gy - 1, 1, 1, '#26586b');
      }
    }
  }

  /**
   * Draws pixel-art campsite props (tent, log benches, woodpile, supply crate).
   * Coordinates passed in 480x280 native pixel space (halved from 960x560 world).
   */
  function drawProps(ctx, props) {
    if (!props) return;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const x = Math.floor(p.x * 0.5);
      const y = Math.floor(p.y * 0.5);

      if (p.type === 'tent') {
        // Ground shadow
        px(ctx, x - 14, y + 6, 29, 5, '#191418');
        // Back sloping tent canvas (cool shadow blue-brown)
        px(ctx, x - 12, y - 8, 24, 15, '#4c3e3a');
        px(ctx, x - 10, y - 11, 20, 4, '#5e4b42');
        px(ctx, x - 7, y - 13, 14, 3, '#7a5f4c');
        // Warm orange sunlit-by-fire front canvas side
        px(ctx, x - 2, y - 11, 12, 18, '#a66d46');
        px(ctx, x - 1, y - 12, 9, 4, '#c78752');
        px(ctx, x + 2, y - 9, 8, 15, '#8c5a3b');
        // Tent ridgepole beam
        px(ctx, x - 11, y - 12, 22, 2, '#3d281c');
        px(ctx, x - 10, y - 12, 20, 1, '#754d34');
        // Open dark triangular door flap + tiny warm blanket inside
        px(ctx, x - 2, y - 4, 8, 11, '#261b1b');
        px(ctx, x - 1, y - 7, 6, 4, '#261b1b');
        px(ctx, x + 0, y + 4, 4, 3, '#9c4c3c');
        // Tied canvas flap accent
        px(ctx, x + 6, y - 4, 3, 9, '#d6975c');
        // Guy ropes & stakes
        px(ctx, x - 14, y + 5, 2, 2, '#2d3b4f');
        px(ctx, x + 12, y + 5, 2, 2, '#2d3b4f');
      } else if (p.type === 'benchH') {
        // Horizontal wooden log bench
        px(ctx, x - 13, y + 3, 26, 3, '#1f1615');
        px(ctx, x - 13, y - 2, 26, 6, '#593926');
        px(ctx, x - 12, y - 2, 24, 2, '#8c5b38');
        px(ctx, x - 12, y - 2, 20, 1, '#b0784c');
        // Log cut ends
        px(ctx, x - 14, y - 1, 2, 4, '#9c714e');
        px(ctx, x + 12, y - 1, 2, 4, '#9c714e');
      } else if (p.type === 'benchV') {
        // Vertical wooden log bench
        px(ctx, x - 3, y - 11, 7, 23, '#1f1615');
        px(ctx, x - 3, y - 12, 6, 22, '#593926');
        px(ctx, x - 1, y - 12, 3, 22, '#8c5b38');
        px(ctx, x + 1, y - 11, 2, 20, '#b57b4e');
        // Log cut ends
        px(ctx, x - 2, y - 13, 4, 2, '#9c714e');
        px(ctx, x - 2, y + 10, 4, 2, '#9c714e');
      } else if (p.type === 'woodpile') {
        // Stacked chopped firewood
        px(ctx, x - 9, y + 4, 18, 4, '#1b1414');
        // Bottom row logs
        px(ctx, x - 8, y, 16, 5, '#4d3020');
        px(ctx, x - 8, y, 4, 4, '#a67651');
        px(ctx, x - 3, y, 4, 4, '#946543');
        px(ctx, x + 2, y, 4, 4, '#a67651');
        px(ctx, x + 6, y, 2, 4, '#7a5235');
        // Top row logs
        px(ctx, x - 6, y - 4, 12, 4, '#5e3c28');
        px(ctx, x - 6, y - 4, 4, 4, '#ba885d');
        px(ctx, x - 1, y - 4, 4, 4, '#a67651');
        px(ctx, x + 3, y - 4, 3, 3, '#8f613e');
      } else if (p.type === 'crate') {
        // Supply crate with brass corner nails
        px(ctx, x - 6, y + 5, 13, 3, '#1a1314');
        px(ctx, x - 6, y - 6, 12, 12, '#473020');
        px(ctx, x - 5, y - 5, 10, 10, '#734d32');
        px(ctx, x - 5, y - 5, 10, 2, '#966844');
        // Cross planks
        px(ctx, x - 5, y - 1, 10, 2, '#593b25');
        px(ctx, x - 1, y - 5, 2, 10, '#593b25');
        // Corner studs
        px(ctx, x - 5, y - 5, 1, 1, '#c9974c');
        px(ctx, x + 4, y - 5, 1, 1, '#c9974c');
        px(ctx, x - 5, y + 4, 1, 1, '#c9974c');
        px(ctx, x + 4, y + 4, 1, 1, '#c9974c');
      }
    }
  }

  /**
   * Draws the roaring central pixel-art Campfire (always lit!).
   * Drawn in 480x280 native pixel space.
   */
  function drawCampfire(ctx, campfire, time) {
    if (!campfire) return;
    const x = Math.floor(campfire.x * 0.5);
    const y = Math.floor(campfire.y * 0.5);
    const fuelRatio = C.clamp(campfire.fuel / campfire.maxFuel, 0, 1);
    const hpRatio = C.clamp(campfire.hp / campfire.maxHp, 0, 1);
    const frame = Math.floor(time * (fuelRatio > 0.3 ? 9 : 13)) % 4;

    // Ground fire glow pool directly on dirt ring (scales with fuel + warm pulsing ring!)
    if (fuelRatio > 0.02) {
      const shimmer = Math.sin(time * 6.5) > 0.15 ? 1 : 0;
      px(ctx, x - 14 - shimmer, y - 10 - shimmer, 28 + shimmer * 2, 20 + shimmer * 2, 'rgba(130, 58, 22, 0.34)');
      px(ctx, x - 13, y - 9, 26, 18, campfire.damageFlash > 0 ? '#78222a' : '#542d1a');
      px(ctx, x - 10, y - 7, 20, 14, campfire.damageFlash > 0 ? '#a83232' : '#7d3f1d');
    } else {
      px(ctx, x - 11, y - 7, 22, 14, '#241f29');
    }

    // Ring of mossy rounded stones
    const stones = [
      [-9, -3], [-8, 3], [-4, 6], [2, 6], [6, 3],
      [7, -3], [4, -7], [-2, -7], [-7, -6]
    ];
    for (let i = 0; i < stones.length; i++) {
      const sx = x + stones[i][0];
      const sy = y + stones[i][1];
      px(ctx, sx, sy, 4, 3, campfire.damageFlash > 0 ? '#6e2830' : '#2d394d');
      px(ctx, sx, sy, 3, 2, campfire.stokeFlash > 0 ? '#ffd078' : '#5a6b82');
      px(ctx, sx, sy, 2, 1, '#8498b3');
    }

    // Crossed wooden logs inside stone ring
    px(ctx, x - 7, y - 1, 14, 3, '#5c341f');
    px(ctx, x - 6, y - 1, 12, 1, '#8a502d');
    px(ctx, x - 5, y - 3, 10, 6, '#3d2216');
    px(ctx, x - 4, y + 1, 9, 2, '#754325');

    if (fuelRatio > 0.01 && hpRatio > 0) {
      // Glowing coal bed
      px(ctx, x - 4, y - 1, 8, 4, fuelRatio > 0.25 ? '#b83718' : '#732418');
      px(ctx, x - 3, y, 6, 2, fuelRatio > 0.25 ? '#ff6d1f' : '#c9491c');

      // Animated chunky 3-layer pixel flame (shrinks gently when fuel drops low!)
      const scale = Math.max(0.45, Math.min(1.1, 0.35 + fuelRatio * 0.72));
      const hShift = frame === 1 ? -1 : (frame === 3 ? 1 : 0);
      const tipH = Math.round((frame % 2 === 0 ? 11 : 13) * scale);

      // Outer deep orange-red flame
      px(ctx, x - 5, y - 4, 10, 5, '#e8531a');
      px(ctx, x - 4, y - Math.max(4, Math.round(7 * scale)), 8, 4, '#ff771c');
      px(ctx, x - 2 + hShift, y - tipH, 4, Math.max(3, Math.round(5 * scale)), '#ff6a1c');
      if (fuelRatio > 0.35) {
        px(ctx, x - 1 + hShift, y - tipH - 2, 2, 2, '#ff8e2b');
      }

      // Mid bright amber flame
      px(ctx, x - 3, y - 4, 6, 4, '#ffa82e');
      px(ctx, x - 2, y - Math.max(4, Math.round(7 * scale)), 4, 4, '#ffc43d');
      px(ctx, x - 1 + hShift, y - Math.max(4, tipH - 2), 2, 3, '#ffd55a');

      // White-gold hot core
      px(ctx, x - 2, y - 3, 4, 3, '#fff0ad');
      px(ctx, x - 1, y - 5, 2, 3, '#fff9d6');

      // Tiny dancing pixel spark above fire
      const sparkY = y - tipH - 2 - ((frame * 2) % 5);
      px(ctx, x + (frame % 2 === 0 ? -3 : 3), sparkY, 1, 1, '#ffe58f');
    } else {
      // Cold ash bed when extinguished
      px(ctx, x - 3, y - 1, 6, 3, '#454b57');
      px(ctx, x - 2, y, 4, 1, '#6a7280');
    }

    // Compact diegetic Camp HP (top) & Fuel (bottom) pixel bars above the campfire
    const barW = 24;
    const bx = x - Math.floor(barW * 0.5);
    const by = y - 18;
    // Camp HP bar
    px(ctx, bx - 1, by - 1, barW + 2, 4, 'rgba(5, 11, 22, 0.85)');
    px(ctx, bx, by, barW, 2, '#1d2636');
    const hpW = Math.round(barW * hpRatio);
    px(ctx, bx, by, hpW, 2, hpRatio > 0.55 ? '#59d48c' : (hpRatio > 0.25 ? '#ffb942' : '#eb4f5c'));
    // Campfire Fuel bar
    px(ctx, bx - 1, by + 3, barW + 2, 3, 'rgba(5, 11, 22, 0.85)');
    px(ctx, bx, by + 3, barW, 2, '#1d2636');
    const fuelW = Math.round(barW * fuelRatio);
    px(ctx, bx, by + 3, fuelW, 2, fuelRatio > 0.3 ? '#ff9d3b' : '#e04f5f');
  }

  /**
   * Draws forest trail braziers (stone bowls / torches out in the woods).
   */
  function drawBraziers(ctx, braziers, time, player) {
    for (let i = 0; i < braziers.length; i++) {
      const b = braziers[i];
      const x = Math.floor(b.x * 0.5);
      const y = Math.floor(b.y * 0.5);
      const nearPlayer = player && C.dist(player.x, player.y, b.x, b.y) <= b.interactRadius + 24;

      // Shadow
      px(ctx, x - 7, y + 3, 14, 5, '#0b1424');
      // Stone pedestal
      px(ctx, x - 6, y - 4, 12, 9, '#313f54');
      px(ctx, x - 5, y - 5, 10, 9, '#4c5d75');
      px(ctx, x - 5, y - 5, 8, 2, b.lit ? '#b58454' : '#71849e');
      // Dark bowl
      px(ctx, x - 4, y - 4, 8, 5, '#192130');

      if (b.lit) {
        const f = Math.floor(time * 9 + b.seed) % 3;
        px(ctx, x - 3, y - 4, 6, 3, '#d94818');
        px(ctx, x - 3, y - 6, 6, 3, '#ff8824');
        px(ctx, x - 2 + (f === 1 ? -1 : 0), y - 9 - (f % 2), 4, 4, '#ffb938');
        px(ctx, x - 1, y - 7, 2, 4, '#fff2b0');
      } else {
        // Dim beckoning ember
        px(ctx, x - 2, y - 2, 4, 2, '#2d3748');
        const pulse = Math.sin(time * 4 + b.seed) > 0;
        px(ctx, x - 1, y - 2, 2, 1, pulse ? '#ffad42' : '#9c5624');

        // Crisp dashed square/ring hint around unlit brazier
        ctx.strokeStyle = nearPlayer
          ? 'rgba(255, 226, 154, 0.92)'
          : `rgba(255, 168, 66, ${(pulse ? 0.58 : 0.34).toFixed(2)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.stroke();

        // Charging arc when player lights it
        if (b.progress > 0.02) {
          ctx.strokeStyle = '#ffe59c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 13, -Math.PI * 0.5, -Math.PI * 0.5 + b.progress * Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  /**
   * Draws the north timber Dawn Gate threshold.
   */
  function drawGate(ctx, gate, time) {
    const x = Math.floor(gate.x * 0.5);
    const y = Math.floor(gate.y * 0.5);
    const w = Math.floor(gate.w * 0.5);
    const h = Math.floor(gate.h * 0.5);
    const cx = x + Math.floor(w * 0.5);

    if (gate.open) {
      const pulse = Math.sin(time * 4.5) > 0;
      px(ctx, x + 1, y, w - 2, h, pulse ? 'rgba(138, 248, 222, 0.62)' : 'rgba(182, 255, 232, 0.45)');
      px(ctx, x + 1, y, w - 2, 1, '#e8fff7');
      px(ctx, x + 1, y + h - 1, w - 2, 1, '#a6f2e2');
      // Hanging arch lanterns glow bright gold-teal
      px(ctx, x + 2, 4, 3, 4, '#fff2b0');
      px(ctx, x + w - 5, 4, 3, 4, '#fff2b0');
      // Little upward pixel chevron
      const ay = y + Math.floor(h * 0.5) + (pulse ? -1 : 0);
      px(ctx, cx, ay - 2, 1, 1, '#fff8d4');
      px(ctx, cx - 1, ay - 1, 3, 1, '#fff8d4');
      px(ctx, cx - 2, ay, 1, 1, '#fff8d4');
      px(ctx, cx + 2, ay, 1, 1, '#fff8d4');
    } else {
      // Closed wooden bar gate
      px(ctx, x + 1, y, w - 2, h - 2, 'rgba(14, 24, 42, 0.6)');
      for (let bx = x + 4; bx < x + w - 2; bx += 5) {
        px(ctx, bx, y, 2, h - 3, '#4f3a2e');
      }
      px(ctx, x + 1, y + 3, w - 2, 2, '#694c38');
    }
  }

  /**
   * Draws floating pixel-art pickups (wood, fuel, repair supplies, keys, flares, elixirs).
   */
  function drawResources(ctx, resources, time, highlightedId) {
    for (let i = 0; i < resources.length; i++) {
      const res = resources[i];
      if (res.collected) continue;

      const x = Math.floor(res.x * 0.5);
      const bob = Math.round(Math.sin(time * 4 + res.seed) * 1.4);
      const y = Math.floor(res.y * 0.5) + bob;
      const palette = ITEM_COLORS[res.type] || ITEM_COLORS.oil;
      const isHighlight = highlightedId && res.id === highlightedId;

      // Ground glow shadow
      ctx.fillStyle = palette.glow;
      ctx.beginPath();
      ctx.arc(x, Math.floor(res.y * 0.5) + 3, isHighlight ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();

      // Highlight ring for nearby [E]-collectible resource!
      if (isHighlight) {
        ctx.strokeStyle = '#fff2b0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, Math.floor(res.y * 0.5) + 1, 9 + (Math.sin(time * 8) > 0 ? 1 : 0), 0, Math.PI * 2);
        ctx.stroke();
      }

      if (res.type === 'wood') {
        // Pixel strapped firewood log bundle
        px(ctx, x - 5, y - 1, 10, 5, '#4d2f1d');
        px(ctx, x - 4, y - 3, 8, 5, '#73482b');
        px(ctx, x - 4, y - 1, 3, 3, '#c9986b'); // cut log face left
        px(ctx, x - 3, y, 1, 1, '#7a5233');
        px(ctx, x + 1, y - 2, 3, 3, '#d9ab7c'); // cut log face top-right
        px(ctx, x + 2, y - 1, 1, 1, '#7a5233');
        px(ctx, x - 1, y - 3, 2, 7, '#a8844c'); // rope strap
      } else if (res.type === 'fuel') {
        // Pixel amber-crimson fuel jerrycan
        px(ctx, x - 4, y - 4, 8, 8, '#9e3320');
        px(ctx, x - 3, y - 3, 6, 6, '#e05b2b');
        px(ctx, x - 2, y - 2, 4, 4, '#ffaa38'); // bright amber badge
        px(ctx, x - 1, y - 1, 2, 2, '#fff1ad');
        // Handle & spout cap
        px(ctx, x - 2, y - 5, 4, 1, '#d9b25f');
        px(ctx, x + 2, y - 6, 2, 2, '#ffe08a');
      } else if (res.type === 'repair') {
        // Pixel repair supply crate with green cross
        px(ctx, x - 5, y - 4, 10, 8, '#28453a');
        px(ctx, x - 4, y - 3, 8, 6, '#3f7359');
        px(ctx, x - 4, y - 3, 8, 1, '#7cd1a0');
        // Handle on top
        px(ctx, x - 2, y - 5, 4, 1, '#b8a074');
        // Repair cross emblem
        px(ctx, x - 1, y - 2, 2, 4, '#e8fff0');
        px(ctx, x - 2, y - 1, 4, 2, '#e8fff0');
        // Corner metal clasps
        px(ctx, x - 4, y + 2, 1, 1, '#d9c082');
        px(ctx, x + 3, y + 2, 1, 1, '#d9c082');
      } else if (res.type === 'oil') {
        // Pixel amber oil flask
        px(ctx, x - 1, y - 5, 3, 2, '#5c3c24');
        px(ctx, x - 3, y - 3, 7, 6, '#cc6b1d');
        px(ctx, x - 2, y - 2, 5, 4, '#ffaa38');
        px(ctx, x - 2, y - 2, 2, 2, '#fff0ad');
        px(ctx, x - 3, y + 3, 7, 1, '#5e3015');
      } else if (res.type === 'key') {
        // Pixel teal-gold relic key
        px(ctx, x - 4, y - 4, 4, 4, '#7bf2e7');
        px(ctx, x - 3, y - 3, 2, 2, '#13283d');
        px(ctx, x, y - 2, 5, 2, '#7bf2e7');
        px(ctx, x + 2, y, 1, 2, '#56c2b8');
        px(ctx, x + 4, y, 1, 3, '#56c2b8');
        px(ctx, x - 4, y - 4, 2, 1, '#e8fffc');
      } else if (res.type === 'flare') {
        // Pixel red-brass flare tube
        px(ctx, x - 2, y - 5, 4, 2, '#fff2b8');
        px(ctx, x - 2, y - 3, 4, 6, '#d94828');
        px(ctx, x - 1, y - 3, 2, 6, '#ff7d47');
        px(ctx, x - 2, y + 3, 4, 2, '#9c7138');
      } else if (res.type === 'elixir') {
        // Pixel crimson vitality vial
        px(ctx, x - 1, y - 5, 3, 2, '#8b9eb8');
        px(ctx, x - 3, y - 3, 7, 6, '#b82e3d');
        px(ctx, x - 2, y - 2, 5, 4, '#f05666');
        px(ctx, x, y - 2, 1, 4, '#ffe8ec');
        px(ctx, x - 1, y - 1, 3, 1, '#ffe8ec');
      }
    }
  }

  /**
   * Draws static pixel-art Shadow Briar forest hazard patches (slow movement slightly if stepped on).
   */
  function drawHazards(ctx, hazards, time) {
    if (!hazards) return;
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      const x = Math.floor(h.x * 0.5);
      const y = Math.floor(h.y * 0.5);
      const r = Math.floor(h.radius * 0.5);
      const pulse = Math.sin(time * 3.2 + h.seed) > 0.2;

      // Dark-violet bramble bed
      px(ctx, x - r, y - r + 2, r * 2, r * 2 - 4, 'rgba(38, 22, 54, 0.72)');
      px(ctx, x - r + 2, y - r, r * 2 - 4, r * 2, 'rgba(38, 22, 54, 0.72)');
      // Tangled thorny pixel vines
      px(ctx, x - r + 2, y - 3, r * 2 - 4, 2, '#2d1c42');
      px(ctx, x - r + 1, y + 2, r * 2 - 2, 2, '#2d1c42');
      px(ctx, x - 3, y - r + 2, 2, r * 2 - 4, '#3d2457');
      px(ctx, x + 2, y - r + 1, 2, r * 2 - 2, '#3d2457');
      // Subtle warning spore dots
      px(ctx, x - 4, y - 2, 1, 1, pulse ? '#c77dff' : '#6c4294');
      px(ctx, x + 3, y + 3, 1, 1, pulse ? '#c77dff' : '#6c4294');
      px(ctx, x + 1, y - 4, 1, 1, pulse ? '#ff8fb8' : '#7a3f66');
    }
  }

  /**
   * Draws dynamic patrolling pixel-art Shadow Orb hazards with subtle lane dots.
   */
  function drawMovingHazards(ctx, movingHazards, time) {
    if (!movingHazards || movingHazards.length === 0) return;
    for (let i = 0; i < movingHazards.length; i++) {
      const m = movingHazards[i];
      // Faint dashed travel lane guide so players can read the hazard's sweep cleanly
      if (m.points.length >= 2) {
        const ax = m.points[0].x * 0.5;
        const ay = m.points[0].y * 0.5;
        const bx = m.points[1].x * 0.5;
        const by = m.points[1].y * 0.5;
        for (let t = 0; t <= 1; t += 0.25) {
          px(ctx, ax + (bx - ax) * t - 1, ay + (by - ay) * t - 1, 2, 2, 'rgba(186, 118, 255, 0.34)');
        }
      }

      const x = Math.floor(m.x * 0.5);
      const y = Math.floor(m.y * 0.5);
      const spin = Math.floor(time * 8 + m.seed) % 4;
      const sx = spin === 0 ? -4 : (spin === 1 ? 0 : (spin === 2 ? 4 : 0));
      const sy = spin === 0 ? 0 : (spin === 1 ? -4 : (spin === 2 ? 0 : 4));

      // Ground dark halo
      ctx.fillStyle = 'rgba(148, 66, 224, 0.32)';
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();

      // Swirling pixel shadow orb core
      px(ctx, x - 4, y - 3, 8, 6, '#36194f');
      px(ctx, x - 3, y - 4, 6, 8, '#36194f');
      px(ctx, x - 3, y - 2, 6, 4, '#8338c9');
      px(ctx, x - 2, y - 3, 4, 6, '#8338c9');
      px(ctx, x - 1, y - 1, 2, 2, '#f2b8ff');
      // Orbiting warning thorn sparks
      px(ctx, x + sx, y + sy, 2, 2, '#ff7bc4');
      px(ctx, x - sx, y - sy, 1, 1, '#d79bff');
    }
  }

  /**
   * Draws Level 3 Emergency Lantern posts (ignite with [E] to cut wide golden light through thick fog!).
   */
  function drawEmergencyLanterns(ctx, lanterns, time, highlightId) {
    if (!lanterns || lanterns.length === 0) return;
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      const x = Math.floor(l.x * 0.5);
      const y = Math.floor(l.y * 0.5);
      const isHi = highlightId && l.id === highlightId;

      // Shadow
      px(ctx, x - 4, y + 3, 8, 3, 'rgba(5, 11, 22, 0.55)');
      // Wooden post
      px(ctx, x - 1, y - 8, 2, 12, '#5e3d28');
      px(ctx, x - 2, y + 2, 4, 2, '#3d281c');
      // Brass cross-arm & lantern housing
      px(ctx, x - 3, y - 9, 6, 2, '#c9974c');
      px(ctx, x - 2, y - 7, 5, 5, l.lit ? '#996424' : '#3a4254');

      if (l.lit) {
        const flick = Math.sin(time * 12 + l.seed) > 0;
        px(ctx, x - 1, y - 6, 3, 3, flick ? '#fff5bd' : '#ffbf47');
        // Countdown ring underneath lantern post
        const ratio = C.clamp(l.timer / l.duration, 0, 1);
        ctx.strokeStyle = ratio > 0.25 ? '#ffe294' : '#ff7b5c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 8, -Math.PI * 0.5, -Math.PI * 0.5 + ratio * Math.PI * 2);
        ctx.stroke();
      } else {
        px(ctx, x - 1, y - 6, 3, 3, '#232b3a');
        const pulse = Math.sin(time * 4 + l.seed) > 0;
        if (pulse || isHi) {
          px(ctx, x, y - 5, 1, 1, '#ffaa38');
        }
        ctx.strokeStyle = isHi ? '#fff2b0' : 'rgba(255, 186, 86, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, isHi ? 9 : 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /**
   * Draws solid rolling/sliding storm timber moving obstacles with track guides.
   */
  function drawMovingObstacles(ctx, movingObstacles) {
    if (!movingObstacles || movingObstacles.length === 0) return;
    for (let i = 0; i < movingObstacles.length; i++) {
      const m = movingObstacles[i];
      // Subtle muddy track rail showing obstacle sweep path
      if (m.points.length >= 2) {
        const ax = m.points[0].x * 0.5;
        const ay = m.points[0].y * 0.5;
        const bx = m.points[1].x * 0.5;
        const by = m.points[1].y * 0.5;
        for (let t = 0; t <= 1; t += 0.2) {
          px(ctx, ax + (bx - ax) * t - 1, ay + (by - ay) * t - 1, 2, 2, 'rgba(130, 108, 86, 0.42)');
        }
      }

      const x = Math.floor((m.x - m.w * 0.5) * 0.5);
      const y = Math.floor((m.y - m.h * 0.5) * 0.5);
      const w = Math.floor(m.w * 0.5);
      const h = Math.floor(m.h * 0.5);

      // Ground shadow
      px(ctx, x + 1, y + 2, w, h, 'rgba(5, 10, 22, 0.58)');
      // Heavy wet timber barricade log
      px(ctx, x, y, w, h, '#2e1f18');
      px(ctx, x + 1, y + 1, w - 2, h - 2, '#593b29');
      px(ctx, x + 1, y + 1, w - 2, 2, '#82593e');
      // Iron storm bands
      if (h > w) {
        px(ctx, x, y + 4, w, 2, '#3a4659');
        px(ctx, x, y + h - 6, w, 2, '#3a4659');
        px(ctx, x + 2, y + 5, 1, 1, '#99adc9');
        px(ctx, x + 2, y + h - 5, 1, 1, '#99adc9');
      } else {
        px(ctx, x + 4, y, 2, h, '#3a4659');
        px(ctx, x + w - 6, y, 2, h, '#3a4659');
        px(ctx, x + 5, y + 2, 1, 1, '#99adc9');
        px(ctx, x + w - 5, y + 2, 1, 1, '#99adc9');
      }
      // Subtle amber warning reflectors on ends
      px(ctx, x + 1, y + 1, 1, 1, '#ffbe55');
      px(ctx, x + w - 2, y + h - 2, 1, 1, '#ffbe55');
    }
  }

  /**
   * Draws Level 4 perimeter Camp Defence Points (wooden barricades repairable with [E]!).
   */
  function drawDefencePoints(ctx, defencePoints, time, highlightId) {
    if (!defencePoints || defencePoints.length === 0) return;
    for (let i = 0; i < defencePoints.length; i++) {
      const d = defencePoints[i];
      const x = Math.floor(d.x * 0.5);
      const y = Math.floor(d.y * 0.5);
      const ratio = C.clamp(d.hp / d.maxHp, 0, 1);
      const isHi = highlightId && d.id === highlightId;
      const broken = ratio < 0.35;

      // Ground pad
      px(ctx, x - 8, y - 5, 16, 10, d.damageFlash > 0 ? '#6e232b' : '#1b2638');
      if (isHi) {
        ctx.strokeStyle = '#9cf5c4';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 9, y - 6, 18, 12);
      }

      // Timber stake barricade posts (fewer upright planks when damaged!)
      const postColor = d.repairFlash > 0 ? '#9cf5c4' : (broken ? '#4f2f2b' : '#734b31');
      px(ctx, x - 6, y - 4, 3, broken ? 5 : 8, '#382319');
      px(ctx, x - 6, y - 4, 2, broken ? 4 : 7, postColor);

      if (ratio >= 0.25) {
        px(ctx, x - 1, y - 4, 3, 8, '#382319');
        px(ctx, x - 1, y - 4, 2, 7, postColor);
      }
      px(ctx, x + 4, y - 4, 3, broken ? 4 : 8, '#382319');
      px(ctx, x + 4, y - 4, 2, broken ? 3 : 7, postColor);

      // Horizontal brace plank
      if (ratio >= 0.45) {
        px(ctx, x - 7, y - 1, 14, 2, d.repairFlash > 0 ? '#d8ffe8' : '#946644');
      }

      // Mini HP bar above barricade
      px(ctx, x - 7, y - 8, 14, 2, 'rgba(5, 10, 22, 0.88)');
      px(ctx, x - 7, y - 8, Math.round(14 * ratio), 2, ratio > 0.6 ? '#59d48c' : (ratio > 0.3 ? '#ffba42' : '#f0525c'));

      // Flashing breach dot if critically damaged
      if (broken && Math.sin(time * 10 + d.seed) > 0) {
        px(ctx, x, y - 11, 2, 2, '#ff5c6a');
      }
    }
  }

  NW.Resources = {
    ITEM_COLORS,
    isInteractResource,
    getCounts,
    drawGrassTufts,
    drawHazards,
    drawMovingObstacles,
    drawMovingHazards,
    drawDefencePoints,
    drawEmergencyLanterns,
    drawProps,
    drawCampfire,
    drawBraziers,
    drawGate,
    drawResources
  };
})(window.NightWatch = window.NightWatch || {});
