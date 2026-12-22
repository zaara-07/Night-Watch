(function (NW) {
  'use strict';

  const C = NW.Collision;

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
      oilDrainRate: 2.15,
      maxFlares: 3,
      flares: 2,
      flareCooldown: 0,
      invulnTimer: 0,
      stepPhase: 0,
      moving: false,
      sprinting: false,
      lanternHalfCone: 0.54, // ~62° total beam spread
      maxLanternRange: 255,
      minLanternRange: 62,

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

      update(dt, input, walls, inLitBrazierZone) {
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

        // Aim lantern toward mouse when pointer moved, else smoothly follow movement direction
        let targetAngle = this.aimAngle;
        if (input.pointerActive) {
          targetAngle = Math.atan2(input.pointerY - this.y, input.pointerX - this.x);
        } else if (this.moving) {
          targetAngle = Math.atan2(iy, ix);
        }
        this.aimAngle = C.lerpAngle(this.aimAngle, targetAngle, C.clamp(dt * 18, 0, 1));

        // Lantern oil drains gently; standing beside a lit brazier warms & slows drain (+ tiny refill to 35%!)
        if (inLitBrazierZone) {
          if (this.oil < 35) {
            this.oil = Math.min(35, this.oil + dt * 5.5);
          }
        } else {
          const drain = this.oilDrainRate * (this.sprinting ? 1.55 : 1.0);
          this.oil = Math.max(0, this.oil - drain * dt);
        }

        if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      },

      draw(ctx, time) {
        // Blink gently during post-hit invulnerability
        if (this.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
          ctx.save();
          ctx.globalAlpha = 0.55;
        } else {
          ctx.save();
        }

        const bob = this.moving ? Math.sin(this.stepPhase * 2) * 1.4 : Math.sin(time * 2.5) * 0.4;

        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 8, 13, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(this.x, this.y + bob);

        // Coat / shoulders oriented toward aim
        ctx.save();
        ctx.rotate(this.aimAngle);

        // Dark slate-navy watchman cloak
        ctx.fillStyle = '#202b40';
        ctx.strokeStyle = '#6f82a4';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 10, 13.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Brass shoulder clasp
        ctx.fillStyle = '#d8a653';
        ctx.fillRect(-1, -8, 3, 16);

        // Extended lantern arm + brass lantern
        ctx.strokeStyle = '#33425e';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(4, 6);
        ctx.lineTo(13, 2);
        ctx.stroke();

        const oilRatio = C.clamp(this.oil / this.maxOil, 0, 1);
        ctx.fillStyle = '#c99543';
        ctx.beginPath();
        ctx.arc(14, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = oilRatio > 0.05 ? '#fff0b3' : '#5f4b38';
        ctx.beginPath();
        ctx.arc(14, 0, 3.1, 0, Math.PI * 2);
        ctx.fill();

        // Watchman wide-brim hat
        ctx.fillStyle = '#151b28';
        ctx.strokeStyle = '#9aa8c4';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(-1, 0, 8.2, 9.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Hat band
        ctx.fillStyle = '#c99543';
        ctx.beginPath();
        ctx.arc(-1, 0, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c2436';
        ctx.beginPath();
        ctx.arc(-1.5, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
        ctx.restore();
      }
    };

    return player;
  }

  NW.Player = {
    createPlayer
  };
})(window.NightWatch = window.NightWatch || {});
