(function (NW) {
  'use strict';

  const C = NW.Collision;

  const SPECS = {
    stalker: {
      radius: 11.5,
      patrolSpeed: 64,
      chaseSpeed: 118,
      fleeSpeed: 132,
      aggroRange: 175,
      eyeColor: '#ff5263',
      bodyColor: '#13131f'
    },
    wisp: {
      radius: 9.5,
      patrolSpeed: 76,
      chaseSpeed: 104,
      fleeSpeed: 145,
      aggroRange: 210,
      eyeColor: '#b57cff',
      bodyColor: '#251a3d'
    },
    warden: {
      radius: 14.5,
      patrolSpeed: 54,
      chaseSpeed: 88,
      fleeSpeed: 72,
      aggroRange: 165,
      eyeColor: '#ff9642',
      bodyColor: '#24181a'
    }
  };

  function createEnemy(def) {
    const spec = SPECS[def.type] || SPECS.stalker;
    const start = def.waypoints[0];
    return {
      type: def.type,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      radius: spec.radius,
      speedScale: def.speedScale || 1,
      waypoints: def.waypoints,
      wpIndex: 1 % def.waypoints.length,
      state: 'patrol', // patrol | chase | flee | stunned
      stateTimer: 0,
      stunTimer: 0,
      facing: 0,
      seed: def.seed || 0,
      spec,

      update(dt, player, level, braziers, time) {
        const occluders = level.occluders;
        const walls = level.walls;

        // Tick stun first
        if (this.stunTimer > 0) {
          this.stunTimer = Math.max(0, this.stunTimer - dt);
          this.state = 'stunned';
          this.vx *= Math.pow(0.05, dt);
          this.vy *= Math.pow(0.05, dt);
          this.x += this.vx * dt;
          this.y += this.vy * dt;
          C.resolveCircleWalls(this, walls);
          return { oilDrain: 0, hitPlayer: false };
        }

        const distToPlayer = C.dist(this.x, this.y, player.x, player.y);
        const oilRatio = player.oil / player.maxOil;
        const hasLOS = C.hasLineOfSight(this.x, this.y, player.x, player.y, occluders);

        const inLanternBeam =
          oilRatio > 0.03 &&
          C.isPointInCone(
            this.x,
            this.y,
            player.getLanternX(),
            player.getLanternY(),
            player.aimAngle,
            player.lanternHalfCone + 0.08,
            player.getLanternRange() * 0.96,
            occluders
          );

        // Determine if near a lit brazier (safe sanctuary against stalkers & wisps)
        let repelX = 0;
        let repelY = 0;
        let insideSafeZone = false;
        for (let i = 0; i < braziers.length; i++) {
          const b = braziers[i];
          if (!b.lit) continue;
          const bd = C.dist(this.x, this.y, b.x, b.y);
          const safeR = this.type === 'warden' ? 68 : 108;
          if (bd < safeR && bd > 0.001) {
            insideSafeZone = true;
            const push = (safeR - bd) / safeR;
            repelX += ((this.x - b.x) / bd) * push;
            repelY += ((this.y - b.y) / bd) * push;
          }
        }

        // State machine
        let targetX = this.waypoints[this.wpIndex].x;
        let targetY = this.waypoints[this.wpIndex].y;
        let speed = this.spec.patrolSpeed * this.speedScale;

        if (this.type === 'stalker') {
          if (inLanternBeam) {
            // Stalkers recoil from direct lantern light!
            this.state = 'flee';
            this.stateTimer = 0.9;
          } else if (this.stateTimer > 0 && this.state === 'flee') {
            this.stateTimer -= dt;
          } else if (distToPlayer < this.spec.aggroRange && hasLOS && !insideSafeZone) {
            this.state = 'chase';
          } else {
            this.state = 'patrol';
          }

          if (this.state === 'flee') {
            const dx = this.x - player.x;
            const dy = this.y - player.y;
            const d = Math.hypot(dx, dy) || 1;
            targetX = this.x + (dx / d) * 120;
            targetY = this.y + (dy / d) * 120;
            speed = this.spec.fleeSpeed * this.speedScale;
          } else if (this.state === 'chase') {
            targetX = player.x;
            targetY = player.y;
            speed = this.spec.chaseSpeed * this.speedScale * (oilRatio < 0.15 ? 1.18 : 1.0);
          }
        } else if (this.type === 'wisp') {
          // Moth-Wisps are drawn toward light! They circle & drain lantern oil quickly.
          if (oilRatio > 0.05 && distToPlayer < this.spec.aggroRange && hasLOS && !insideSafeZone) {
            this.state = 'chase';
            const orbitAngle = Math.atan2(this.y - player.y, this.x - player.x) + dt * 2.2;
            targetX = player.x + Math.cos(orbitAngle) * 28;
            targetY = player.y + Math.sin(orbitAngle) * 28;
            speed = this.spec.chaseSpeed * this.speedScale;
          } else {
            this.state = 'patrol';
          }
        } else if (this.type === 'warden') {
          // Armored Warden Shade shrugs off normal lantern beam (slowed slightly) and stalks relentlessly.
          if (distToPlayer < this.spec.aggroRange && hasLOS && !insideSafeZone) {
            this.state = 'chase';
            targetX = player.x;
            targetY = player.y;
            speed = this.spec.chaseSpeed * this.speedScale * (inLanternBeam ? 0.62 : 1.0);
          } else {
            this.state = 'patrol';
          }
        }

        // Advance patrol waypoint
        if (this.state === 'patrol') {
          if (C.dist(this.x, this.y, targetX, targetY) < 12) {
            this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
            targetX = this.waypoints[this.wpIndex].x;
            targetY = this.waypoints[this.wpIndex].y;
          }
        }

        // Steering + gentle repulsion from lit braziers
        let dx = targetX - this.x;
        let dy = targetY - this.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001) {
          dx /= d;
          dy /= d;
        }
        if (insideSafeZone) {
          dx += repelX * 2.2;
          dy += repelY * 2.2;
          const nd = Math.hypot(dx, dy) || 1;
          dx /= nd;
          dy /= nd;
          speed = Math.max(speed, 95);
        }

        this.vx = C.lerp(this.vx, dx * speed, C.clamp(dt * 8, 0, 1));
        this.vy = C.lerp(this.vy, dy * speed, C.clamp(dt * 8, 0, 1));

        // Slight ghostly bob perpendicular for wisps
        if (this.type === 'wisp') {
          this.vx += Math.sin(time * 5 + this.seed) * 14 * dt;
          this.vy += Math.cos(time * 4.5 + this.seed) * 14 * dt;
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;
        C.resolveCircleWalls(this, walls);

        if (Math.hypot(this.vx, this.vy) > 6) {
          this.facing = C.lerpAngle(this.facing, Math.atan2(this.vy, this.vx), C.clamp(dt * 10, 0, 1));
        }

        // Interactions with player
        let oilDrain = 0;
        let hitPlayer = false;
        if (this.type === 'wisp') {
          if (distToPlayer < 48 && oilRatio > 0.01) {
            oilDrain = 11.5 * dt;
          }
        } else if (C.circlesOverlap(this.x, this.y, this.radius * 0.9, player.x, player.y, player.radius * 0.9)) {
          hitPlayer = true;
        }

        return { oilDrain, hitPlayer };
      },

      drawBody(ctx, time) {
        ctx.save();
        ctx.translate(this.x, this.y);
        const pulse = Math.sin(time * 5 + this.seed) * 1.6;

        if (this.stunTimer > 0) {
          ctx.globalAlpha = 0.55 + Math.sin(time * 24) * 0.25;
        }

        if (this.type === 'stalker') {
          // Wispy dark-cloak shadow creature
          ctx.fillStyle = this.spec.bodyColor;
          ctx.beginPath();
          ctx.arc(0, 0, this.radius + pulse * 0.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = this.state === 'flee' ? 'rgba(255, 198, 120, 0.55)' : 'rgba(220, 74, 96, 0.45)';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Trailing shadow tendrils
          ctx.fillStyle = 'rgba(18, 16, 30, 0.72)';
          for (let i = -1; i <= 1; i++) {
            const tx = -Math.cos(this.facing) * 11 + Math.sin(this.facing) * (i * 5);
            const ty = -Math.sin(this.facing) * 11 - Math.cos(this.facing) * (i * 5) + Math.sin(time * 8 + i) * 2;
            ctx.beginPath();
            ctx.arc(tx, ty, 5 - Math.abs(i), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (this.type === 'wisp') {
          // Fluttering spectral moth-wisp
          const flap = Math.sin(time * 20 + this.seed) * 0.45 + 0.7;
          ctx.rotate(this.facing);
          ctx.fillStyle = 'rgba(166, 114, 245, 0.55)';
          ctx.beginPath();
          ctx.ellipse(-2, -8 * flap, 8, 5, -0.35, 0, Math.PI * 2);
          ctx.ellipse(-2, 8 * flap, 8, 5, 0.35, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = this.spec.bodyColor;
          ctx.beginPath();
          ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d3b2ff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (this.type === 'warden') {
          // Heavy hooded bronze-iron shade
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.beginPath();
          ctx.ellipse(0, 8, 16, 9, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = this.spec.bodyColor;
          ctx.beginPath();
          ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#b46f43';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          ctx.rotate(this.facing);
          ctx.fillStyle = '#4c3227';
          ctx.fillRect(-5, -13, 10, 26);
          ctx.strokeStyle = '#d98f52';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-5, -13, 10, 26);
        }

        ctx.restore();
      },

      /**
       * Drawn AFTER the darkness mask so menacing eyes glint unmistakably in shadow!
       */
      drawEyes(ctx, time) {
        const blink = Math.sin(time * 2.1 + this.seed * 3) > 0.985;
        if (blink) return;

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.facing);

        const ex = this.type === 'warden' ? 7 : 4.5;
        const spread = this.type === 'warden' ? 4.5 : 3.4;
        const size = this.stunTimer > 0 ? 1.5 : (this.state === 'chase' ? 2.6 : 2.1);

        ctx.fillStyle = this.stunTimer > 0 ? '#ffe59c' : this.spec.eyeColor;
        ctx.shadowColor = this.stunTimer > 0 ? '#ffe59c' : this.spec.eyeColor;
        ctx.shadowBlur = this.state === 'chase' ? 10 : 6;

        ctx.beginPath();
        ctx.arc(ex, -spread, size, 0, Math.PI * 2);
        ctx.arc(ex, spread, size, 0, Math.PI * 2);
        ctx.fill();

        if (this.stunTimer > 0) {
          // Spinning halo stars while stunned
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255, 226, 154, 0.8)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, this.radius + 5, time * 5, time * 5 + Math.PI * 1.4);
          ctx.stroke();
        }
        ctx.restore();
      }
    };
  }

  NW.Enemies = {
    createEnemy
  };
})(window.NightWatch = window.NightWatch || {});
