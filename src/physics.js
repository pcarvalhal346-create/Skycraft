// Física AABB contra voxels (separação por eixo), usada pelo jogador e pelas criaturas.
import { B } from './blocks.js';

export function collides(world, x, y, z, w, h) {
  const x0 = Math.floor(x - w), x1 = Math.floor(x + w - 1e-6), y0 = Math.floor(y), y1 = Math.floor(y + h - 1e-6), z0 = Math.floor(z - w), z1 = Math.floor(z + w - 1e-6);
  for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) if (world.isSolid(i, j, k)) return true;
  return false;
}
export function inBlock(world, b, id) {
  const x0 = Math.floor(b.pos.x - b.w), x1 = Math.floor(b.pos.x + b.w), y0 = Math.floor(b.pos.y), y1 = Math.floor(b.pos.y + b.h * 0.9), z0 = Math.floor(b.pos.z - b.w), z1 = Math.floor(b.pos.z + b.w);
  for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) if (world.getBlock(i, j, k) === id) return true;
  return false;
}
export function moveBody(world, b, dt) {
  const v = b.vel;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt / 0.35));
  const sdt = dt / steps; const wasGround = b.onGround;
  b.onGround = false; b.hitH = false; b.hitUp = false;
  for (let s = 0; s < steps; s++) {
    const dy = v.y * sdt;
    if (dy) {
      const ny = b.pos.y + dy;
      if (collides(world, b.pos.x, ny, b.pos.z, b.w, b.h)) {
        if (dy < 0) { b.pos.y = Math.floor(ny) + 1; b.onGround = true; } else { b.pos.y = Math.floor(ny + b.h) - b.h - 0.001; b.hitUp = true; }
        v.y = 0;
      } else b.pos.y = ny;
    }
    for (const ax of ['x', 'z']) {
      const d = v[ax] * sdt; if (!d) continue;
      const nx = ax === 'x' ? b.pos.x + d : b.pos.x, nz = ax === 'z' ? b.pos.z + d : b.pos.z;
      if (collides(world, nx, b.pos.y, nz, b.w, b.h)) {
        // degrau automático para criaturas (meio bloco) — o jogador precisa pular, como no original
        if (b.autoStep && (b.onGround || wasGround) && !collides(world, nx, b.pos.y + 1.01, nz, b.w, b.h) ) { b.stepUp = true; }
        b.hitH = true; v[ax] = 0;
      } else {
        if (b.sneakEdge && (wasGround || b.onGround) && !collides(world, nx, b.pos.y - 0.6, nz, b.w, 0.5)) { v[ax] = 0; continue; }
        if (ax === 'x') b.pos.x = nx; else b.pos.z = nz;
      }
    }
  }
}
export const LIQUIDS = [B.water, B.lava];
