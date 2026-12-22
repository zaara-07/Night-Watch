(function (NW) {
  'use strict';

  const C = NW.Collision;

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  function createPlayer(spawn) {
    const player = {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      radius: 11.5,
      baseSpeed: 152,
      sprintSpeed: 218,
      aimAngle: spawn.aimAngle !== undefined ? spawn.aimAngle : -Math.PI * 0.5,
      maxHp: 3,
      hp: 3,
      maxOil: 100,
      oil: 100,
      oilDrainRate: 2.0,
      maxFlares: 3,
      flares: 2,
      flareCooldown: 0,
      invulnTimer: 0,
      stepPhase: 0,
      moving: false,
      sprinting: false,
      lanternHalfCone: 0.56,
      maxLanternRange: 255,
      minLanternRange: 64,

      getLanternX() {
        return this.x + Math.cos(this.aimAngle) * 14;
      },
      getLanternY() {
        return this.y + Math.sin(this.aimAngle) * 14;
      },
      getLanternRange() {
        const ratio = C.clamp(this.oil / this.maxOil, 0, 1);
        return C.lerp(this.minLanternRange, this.maxLanternRange, Math.pow(ratio, 0.72));
      },

      update(dt, input, walls, inWarmSanctuary) {
        let ix = 0;
        let iy = 0;
        if (input.up) iy -= 1;
        if (input.down) iy += 1;
        if (input.left) ix -= 1;
        if (input.right) ix += 1;

        const len = Math.hypot(ix, iy);
        this.moving = len > 0.01;
        this.sprinting = this.moving && input.sprint && this.oil > 2;

        const targetSpeed = this.sprinting ? this.sprintSpeed : this.baseSpeed;
        if (this.moving) {
          ix /= len;
          iy /= len;
          this.vx = C.lerp(this.vx, ix * targetSpeed, C.clamp(dt * 14, 0, 1));
          this.vy = C.lerp(this.vy, iy * targetSpeed, C.clamp(dt * 14, 0, 1));
          this.stepPhase += dt * (this.sprinting ? 14 : 9.5);
        } else {
          this.vx = C.lerp(this.vx, 0, C.clamp(dt * 16, 0, 1));
          this.vy = C.lerp(this.vy, 0, C.clamp(dt * 16, 0, 1));
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;
        C.resolveCircleWalls(this, walls);

        let targetAngle = this.aimAngle;
        if (input.pointerActive) {
          targetAngle = Math.atan2(input.pointerY - this.y, input.pointerX - this.x);
        } else if (this.moving) {
          targetAngle = Math.atan2(iy, ix);
        }
        this.aimAngle = C.lerpAngle(this.aimAngle, targetAngle, C.clamp(dt * 18, 0, 1));

        // Central campfire & lit braziers keep you warm and top oil slowly back up to 42%.
        if (inWarmSanctuary) {
          if (this.oil < 42) {
            this.oil = Math.min(42, this.oil + dt * 7.0);
          }
        } else {
          const drain = this.oilDrainRate * (this.sprinting ? 1.5 : 1.0);
          this.oil = Math.max(0, this.oil - drain * dt);
        }

        if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      },

      /**
       * Crisp pixel-art Night Watchman drawn in 480x280 native pixel space!
       */
      draw(ctx, time) {
        const x = Math.floor(this.x * 0.5);
        const y = Math.floor(this.y * 0.5);
        const bob = this.moving ? (Math.floor(this.stepPhase * 1.4) % 2) : 0;
        const step = this.moving ? Math.round(Math.sin(this.stepPhase * 1.8)) : 0;
        const faceLeft = Math.cos(this.aimAngle) < -0.15;

        ctx.save();
        if (this.invulnTimer > 0 && Math.floor(time * 16) % 2 === 0) {
          ctx.globalAlpha = 0.52;
        }

        // Ground shadow
        px(ctx, x - 5, y + 4, 10, 3, 'rgba(6, 12, 24, 0.55)');

        // Animated pixel boots
        px(ctx, x - 3, y + 3 + (step > 0 ? -1 : 0), 2, 2, '#2a1d19');
        px(ctx, x + 1, y + 3 + (step < 0 ? -1 : 0), 2, 2, '#2a1d19');

        // Forest ranger cloak/coat body
        const by = y - bob;
        px(ctx, x - 4, by - 3, 8, 6, '#1f324d');
        px(ctx, x - 3, by - 3, 6, 5, '#2b476b');
        // Warm scarf & brass cloak clasp
        px(ctx, x - 3, by - 3, 6, 2, '#c45b33');
        px(ctx, x, by - 2, 2, 2, '#f2bd57');

        // Face peeking beneath wide-brim hat
        px(ctx, x - 2, by - 6, 4, 3, '#e8bc96');
        px(ctx, faceLeft ? x - 2 : x + 1, by - 5, 1, 1, '#1c1824');

        // Watchman wide-brim hat
        px(ctx, x - 5, by - 7, 10, 2, '#1c2433');
        px(ctx, x - 3, by - 10, 6, 3, '#253147');
        px(ctx, x - 3, by - 8, 6, 1, '#d99843'); // brass hatband
        px(ctx, x - 2, by - 10, 3, 1, '#445878');

        // Held brass lantern extended toward aimAngle!
        const lx = Math.round(x + Math.cos(this.aimAngle) * 7);
        const ly = Math.round(by - 2 + Math.sin(this.aimAngle) * 5);
        const oilRatio = C.clamp(this.oil / this.maxOil, 0, 1);
        // Handle
        px(ctx, lx - 1, ly - 3, 3, 1, '#c99543');
        // Brass casing
        px(ctx, lx - 2, ly - 2, 5, 5, '#8f6127');
        // Glowing warm orange flame inside glass
        px(ctx, lx - 1, ly - 1, 3, 3, oilRatio > 0.05 ? '#ffaa38' : '#4a3d33');
        if (oilRatio > 0.05) {
          px(ctx, lx, ly - 1, 1, 2, '#fff4b8');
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
