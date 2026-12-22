(function (NW) {
  'use strict';

  const WORLD_W = 960;
  const WORLD_H = 560;
  const TILE_SIZE = 40;
  const COLS = WORLD_W / TILE_SIZE; // 24
  const ROWS = WORLD_H / TILE_SIZE; // 14

  function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function distSq(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }

  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function angleDiff(from, to) {
    return normalizeAngle(to - from);
  }

  function lerpAngle(from, to, t) {
    return from + angleDiff(from, to) * t;
  }

  function circlesOverlap(x1, y1, r1, x2, y2, r2) {
    const sum = r1 + r2;
    return distSq(x1, y1, x2, y2) <= sum * sum;
  }

  function pointInRect(px, py, rect) {
    return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  }

  /**
   * Pushes a circle out of an axis-aligned rectangle if overlapping.
   * Returns true if a collision occurred.
   */
  function resolveCircleRect(entity, rect) {
    const closestX = clamp(entity.x, rect.x, rect.x + rect.w);
    const closestY = clamp(entity.y, rect.y, rect.y + rect.h);
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const dSq = dx * dx + dy * dy;
    const r = entity.radius;

    if (dSq >= r * r) {
      return false;
    }

    if (dSq > 0.0001) {
      const d = Math.sqrt(dSq);
      const overlap = r - d;
      entity.x += (dx / d) * overlap;
      entity.y += (dy / d) * overlap;
    } else {
      // Center is inside the rect — push out along shallowest axis.
      const left = Math.abs(entity.x - rect.x);
      const right = Math.abs(rect.x + rect.w - entity.x);
      const top = Math.abs(entity.y - rect.y);
      const bottom = Math.abs(rect.y + rect.h - entity.y);
      const min = Math.min(left, right, top, bottom);
      if (min === left) entity.x = rect.x - r;
      else if (min === right) entity.x = rect.x + rect.w + r;
      else if (min === top) entity.y = rect.y - r;
      else entity.y = rect.y + rect.h + r;
    }
    return true;
  }

  /**
   * Resolves circle collision against all solid wall rectangles and world bounds.
   */
  function resolveCircleWalls(entity, walls) {
    let hit = false;
    // Two passes ensure smooth corner sliding without jitter.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < walls.length; i++) {
        if (resolveCircleRect(entity, walls[i])) {
          hit = true;
        }
      }
      entity.x = clamp(entity.x, entity.radius, WORLD_W - entity.radius);
      entity.y = clamp(entity.y, entity.radius, WORLD_H - entity.radius);
    }
    return hit;
  }

  /**
   * Slab-method raycast against an AABB.
   * Ray: (ox, oy) + t * (dx, dy) for t in [0, maxDist] (dx, dy must be normalized).
   * Returns distance t on hit, or maxDist + 1 if no hit.
   */
  function rayVsRect(ox, oy, dx, dy, maxDist, rect) {
    const invX = dx !== 0 ? 1 / dx : 1e12;
    const invY = dy !== 0 ? 1 / dy : 1e12;

    const t1 = (rect.x - ox) * invX;
    const t2 = (rect.x + rect.w - ox) * invX;
    const t3 = (rect.y - oy) * invY;
    const t4 = (rect.y + rect.h - oy) * invY;

    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));

    if (tmax < 0 || tmin > tmax || tmin > maxDist) {
      return maxDist + 1;
    }
    return tmin >= 0 ? tmin : 0;
  }

  /**
   * Casts a single ray against an array of wall/occluder rectangles.
   * Returns { x, y, dist, hit }.
   */
  function raycastWalls(ox, oy, angle, maxDist, occluders) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let closest = maxDist;
    let hit = false;

    for (let i = 0; i < occluders.length; i++) {
      const t = rayVsRect(ox, oy, dx, dy, closest, occluders[i]);
      if (t < closest) {
        closest = t;
        hit = true;
      }
    }

    return {
      x: ox + dx * closest,
      y: oy + dy * closest,
      dist: closest,
      hit
    };
  }

  /**
   * Returns true if no occluder blocks the segment from (x1, y1) to (x2, y2).
   */
  function hasLineOfSight(x1, y1, x2, y2, occluders) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return true;
    const ndx = dx / d;
    const ndy = dy / d;

    for (let i = 0; i < occluders.length; i++) {
      const t = rayVsRect(x1, y1, ndx, ndy, d - 1, occluders[i]);
      if (t < d - 1) {
        return false;
      }
    }
    return true;
  }

  /**
   * Checks whether a point is illuminated by the player's directional lantern beam.
   */
  function isPointInCone(px, py, ox, oy, aimAngle, halfCone, range, occluders) {
    const dx = px - ox;
    const dy = py - oy;
    const dSq = dx * dx + dy * dy;
    if (dSq > range * range) return false;
    const angle = Math.atan2(dy, dx);
    if (Math.abs(angleDiff(aimAngle, angle)) > halfCone) return false;
    return hasLineOfSight(ox, oy, px, py, occluders);
  }

  function gridToWorldCenter(col, row) {
    return {
      x: col * TILE_SIZE + TILE_SIZE * 0.5,
      y: row * TILE_SIZE + TILE_SIZE * 0.5
    };
  }

  NW.Collision = {
    WORLD_W,
    WORLD_H,
    TILE_SIZE,
    COLS,
    ROWS,
    clamp,
    lerp,
    distSq,
    dist,
    normalizeAngle,
    angleDiff,
    lerpAngle,
    circlesOverlap,
    pointInRect,
    resolveCircleRect,
    resolveCircleWalls,
    rayVsRect,
    raycastWalls,
    hasLineOfSight,
    isPointInCone,
    gridToWorldCenter
  };
})(window.NightWatch = window.NightWatch || {});
