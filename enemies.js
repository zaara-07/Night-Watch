(function (NW) {
  'use strict';

  const C = NW.Collision;

  const SPECS = {
    stalker: {
      radius: 11.5,
      patrolSpeed: 64,
      chaseSpeed: 116,
      fleeSpeed: 132,
      aggroRange: 175,
      eyeColor: '#ff5263'
    },
    wisp: {
      radius: 9.5,
      patrolSpeed: 76,
      chaseSpeed: 104,
      fleeSpeed: 145,
      aggroRange: 210,
      eyeColor: '#c98aff'
    },
    warden: {
      radius: 14.5,
      patrolSpeed: 54,
      chaseSpeed: 88,
      fleeSpeed: 72,
      aggroRange: 165,
      eyeColor: '#ff9642'
    }
  };

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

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
      state: 'patrol',
      stateTimer: 0,
      stunTimer: 0,
      facing: 0,
      seed: def.seed || 0,
      spec,

      update(dt, player, level, braziers, time) {
        const occluders = level.occluders;
        const walls = level.walls;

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

        // Repel creatures away from BOTH lit braziers AND the roaring central campfire!
        let repelX = 0;
        let repelY = 0;
        let insideSafeZone = false;

        if (level.campfire) {
          const cf = level.campfire;
          const cd = C.dist(this.x, this.y, cf.x, cf.y);
          const safeR = this.type === 'warden' ? 92 : cf.safeRadius;
          if (cd < safeR && cd > 0.001) {
            insideSafeZone = true;
            const push = (safeR - cd) / safeR;
            repelX += ((this.x - cf.x) / cd) * push * 1.4;
            repelY += ((this.y - cf.y) / cd) * push * 1.4;
          }
        }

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

        let targetX = this.waypoints[this.wpIndex].x;
        let targetY = this.waypoints[this.wpIndex].y;
        let speed = this.spec.patrolSpeed * this.speedScale;

        if (this.type === 'stalker') {
          if (inLanternBeam) {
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
          if (distToPlayer < this.spec.aggroRange && hasLOS && !insideSafeZone) {
            this.state = 'chase';
            targetX = player.x;
            targetY = player.y;
            speed = this.spec.chaseSpeed * this.speedScale * (inLanternBeam ? 0.62 : 1.0);
          } else {
            this.state = 'patrol';
          }
        }

        if (this.state === 'patrol') {
          if (C.dist(this.x, this.y, targetX, targetY) < 12) {
            this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
            targetX = this.waypoints[this.wpIndex].x;
            targetY = this.waypoints[this.wpIndex].y;
          }
        }

        let dx = targetX - this.x;
        let dy = targetY - this.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001) {
          dx /= d;
          dy /= d;
        }
        if (insideSafeZone) {
          dx += repelX * 2.5;
          dy += repelY * 2.5;
          const nd = Math.hypot(dx, dy) || 1;
          dx /= nd;
          dy /= nd;
          speed = Math.max(speed, 102);
        }

        this.vx = C.lerp(this.vx, dx * speed, C.clamp(dt * 8, 0, 1));
        this.vy = C.lerp(this.vy, dy * speed, C.clamp(dt * 8, 0, 1));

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

      /**
       * Crisp pixel-art forest creatures drawn in 480x280 native pixel space!
       */
      drawBody(ctx, time) {
        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const f = Math.floor(time * 7 + this.seed) % 2;

        ctx.save();
        if (this.stunTimer > 0) {
          ctx.globalAlpha = Math.floor(time * 16) % 2 === 0 ? 0.45 : 0.9;
        }

        if (this.type === 'stalker') {
          // Shadow wolf / prowler cloak silhouette
          px(ctx, x - 5, y + 3, 10, 3, 'rgba(4, 8, 18, 0.55)');
          px(ctx, x - 5, y - 4, 10, 7, '#111629');
          px(ctx, x - 4, y - 6, 8, 8, '#1a1f36');
          // Pointed wolf-spirit ears
          px(ctx, x - 4, y - 8, 2, 3, '#252942');
          px(ctx, x + 2, y - 8, 2, 3, '#252942');
          // Wispy tail pixels
          px(ctx, x - 6 + f, y + 1, 2, 3, '#101424');
          px(ctx, x + 4 - f, y + 1, 2, 3, '#101424');
        } else if (this.type === 'wisp') {
          // Fluttering pixel forest moth
          const wingY = f === 0 ? -2 : 0;
          px(ctx, x - 7, y + wingY, 5, 4, '#6b3fb5');
          px(ctx, x - 6, y + wingY, 3, 2, '#b382ff');
          px(ctx, x + 2, y + wingY, 5, 4, '#6b3fb5');
          px(ctx, x + 3, y + wingY, 3, 2, '#b382ff');
          px(ctx, x - 2, y - 2, 4, 5, '#2b1b47');
          px(ctx, x - 1, y - 1, 2, 2, '#dfc4ff');
        } else if (this.type === 'warden') {
          // Towering antlered forest warden shade
          px(ctx, x - 7, y + 5, 14, 4, 'rgba(4, 8, 18, 0.6)');
          // Antlers!
          px(ctx, x - 7, y - 12, 2, 4, '#6e5240');
          px(ctx, x - 5, y - 10, 2, 2, '#8a6952');
          px(ctx, x + 5, y - 12, 2, 4, '#6e5240');
          px(ctx, x + 3, y - 10, 2, 2, '#8a6952');
          // Broad cloak & bark shoulder plates
          px(ctx, x - 6, y - 6, 12, 11, '#1e1821');
          px(ctx, x - 7, y - 4, 14, 6, '#382a2a');
          px(ctx, x - 5, y - 8, 10, 4, '#292026');
          // Moss accents on shoulders
          px(ctx, x - 7, y - 5, 3, 2, '#2d5c50');
          px(ctx, x + 4, y - 5, 3, 2, '#2d5c50');
        }

        ctx.restore();
      },

      /**
       * Glowing pixel eyes rendered on top of darkness for clear nocturnal telegraphing.
       */
      drawEyes(ctx, time) {
        if (Math.sin(time * 2.1 + this.seed * 3) > 0.985) return;

        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const lookX = Math.round(Math.cos(this.facing) * 1.4);
        const eyeCol = this.stunTimer > 0 ? '#ffe89c' : this.spec.eyeColor;

        if (this.type === 'warden') {
          px(ctx, x - 3 + lookX, y - 5, 2, 2, eyeCol);
          px(ctx, x + 1 + lookX, y - 5, 2, 2, eyeCol);
        } else if (this.type === 'wisp') {
          px(ctx, x - 2, y - 1, 1, 1, eyeCol);
          px(ctx, x + 1, y - 1, 1, 1, eyeCol);
        } else {
          px(ctx, x - 2 + lookX, y - 3, 1, 2, eyeCol);
          px(ctx, x + 1 + lookX, y - 3, 1, 2, eyeCol);
        }

        if (this.stunTimer > 0) {
          // Tiny spinning stun spark pixels
          const sx = Math.round(Math.cos(time * 7) * 5);
          const sy = Math.round(Math.sin(time * 7) * 2) - 8;
          px(ctx, x + sx, y + sy, 2, 1, '#fff0ad');
          px(ctx, x - sx, y + sy, 1, 1, '#ffaa38');
        }
      }
    };
  }

  NW.Enemies = {
    createEnemy
  };
})(window.NightWatch = window.NightWatch || {});
