(function (NW) {
  'use strict';

  const C = NW.Collision;

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  function facingFromAngle(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    if (Math.abs(c) >= Math.abs(s)) {
      return c >= 0 ? 'right' : 'left';
    }
    return s >= 0 ? 'down' : 'up';
  }

  function createPlayer(spawn) {
    const player = {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      // Cozy foot/torso collision hitbox so corners slide smoothly without snagging
      radius: 10.5,
      baseSpeed: 156,
      sprintSpeed: 222,
      defendSpeed: 96,
      aimAngle: spawn.aimAngle !== undefined ? spawn.aimAngle : -Math.PI * 0.5,
      facing: facingFromAngle(spawn.aimAngle !== undefined ? spawn.aimAngle : -Math.PI * 0.5),
      maxHp: 3,
      hp: 3,
      maxOil: 100,
      oil: 100,
      oilDrainRate: 2.2,
      flashlightOn: true,
      flashlightRechargeLock: false,
      targetLocked: false,
      maxFlares: 3,
      flares: 2,
      flareCooldown: 0,
      invulnTimer: 0,
      slowTimer: 0,
      // Animation state
      animState: 'idle', // 'idle' | 'walking' | 'defending'
      animTime: 0,
      animFrame: 0,
      stepPhase: 0,
      moving: false,
      sprinting: false,
      defending: false,
      defendFlash: 0, // brief golden pulse after blocking a hit
      lanternHalfCone: 0.56,
      maxLanternRange: 255,
      minLanternRange: 64,

      isBeamActive() {
        return this.flashlightOn && !this.flashlightRechargeLock && this.oil > 0.5;
      },
      toggleFlashlight() {
        if (this.flashlightRechargeLock) {
          return false;
        }
        this.flashlightOn = !this.flashlightOn;
        return this.flashlightOn;
      },
      getLanternX() {
        const reach = this.defending ? 17 : 14;
        return this.x + Math.cos(this.aimAngle) * reach;
      },
      getLanternY() {
        const reach = this.defending ? 17 : 14;
        return this.y + Math.sin(this.aimAngle) * reach;
      },
      getLanternRange() {
        if (!this.isBeamActive()) return 0;
        const ratio = C.clamp(this.oil / this.maxOil, 0, 1);
        const base = C.lerp(110, this.maxLanternRange, Math.pow(ratio, 0.55));
        return this.defending ? base * 0.92 : base;
      },

      /**
       * Returns true if the player's raised ward shield intercepts an attacker from (ax, ay).
       */
      canBlockAttack(ax, ay) {
        if (!this.defending) return false;
        const incoming = Math.atan2(ay - this.y, ax - this.x);
        // Generous 160-degree frontal guard arc (+/- 1.4 rad)
        return Math.abs(C.angleDiff(this.aimAngle, incoming)) <= 1.4;
      },

      update(dt, input, walls, inWarmSanctuary, speedMultiplier) {
        this.animTime += dt;
        if (this.defendFlash > 0) this.defendFlash = Math.max(0, this.defendFlash - dt);

        // WASD + Arrow key directional input
        let ix = 0;
        let iy = 0;
        if (input.up) iy -= 1;
        if (input.down) iy += 1;
        if (input.left) ix -= 1;
        if (input.right) ix += 1;

        const len = Math.hypot(ix, iy);
        this.moving = len > 0.01;
        this.defending = Boolean(input.defend);
        this.sprinting = this.moving && input.sprint && !this.defending && this.oil > 2;

        // Smooth acceleration & crisp damping (modulated gently by static/moving hazards)
        let slowFactor = speedMultiplier !== undefined ? speedMultiplier : 1.0;
        if (this.slowTimer > 0) {
          this.slowTimer = Math.max(0, this.slowTimer - dt);
          slowFactor = Math.min(slowFactor, 0.58);
        }
        let targetSpeed = this.baseSpeed;
        if (this.defending) targetSpeed = this.defendSpeed;
        else if (this.sprinting) targetSpeed = this.sprintSpeed;
        targetSpeed *= slowFactor;

        if (this.moving) {
          ix /= len;
          iy /= len;
          const accel = this.defending ? 13 : 16;
          this.vx = C.lerp(this.vx, ix * targetSpeed, C.clamp(dt * accel, 0, 1));
          this.vy = C.lerp(this.vy, iy * targetSpeed, C.clamp(dt * accel, 0, 1));
          this.stepPhase += dt * (this.sprinting ? 14 : (this.defending ? 7 : 10));
        } else {
          this.vx = C.lerp(this.vx, 0, C.clamp(dt * 18, 0, 1));
          this.vy = C.lerp(this.vy, 0, C.clamp(dt * 18, 0, 1));
          if (Math.hypot(this.vx, this.vy) < 4) {
            this.vx = 0;
            this.vy = 0;
          }
        }

        // Sub-step movement when speed is high so fast motion/knockback never tunnels through fences or walls
        const moveDist = Math.hypot(this.vx * dt, this.vy * dt);
        const steps = moveDist > this.radius * 0.65 ? Math.ceil(moveDist / (this.radius * 0.5)) : 1;
        const sdt = dt / steps;
        for (let s = 0; s < steps; s++) {
          this.x += this.vx * sdt;
          this.y += this.vy * sdt;
          C.resolveCircleWalls(this, walls);
        }

        // Hard boundary clamp — character can never leave the canvas
        this.x = C.clamp(this.x, this.radius + 2, C.WORLD_W - this.radius - 2);
        this.y = C.clamp(this.y, this.radius + 2, C.WORLD_H - this.radius - 2);

        // Flashlight always follows the mouse direction when pointer is active (even while sprinting/defending!).
        let targetAngle = this.aimAngle;
        if (input.pointerActive) {
          targetAngle = Math.atan2(input.pointerY - this.y, input.pointerX - this.x);
        } else if (this.moving) {
          targetAngle = Math.atan2(iy, ix);
        }
        this.aimAngle = C.lerpAngle(this.aimAngle, targetAngle, C.clamp(dt * 24, 0, 1));
        this.facing = facingFromAngle(this.aimAngle);

        // Resolve animation state & frame index
        if (this.defending) {
          this.animState = 'defending';
          this.animFrame = Math.floor(this.animTime * 6) % 2;
        } else if (this.moving || Math.hypot(this.vx, this.vy) > 18) {
          this.animState = 'walking';
          this.animFrame = Math.floor(this.stepPhase * 1.15) % 4;
        } else {
          this.animState = 'idle';
          this.animFrame = Math.floor(this.animTime * 2.1) % 2;
        }

        // Limited flashlight energy + slow automatic regeneration!
        if (this.flashlightRechargeLock) {
          // Automatic recovery after hitting 0%: re-engages smoothly at 22% energy.
          const regen = inWarmSanctuary ? 18.0 : 8.0;
          this.oil = Math.min(this.maxOil, this.oil + regen * dt);
          if (this.oil >= 22) {
            this.flashlightRechargeLock = false;
            this.flashlightOn = true;
          }
        } else if (!this.flashlightOn) {
          // Conserve/recharge faster while flashlight is switched off (Q)
          const regen = inWarmSanctuary ? 16.0 : 10.0;
          this.oil = Math.min(this.maxOil, this.oil + regen * dt);
        } else if (inWarmSanctuary && !this.targetLocked) {
          // Campfire & lit braziers gently recharge your flashlight energy!
          this.oil = Math.min(this.maxOil, this.oil + 7.5 * dt);
        } else if (this.targetLocked) {
          // Focusing the beam on a target drains slightly more energy.
          this.oil = Math.max(0, this.oil - 5.2 * dt);
        } else if (this.moving || this.sprinting || this.defending) {
          const drain = this.oilDrainRate * (this.sprinting ? 1.45 : (this.defending ? 1.15 : 1.0));
          this.oil = Math.max(0, this.oil - drain * dt);
        } else {
          // Calm standing pause: slow passive trickle regeneration!
          this.oil = Math.min(this.maxOil, this.oil + 2.4 * dt);
        }

        if (this.oil <= 0.05 && !this.flashlightRechargeLock) {
          this.oil = 0;
          this.flashlightRechargeLock = true;
          this.flashlightOn = false;
        }

        if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      },

      /**
       * Renders the crisp pixel-art Night Watchman with idle, walking, and defending animations!
       * Drawn in 480x280 native pixel space (2x upscaled cleanly onto 960x560 canvas).
       */
      draw(ctx, time) {
        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const f = this.animFrame;
        const dir = this.facing;
        const isDefending = this.animState === 'defending';
        const isWalking = this.animState === 'walking';

        // Per-state vertical bob & leg stride
        let bodyBob = 0;
        let leftFootY = 0;
        let rightFootY = 0;
        let cloakSway = 0;

        if (isDefending) {
          bodyBob = 1; // low braced stance
          leftFootY = 1;
          rightFootY = 1;
          cloakSway = Math.floor(time * 8) % 2 === 0 ? -1 : 1;
        } else if (isWalking) {
          // Classic 4-frame RPG walk cycle
          bodyBob = (f === 1 || f === 3) ? -1 : 0;
          leftFootY = f === 0 ? -1 : (f === 2 ? 1 : 0);
          rightFootY = f === 2 ? -1 : (f === 0 ? 1 : 0);
          cloakSway = (f === 1 || f === 2) ? -1 : 1;
        } else {
          // Calm breathing idle
          bodyBob = f === 1 ? -1 : 0;
          cloakSway = Math.sin(time * 2.6) > 0.35 ? 1 : 0;
        }

        const by = y + bodyBob;
        const blink = !isDefending && Math.sin(time * 1.9) > 0.975;

        ctx.save();
        if (this.invulnTimer > 0 && Math.floor(time * 16) % 2 === 0) {
          ctx.globalAlpha = 0.52;
        }

        // Ground contact shadow (wider when bracing in defend stance)
        px(ctx, x - (isDefending ? 6 : 5), y + 4, isDefending ? 12 : 10, 3, 'rgba(5, 11, 24, 0.62)');

        // Defending back ward glow ring under feet
        if (isDefending) {
          const pulse = 0.45 + Math.sin(time * 14) * 0.2;
          ctx.strokeStyle = this.defendFlash > 0
            ? 'rgba(255, 245, 190, 0.95)'
            : `rgba(255, 198, 92, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.stroke();
        }

        // ---- Back-layer Scarf Tail (waves while walking/defending/idle!) ----
        const scarfX = dir === 'right' ? x - 5 : (dir === 'left' ? x + 3 : x - 4 + cloakSway);
        const scarfY = by - 3;
        px(ctx, scarfX, scarfY, 3, 2, '#9e3e26');
        px(ctx, scarfX + (dir === 'right' ? -1 : (dir === 'left' ? 1 : 0)), scarfY + 2, 2, 2, '#c95632');

        // ---- Animated Boots ----
        const stanceW = isDefending ? 4 : 3;
        px(ctx, x - stanceW, y + 3 + leftFootY, 2, 2, '#241814');
        px(ctx, x + stanceW - 2, y + 3 + rightFootY, 2, 2, '#241814');

        // ---- Cloak / Ranger Tunic ----
        px(ctx, x - 4, by - 3, 8, 6, '#182840');
        px(ctx, x - 3, by - 3, 6, 5, '#264266');
        // Leather belt & brass buckle
        px(ctx, x - 3, by + 1, 6, 1, '#473021');
        px(ctx, x, by + 1, 2, 1, '#f0ba54');
        // Warm crimson-amber collar scarf
        px(ctx, x - 3, by - 4, 6, 2, '#c95632');
        px(ctx, x - 2, by - 4, 4, 1, '#e87948');

        // Subtle shoulder shading when facing up vs down/side
        if (dir === 'up') {
          px(ctx, x - 3, by - 2, 6, 4, '#1f3654');
          px(ctx, x - 1, by - 2, 2, 3, '#c95632'); // scarf trailing down back
        } else {
          // Brass cloak clasp
          px(ctx, x, by - 2, 1, 2, '#ffe08a');
        }

        // ---- Head & Face (directional!) ----
        if (dir === 'up') {
          px(ctx, x - 2, by - 7, 4, 3, '#1e283b'); // back of hair/collar
        } else {
          px(ctx, x - 2, by - 7, 4, 3, '#e8be98');
          if (!blink) {
            if (dir === 'down') {
              px(ctx, x - 2, by - 6, 1, 1, '#181c2b');
              px(ctx, x + 1, by - 6, 1, 1, '#181c2b');
            } else if (dir === 'right') {
              px(ctx, x + 1, by - 6, 1, 1, '#181c2b');
            } else if (dir === 'left') {
              px(ctx, x - 2, by - 6, 1, 1, '#181c2b');
            }
          }
          // Focused brow pixel while defending!
          if (isDefending) {
            px(ctx, x - 2, by - 7, 4, 1, '#63432e');
          }
        }

        // ---- Watchman Wide-Brim Hat ----
        px(ctx, x - 5, by - 8, 10, 2, '#172030');
        px(ctx, x - 4, by - 10, 8, 2, '#24324a');
        px(ctx, x - 3, by - 11, 6, 2, '#2c3d59');
        px(ctx, x - 3, by - 9, 6, 1, '#e09d42'); // brass hatband
        px(ctx, x - 2, by - 11, 3, 1, '#4d658a'); // moonlit hat rim

        // ---- Held Brass Lantern (swings gently while walking, tucks in while defending) ----
        const oilRatio = C.clamp(this.oil / this.maxOil, 0, 1);
        const swing = isWalking ? Math.round(Math.sin(this.stepPhase * 1.4)) : 0;
        const lanAngle = isDefending ? this.aimAngle - 0.55 : this.aimAngle;
        const lx = Math.round(x + Math.cos(lanAngle) * (isDefending ? 6 : 7));
        const ly = Math.round(by - 2 + Math.sin(lanAngle) * 5 + (isDefending ? -1 : swing * 0.6));

        const beamActive = this.isBeamActive();
        px(ctx, lx - 1, ly - 3, 3, 1, '#c99543');
        px(ctx, lx - 2, ly - 2, 5, 5, '#8f6127');
        px(ctx, lx - 1, ly - 1, 3, 3, beamActive ? (this.targetLocked ? '#fff5bd' : '#ffaa38') : '#383d4a');
        if (beamActive) {
          px(ctx, lx, ly - 1, 1, 2, this.targetLocked ? '#ffffff' : '#fff5bd');
        }

        // ---- Raised Oak-and-Brass Ward Shield (Defending animation!) ----
        if (isDefending) {
          const sx = Math.round(x + Math.cos(this.aimAngle) * 8);
          const sy = Math.round(by - 2 + Math.sin(this.aimAngle) * 6);

          // Golden energy ward arc in front of shield
          const arcColor = this.defendFlash > 0 ? '#fff7c4' : '#ffbf52';
          ctx.strokeStyle = arcColor;
          ctx.lineWidth = this.defendFlash > 0 ? 3 : 2;
          ctx.beginPath();
          ctx.arc(x, by - 1, 11, this.aimAngle - 1.05, this.aimAngle + 1.05);
          ctx.stroke();

          // Pixel shield sprite
          px(ctx, sx - 3, sy - 3, 6, 7, '#3d281c');
          px(ctx, sx - 2, sy - 2, 4, 5, '#7a5233');
          px(ctx, sx - 2, sy - 2, 4, 1, '#e8b354');
          px(ctx, sx - 2, sy + 2, 4, 1, '#e8b354');
          px(ctx, sx - 1, sy - 1, 2, 3, '#fff0ab'); // glowing brass boss

          // Extra block burst pixels right on shield impact
          if (this.defendFlash > 0) {
            px(ctx, sx - 4, sy - 4, 2, 2, '#fff7cc');
            px(ctx, sx + 3, sy + 2, 2, 2, '#ffbf52');
            px(ctx, sx + 2, sy - 5, 1, 2, '#fff7cc');
          }
        }

        ctx.restore();
      }
    };

    return player;
  }

  NW.Player = {
    createPlayer
  };
})(window.NightWatch = window.NightWatch || {});
