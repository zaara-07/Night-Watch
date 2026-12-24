(function (NW) {
  'use strict';

  const C = NW.Collision;

  // Beginner-friendly speeds, HP, and damage tuned per shadow creature type!
  const SPECS = {
    stalker: {
      radius: 11.5,
      maxHp: 0.85,      // ~0.8s of flashlight beam to banish
      patrolSpeed: 46,
      chaseSpeed: 68,   // medium speed
      raidSpeed: 42,
      fleeSpeed: 118,
      aggroRange: 145,
      campDamage: 10,
      fuelDrain: 3,
      scoreValue: 120,
      eyeColor: '#ff5263'
    },
    wisp: {
      radius: 9.5,
      maxHp: 0.6,       // fragile & fast-drifting; scatters quickly in light!
      patrolSpeed: 58,
      chaseSpeed: 74,
      raidSpeed: 54,
      fleeSpeed: 132,
      aggroRange: 170,
      campDamage: 6,
      fuelDrain: 7,
      scoreValue: 100,
      eyeColor: '#c98aff'
    },
    warden: {
      radius: 14.5,
      maxHp: 1.8,       // slow heavy shadow slowed further by flashlight
      patrolSpeed: 36,
      chaseSpeed: 52,
      raidSpeed: 32,
      fleeSpeed: 54,
      aggroRange: 135,
      campDamage: 14,
      fuelDrain: 4,
      scoreValue: 220,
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
      approach: def.approach || 'N',
      x: start.x,
      y: start.y,
      spawnX: start.x,
      spawnY: start.y,
      vx: 0,
      vy: 0,
      radius: spec.radius,
      speedScale: def.speedScale || 1,
      waypoints: def.waypoints,
      wpIndex: 1 % def.waypoints.length,
      maxHp: spec.maxHp,
      hp: spec.maxHp,
      state: 'patrol', // patrol | raid | chase | flee | stunned
      stateTimer: 0,
      raidTimer: def.initialDelay !== undefined ? def.initialDelay : (4.5 + (def.seed || 0) * 1.8),
      campAttackCooldown: 0,
      burnFlash: 0,
      revealFlash: 0,
      inBeam: false,
      wasInBeam: false,
      revealed: false,
      stunTimer: 0,
      respawnTimer: 0,
      banished: false,
      facing: 0,
      seed: def.seed || 0,
      spec,

      respawn() {
        this.x = this.spawnX;
        this.y = this.spawnY;
        this.vx = 0;
        this.vy = 0;
        this.hp = this.maxHp;
        this.state = 'patrol';
        this.raidTimer = 5.0 + Math.random() * 4.5;
        this.stunTimer = 0;
        this.campAttackCooldown = 0.8;
        this.burnFlash = 0;
        this.revealFlash = 0;
        this.inBeam = false;
        this.wasInBeam = false;
        this.revealed = false;
        this.banished = false;
        this.respawnTimer = 0;
      },

      update(dt, player, level, braziers, time, isTitleMode) {
        if (this.banished) {
          this.respawnTimer -= dt;
          if (this.respawnTimer <= 0) {
            this.respawn();
            return { oilDrain: 0, hitPlayer: false, hitCamp: null, banishedNow: false, respawned: true };
          }
          return { oilDrain: 0, hitPlayer: false, hitCamp: null, banishedNow: false, respawned: false };
        }

        const occluders = level.occluders;
        const walls = level.walls;

        if (this.campAttackCooldown > 0) this.campAttackCooldown = Math.max(0, this.campAttackCooldown - dt);
        if (this.burnFlash > 0) this.burnFlash = Math.max(0, this.burnFlash - dt);
        if (this.revealFlash > 0) this.revealFlash = Math.max(0, this.revealFlash - dt);

        if (this.stunTimer > 0) {
          this.stunTimer = Math.max(0, this.stunTimer - dt);
          this.state = 'stunned';
          this.inBeam = false;
          this.vx *= Math.pow(0.05, dt);
          this.vy *= Math.pow(0.05, dt);
          this.x += this.vx * dt;
          this.y += this.vy * dt;
          C.resolveCircleWalls(this, walls);
          this.x = C.clamp(this.x, this.radius + 2, C.WORLD_W - this.radius - 2);
          this.y = C.clamp(this.y, this.radius + 2, C.WORLD_H - this.radius - 2);
          return { oilDrain: 0, hitPlayer: false, hitCamp: null, banishedNow: false, respawned: false };
        }

        const distToPlayer = C.dist(this.x, this.y, player.x, player.y);
        const oilRatio = player.oil / player.maxOil;
        const hasLOS = C.hasLineOfSight(this.x, this.y, player.x, player.y, occluders);

        // Check if player's flashlight beam is directly hitting this target!
        const beamOn = player.isBeamActive ? player.isBeamActive() : oilRatio > 0.02;
        const inFlashlightBeam =
          !isTitleMode &&
          beamOn &&
          C.isPointInCone(
            this.x,
            this.y,
            player.getLanternX(),
            player.getLanternY(),
            player.aimAngle,
            player.lanternHalfCone + 0.08,
            player.getLanternRange() * 1.0,
            occluders
          );
        const justRevealed = inFlashlightBeam && !this.wasInBeam;
        this.wasInBeam = inFlashlightBeam;
        this.inBeam = inFlashlightBeam;
        if (justRevealed) {
          this.revealFlash = 0.55;
        }

        // Check whether target is visible inside ANY light source (flashlight, campfire, lit brazier, or emergency lantern!)
        let litByEnvironment = false;
        if (level.campfire && level.campfire.fuel > 2 && C.dist(this.x, this.y, level.campfire.x, level.campfire.y) < 175 * (level.visibilityScale || 1)) {
          litByEnvironment = true;
        }
        if (!litByEnvironment && level.emergencyLanterns) {
          for (let i = 0; i < level.emergencyLanterns.length; i++) {
            const el = level.emergencyLanterns[i];
            if (el.lit && C.dist(this.x, this.y, el.x, el.y) < 145) {
              litByEnvironment = true;
              break;
            }
          }
        }
        if (!litByEnvironment) {
          for (let i = 0; i < braziers.length; i++) {
            const b = braziers[i];
            if (b.lit && C.dist(this.x, this.y, b.x, b.y) < 130) {
              litByEnvironment = true;
              break;
            }
          }
        }
        this.revealed = isTitleMode || inFlashlightBeam || litByEnvironment || this.stunTimer > 0;

        // Flashlight damages & repels targets to defend the camp!
        if (inFlashlightBeam) {
          const dps = this.type === 'warden' ? 0.92 : 1.08;
          this.hp -= dps * dt;
          this.burnFlash = 0.14;
          if (this.hp <= 0) {
            this.banished = true;
            this.respawnTimer = (level.tutorialMode || level.doubleTroubleMode || level.fogLevelMode || level.stormLevelMode || level.sunriseMode) ? 999 : (this.type === 'warden' ? 16 : 11.5);
            return {
              oilDrain: 0,
              hitPlayer: false,
              hitCamp: null,
              banishedNow: true,
              justRevealed: false,
              respawned: false
            };
          }
        } else if (this.hp < this.maxHp) {
          // Slow shadow regen when out of flashlight beam
          this.hp = Math.min(this.maxHp, this.hp + dt * 0.08);
        }

        // Lit trail braziers act as defensive outer wards (repel stalkers/wisps)
        let repelX = 0;
        let repelY = 0;
        let nearLitBrazier = false;
        for (let i = 0; i < braziers.length; i++) {
          const b = braziers[i];
          if (!b.lit) continue;
          const bd = C.dist(this.x, this.y, b.x, b.y);
          const safeR = this.type === 'warden' ? 62 : 98;
          if (bd < safeR && bd > 0.001) {
            nearLitBrazier = true;
            const push = (safeR - bd) / safeR;
            repelX += ((this.x - b.x) / bd) * push;
            repelY += ((this.y - b.y) / bd) * push;
          }
        }
        if (level.emergencyLanterns) {
          for (let i = 0; i < level.emergencyLanterns.length; i++) {
            const el = level.emergencyLanterns[i];
            if (!el.lit) continue;
            const ed = C.dist(this.x, this.y, el.x, el.y);
            const safeR = this.type === 'warden' ? 70 : 112;
            if (ed < safeR && ed > 0.001) {
              nearLitBrazier = true;
              const push = (safeR - ed) / safeR;
              repelX += ((this.x - el.x) / ed) * push * 1.3;
              repelY += ((this.y - el.y) / ed) * push * 1.3;
            }
          }
        }

        // Decide state: Patrol -> Raid central campfire (or chase player when close!)
        let targetX = this.waypoints[this.wpIndex].x;
        let targetY = this.waypoints[this.wpIndex].y;
        let speed = this.spec.patrolSpeed * this.speedScale;

        if (!isTitleMode) {
          if (this.raidTimer > 0) this.raidTimer -= dt;
        }

        const shouldRaidCamp = !isTitleMode && level.campfire && level.campfire.hp > 0 && this.raidTimer <= 0;

        if (inFlashlightBeam && this.type !== 'warden') {
          // Light burns & drives Stalkers/Wisps away from the camp!
          this.state = 'flee';
          this.stateTimer = 0.55;
          const dx = this.x - player.x;
          const dy = this.y - player.y;
          const d = Math.hypot(dx, dy) || 1;
          targetX = this.x + (dx / d) * 140;
          targetY = this.y + (dy / d) * 140;
          speed = this.spec.fleeSpeed * this.speedScale;
        } else if (this.stateTimer > 0 && this.state === 'flee') {
          this.stateTimer -= dt;
          const dx = this.x - player.x;
          const dy = this.y - player.y;
          const d = Math.hypot(dx, dy) || 1;
          targetX = this.x + (dx / d) * 120;
          targetY = this.y + (dy / d) * 120;
          speed = this.spec.fleeSpeed * 0.85 * this.speedScale;
        } else if (!isTitleMode && distToPlayer < 96 && hasLOS && !nearLitBrazier) {
          // Close player draws aggro
          this.state = 'chase';
          targetX = player.x;
          targetY = player.y;
          speed = this.spec.chaseSpeed * this.speedScale * (inFlashlightBeam ? 0.55 : 1.0);
        } else if (shouldRaidCamp) {
          // Advance toward the central campfire!
          this.state = 'raid';
          targetX = level.campfire.x;
          targetY = level.campfire.y;
          speed = this.spec.raidSpeed * this.speedScale * (inFlashlightBeam ? 0.48 : 1.0);
        } else {
          this.state = 'patrol';
          if (C.dist(this.x, this.y, targetX, targetY) < 12) {
            this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
            targetX = this.waypoints[this.wpIndex].x;
            targetY = this.waypoints[this.wpIndex].y;
          }
        }

        // Steering vector
        let dx = targetX - this.x;
        let dy = targetY - this.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001) {
          dx /= d;
          dy /= d;
        }
        if (nearLitBrazier && this.state !== 'flee') {
          dx += repelX * 2.2;
          dy += repelY * 2.2;
          const nd = Math.hypot(dx, dy) || 1;
          dx /= nd;
          dy /= nd;
          speed = Math.max(speed, 88);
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
        this.x = C.clamp(this.x, this.radius + 2, C.WORLD_W - this.radius - 2);
        this.y = C.clamp(this.y, this.radius + 2, C.WORLD_H - this.radius - 2);

        if (Math.hypot(this.vx, this.vy) > 6) {
          this.facing = C.lerpAngle(this.facing, Math.atan2(this.vy, this.vx), C.clamp(dt * 10, 0, 1));
        }

        // Collision check: Target reaches Central Campfire!
        let hitCamp = null;
        if (!isTitleMode && level.campfire && this.campAttackCooldown <= 0) {
          const distToCamp = C.dist(this.x, this.y, level.campfire.x, level.campfire.y);
          // Campfire solid stone ring hitbox (~24px from center) + target radius
          if (distToCamp <= level.campfire.radius + this.radius + 10) {
            hitCamp = {
              hpDamage: this.spec.campDamage,
              fuelDrain: this.spec.fuelDrain
            };
            this.campAttackCooldown = 1.85;
            // Bounce target briefly off the flames after striking the camp
            const cdx = this.x - level.campfire.x;
            const cdy = this.y - level.campfire.y;
            const cd = Math.hypot(cdx, cdy) || 1;
            this.vx = (cdx / cd) * 165;
            this.vy = (cdy / cd) * 165;
          }
        }

        // Collision check: Target hits Watchman player (or Wisp drains flashlight oil)
        let oilDrain = 0;
        let hitPlayer = false;
        if (!isTitleMode) {
          if (this.type === 'wisp' && distToPlayer < 44 && oilRatio > 0.01) {
            oilDrain = 10.5 * dt;
          }
          if (C.circlesOverlap(this.x, this.y, this.radius * 0.9, player.x, player.y, player.radius * 0.9)) {
            hitPlayer = true;
          }
        }

        return { oilDrain, hitPlayer, hitCamp, banishedNow: false, justRevealed, respawned: false };
      },

      drawBody(ctx, time) {
        if (this.banished) return;
        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const f = Math.floor(time * 7 + this.seed) % 2;
        const burning = this.burnFlash > 0;

        // Targets hidden in moonlight show a readable shadowy silhouette; flashlight reveals full body!
        ctx.save();
        if (!this.revealed) {
          ctx.globalAlpha = 0.36;
        } else if (this.stunTimer > 0) {
          ctx.globalAlpha = Math.floor(time * 16) % 2 === 0 ? 0.45 : 0.9;
        }

        if (this.type === 'stalker') {
          px(ctx, x - 5, y + 3, 10, 3, 'rgba(4, 8, 18, 0.55)');
          px(ctx, x - 5, y - 4, 10, 7, burning ? '#fff0bd' : '#111629');
          px(ctx, x - 4, y - 6, 8, 8, burning ? '#ffc966' : '#1a1f36');
          px(ctx, x - 4, y - 8, 2, 3, burning ? '#ffe6a1' : '#252942');
          px(ctx, x + 2, y - 8, 2, 3, burning ? '#ffe6a1' : '#252942');
          px(ctx, x - 6 + f, y + 1, 2, 3, '#101424');
          px(ctx, x + 4 - f, y + 1, 2, 3, '#101424');
        } else if (this.type === 'wisp') {
          const wingY = f === 0 ? -2 : 0;
          px(ctx, x - 7, y + wingY, 5, 4, burning ? '#ffe6a1' : '#6b3fb5');
          px(ctx, x - 6, y + wingY, 3, 2, burning ? '#fff7d4' : '#b382ff');
          px(ctx, x + 2, y + wingY, 5, 4, burning ? '#ffe6a1' : '#6b3fb5');
          px(ctx, x + 3, y + wingY, 3, 2, burning ? '#fff7d4' : '#b382ff');
          px(ctx, x - 2, y - 2, 4, 5, burning ? '#ffaa38' : '#2b1b47');
          px(ctx, x - 1, y - 1, 2, 2, '#dfc4ff');
        } else if (this.type === 'warden') {
          px(ctx, x - 7, y + 5, 14, 4, 'rgba(4, 8, 18, 0.6)');
          px(ctx, x - 7, y - 12, 2, 4, '#6e5240');
          px(ctx, x - 5, y - 10, 2, 2, '#8a6952');
          px(ctx, x + 5, y - 12, 2, 4, '#6e5240');
          px(ctx, x + 3, y - 10, 2, 2, '#8a6952');
          px(ctx, x - 6, y - 6, 12, 11, burning ? '#ffdf9e' : '#1e1821');
          px(ctx, x - 7, y - 4, 14, 6, burning ? '#ffa83d' : '#382a2a');
          px(ctx, x - 5, y - 8, 10, 4, burning ? '#ffe6a6' : '#292026');
          px(ctx, x - 7, y - 5, 3, 2, '#2d5c50');
          px(ctx, x + 4, y - 5, 3, 2, '#2d5c50');
        }

        ctx.restore();
      },

      drawEyes(ctx, time) {
        if (this.banished) {
          // Subtle forest-edge warning ring right before target re-emerges!
          if (this.respawnTimer > 0 && this.respawnTimer < 1.8) {
            const sx = Math.floor(this.spawnX * 0.5);
            const sy = Math.floor(this.spawnY * 0.5);
            const pulse = Math.sin(time * 12) > 0;
            ctx.strokeStyle = pulse ? 'rgba(255, 110, 120, 0.72)' : 'rgba(255, 170, 90, 0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, sy, 6 + (pulse ? 2 : 0), 0, Math.PI * 2);
            ctx.stroke();
          }
          return;
        }
        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const lookX = Math.round(Math.cos(this.facing) * 1.4);
        const eyeCol = this.stunTimer > 0 ? '#ffe89c' : (this.state === 'raid' ? '#ff3b4d' : this.spec.eyeColor);

        if (Math.sin(time * 2.1 + this.seed * 3) <= 0.985) {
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
        }

        // Clear visual feedback when a target enters the flashlight beam!
        if (this.inBeam) {
          const rad = this.type === 'warden' ? 9 : 7;
          const col = this.revealFlash > 0.2 ? '#ffffff' : '#ffe58f';
          // Pixel-art corner lock-on brackets [  ]
          px(ctx, x - rad, y - rad, 3, 1, col);
          px(ctx, x - rad, y - rad, 1, 3, col);
          px(ctx, x + rad - 2, y - rad, 3, 1, col);
          px(ctx, x + rad, y - rad, 1, 3, col);
          px(ctx, x - rad, y + rad, 3, 1, col);
          px(ctx, x - rad, y + rad - 2, 1, 3, col);
          px(ctx, x + rad - 2, y + rad, 3, 1, col);
          px(ctx, x + rad, y + rad - 2, 1, 3, col);
        }

        // Brief "!" alert pixel marker on initial reveal!
        if (this.revealFlash > 0) {
          const my = y - (this.type === 'warden' ? 19 : 16);
          px(ctx, x, my, 1, 3, '#fff6c4');
          px(ctx, x, my + 4, 1, 1, '#ff9c38');
        }

        // Tiny flashlight-burn HP bar above target while weakened!
        if (this.hp < this.maxHp * 0.99) {
          const bw = this.type === 'warden' ? 14 : 10;
          const bx = x - Math.floor(bw * 0.5);
          const by = y - (this.type === 'warden' ? 14 : 11);
          const ratio = C.clamp(this.hp / this.maxHp, 0, 1);
          px(ctx, bx - 1, by - 1, bw + 2, 3, 'rgba(6, 12, 24, 0.85)');
          px(ctx, bx, by, bw, 1, '#262f42');
          px(ctx, bx, by, Math.ceil(bw * ratio), 1, '#ffe082');
        }

        if (this.stunTimer > 0) {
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
