(function (NW) {
  'use strict';

  const C = NW.Collision;

  const ITEM_COLORS = {
    oil: { core: '#ffe29a', mid: '#f29f38', glow: 'rgba(247, 173, 66, 0.45)' },
    key: { core: '#e3fffb', mid: '#62c7be', glow: 'rgba(98, 199, 190, 0.52)' },
    flare: { core: '#fff5cc', mid: '#ff7b47', glow: 'rgba(255, 130, 68, 0.5)' },
    elixir: { core: '#ffd9df', mid: '#e0525c', glow: 'rgba(224, 82, 92, 0.5)' }
  };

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
   * Draws all courtyard braziers (unlit cold stone bowl vs blazing amber flame).
   */
  function drawBraziers(ctx, braziers, time, player) {
    for (let i = 0; i < braziers.length; i++) {
      const b = braziers[i];
      const nearPlayer = player && C.dist(player.x, player.y, b.x, b.y) <= b.interactRadius + 24;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 8, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stone pedestal base
      ctx.fillStyle = '#3c4558';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = b.lit ? '#e5b25d' : '#657188';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Iron bowl rim
      ctx.fillStyle = '#1b212e';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 11.5, 0, Math.PI * 2);
      ctx.fill();

      if (b.lit) {
        // Glowing ember bed + animated layered flames
        const flick = Math.sin(time * 13 + b.seed) * 2.2;
        const flickX = Math.cos(time * 9 + b.seed * 1.4) * 1.4;

        ctx.fillStyle = '#a83c18';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ff9830';
        ctx.beginPath();
        ctx.moveTo(b.x - 8, b.y + 2);
        ctx.quadraticCurveTo(b.x - 5 + flickX, b.y - 10 - flick, b.x + flickX * 0.6, b.y - 15 - flick);
        ctx.quadraticCurveTo(b.x + 6 + flickX, b.y - 9 - flick, b.x + 8, b.y + 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffe9a6';
        ctx.beginPath();
        ctx.moveTo(b.x - 4.5, b.y + 2);
        ctx.quadraticCurveTo(b.x + flickX * 0.5, b.y - 8 - flick * 0.6, b.x + 4.5, b.y + 2);
        ctx.closePath();
        ctx.fill();
      } else {
        // Cold ash + faint glowing ember cue
        ctx.fillStyle = '#2d3340';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 7.5, 0, Math.PI * 2);
        ctx.fill();

        const pulse = 0.35 + Math.sin(time * 3.8 + b.seed) * 0.2;
        ctx.fillStyle = `rgba(247, 173, 66, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Subtle ring indicator around unlit brazier
        ctx.strokeStyle = nearPlayer
          ? 'rgba(255, 226, 154, 0.85)'
          : `rgba(247, 183, 76, ${(0.22 + pulse * 0.35).toFixed(2)})`;
        ctx.lineWidth = nearPlayer ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 22 + Math.sin(time * 4 + b.seed) * 2, 0, Math.PI * 2);
        ctx.stroke();

        // Lighting progress arc when watchman stands close
        if (b.progress > 0.02) {
          ctx.strokeStyle = '#ffe29a';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(b.x, b.y, 26, -Math.PI * 0.5, -Math.PI * 0.5 + b.progress * Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  /**
   * Draws the Dawn Gate threshold along the north archway.
   */
  function drawGate(ctx, gate, time) {
    const cx = gate.x + gate.w * 0.5;
    const cy = gate.y + gate.h * 0.5;

    ctx.save();
    if (gate.open) {
      const pulse = 0.65 + Math.sin(time * 4.2) * 0.22;
      const g = ctx.createLinearGradient(gate.x, gate.y, gate.x, gate.y + gate.h + 18);
      g.addColorStop(0, `rgba(176, 244, 224, ${(0.85 * pulse).toFixed(2)})`);
      g.addColorStop(0.6, `rgba(255, 226, 154, ${(0.45 * pulse).toFixed(2)})`);
      g.addColorStop(1, 'rgba(255, 226, 154, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(gate.x, gate.y - 4, gate.w, gate.h + 22);

      ctx.strokeStyle = '#e8fff7';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(gate.x + 2, gate.y, gate.w - 4, gate.h);

      // Subtle chevron beckoning upward
      const arrowY = cy + 6 + Math.sin(time * 5.2) * 3;
      ctx.strokeStyle = '#fff5cf';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - 10, arrowY + 5);
      ctx.lineTo(cx, arrowY - 4);
      ctx.lineTo(cx + 10, arrowY + 5);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(18, 23, 34, 0.72)';
      ctx.fillRect(gate.x + 2, gate.y, gate.w - 4, gate.h - 4);
      ctx.strokeStyle = 'rgba(148, 168, 204, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(gate.x + 2, gate.y, gate.w - 4, gate.h - 4);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /**
   * Draws floating collectible items (oil flasks, relic keys, flare canisters, health elixirs).
   */
  function drawResources(ctx, resources, time) {
    for (let i = 0; i < resources.length; i++) {
      const res = resources[i];
      if (res.collected) continue;

      const palette = ITEM_COLORS[res.type] || ITEM_COLORS.oil;
      const bob = Math.sin(time * 3.8 + res.seed) * 3.2;
      const y = res.y + bob;

      // Ground halo
      const halo = ctx.createRadialGradient(res.x, res.y, 2, res.x, res.y, 20);
      halo.addColorStop(0, palette.glow);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(res.x, res.y, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(res.x, y);

      if (res.type === 'oil') {
        // Amber oil flask
        ctx.fillStyle = '#4e351e';
        ctx.fillRect(-3, -11, 6, 4);
        ctx.fillStyle = palette.mid;
        ctx.beginPath();
        ctx.arc(0, 1, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.core;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = palette.core;
        ctx.beginPath();
        ctx.arc(-2.5, -1.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (res.type === 'key') {
        // Ornate teal-silver watchman relic key
        ctx.rotate(Math.sin(time * 2.4 + res.seed) * 0.18);
        ctx.strokeStyle = palette.core;
        ctx.fillStyle = palette.mid;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(-3, -4, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(1, 0);
        ctx.lineTo(8, 7);
        ctx.moveTo(4, 3);
        ctx.lineTo(1.5, 6);
        ctx.moveTo(6.5, 5.5);
        ctx.lineTo(4, 8.5);
        ctx.stroke();
      } else if (res.type === 'flare') {
        // Brass flare tube
        ctx.rotate(-0.35);
        ctx.fillStyle = '#d4512b';
        ctx.fillRect(-4, -9, 8, 18);
        ctx.fillStyle = palette.core;
        ctx.fillRect(-4.5, -10, 9, 4.5);
        ctx.fillStyle = '#8b6836';
        ctx.fillRect(-4.5, 5.5, 9, 4);
        ctx.strokeStyle = 'rgba(255, 240, 196, 0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-4, -9, 8, 18);
      } else if (res.type === 'elixir') {
        // Crimson vitality vial (diamond heart crest)
        ctx.fillStyle = palette.mid;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 9);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = palette.core;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#fff3f5';
        ctx.fillRect(-1.5, -4, 3, 8);
        ctx.fillRect(-4, -1.5, 8, 3);
      }

      ctx.restore();
    }
  }

  NW.Resources = {
    ITEM_COLORS,
    getCounts,
    drawBraziers,
    drawGate,
    drawResources
  };
})(window.NightWatch = window.NightWatch || {});
