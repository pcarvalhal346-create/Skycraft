// Geração procedural: relevo, biomas, cavernas, minérios, árvores, vila inicial e masmorras ("Túmulos").
import { Simplex, mulberry32, hashInt, clamp, lerp, smooth } from './util.js';
import { B, BLOCKS } from './blocks.js';

import { CH, CM, CA, WH, SEA, idx } from './engine/config.js';
export { CH, WH, SEA, idx };
export const REG = 96;
// O gerador decide minérios, decoração e árvores em "células" fixas de 16x16 (independentes do tamanho do
// chunk): assim o mesmo seed produz exatamente o mesmo mundo com chunks de 16 ou 32 e os saves continuam válidos.
const CELL = 16;

export const BIOMES = [
  { name: 'Oceano', grass: [70, 150, 90] },
  { name: 'Praia', grass: [140, 190, 90] },
  { name: 'Prados de Hearthvale', grass: [128, 190, 80] },
  { name: 'Floresta Antiga', grass: [92, 168, 60] },
  { name: 'Taiga de Pinheiros', grass: [86, 140, 82] },
  { name: 'Tundra Gélida', grass: [160, 168, 110] },
  { name: 'Picos Nevados', grass: [140, 160, 130] },
  { name: 'Pântano Sombrio', grass: [100, 118, 62] },
  { name: 'Terras de Cinza', grass: [130, 120, 80] },
];
export const BI = { OCEAN: 0, BEACH: 1, MEADOW: 2, FOREST: 3, PINE: 4, TUNDRA: 5, PEAKS: 6, MARSH: 7, ASH: 8 };

const DUNGEON_NAMES = ['Kragheim', 'Valdrun', 'Myrkhol', 'Skjoldvik', 'Ormgard', 'Trollsgrav', 'Ulfhaven', 'Hvitfjell', 'Draugmoor', 'Jarnhall', 'Grimsted', 'Svartbrekka', 'Isholm', 'Bjornheim', 'Ravnskar', 'Askeholm', 'Nordvakt', 'Frostgrav'];

export class WorldGen {
  constructor(seed) {
    this.seed = seed | 0;
    this.n = new Simplex(seed);
    this.n2 = new Simplex(seed + 101);
    this.n3 = new Simplex(seed + 202);
    this.cave = new Simplex(seed + 303);
    this.dungeons = new Map();
    const raw = this.rawHeight(0, 0);
    this.VY = clamp(Math.round(raw.h), SEA + 4, 66);
  }
  climate(x, z) {
    const n = this.n2;
    let temp = n.fbm2(x / 900 + 100, z / 900, 3) * 1.3;
    let hum = n.fbm2(x / 700 - 300, z / 700 + 50, 3) * 1.3;
    const d = Math.hypot(x, z);
    const f = 1 - smooth(clamp((d - 70) / 140, 0, 1));
    temp = lerp(temp, 0.05, f); hum = lerp(hum, -0.12, f);
    return [temp, hum];
  }
  rawHeight(x, z) {
    const n = this.n;
    const d = Math.hypot(x, z);
    let cont = n.fbm2(x / 700, z / 700, 4) * 1.2 + 0.12;
    cont += Math.max(0, 1 - d / 380) * 0.55;
    const [temp, hum] = this.climate(x, z);
    let mount = smooth(clamp((n.fbm2(x / 520 + 700, z / 520 - 200, 3) - 0.08) / 0.4, 0, 1));
    mount *= 1 - Math.max(0, 1 - d / 160);
    const ridge = n.ridge2(x / 170, z / 170, 4);
    const detail = n.fbm2(x / 55, z / 55, 3);
    const hills = n.fbm2(x / 160 + 40, z / 160 - 40, 3);
    const land = smooth(clamp((cont + 0.15) / 0.25, 0, 1));
    const hOcean = SEA - 5 + cont * 22 + detail * 3;
    let hLand = SEA + 3 + cont * 12 + detail * 4 + hills * 9 + mount * (ridge * ridge * 62 + 10);
    const marsh = smooth(clamp((hum - 0.22) / 0.2, 0, 1)) * smooth(clamp((temp + 0.1) / 0.2, 0, 1)) * (1 - mount);
    hLand = lerp(hLand, SEA + 1 + detail * 2.2, marsh * 0.85);
    const ash = smooth(clamp((temp - 0.3) / 0.15, 0, 1)) * smooth(clamp((-hum - 0.05) / 0.15, 0, 1));
    hLand += ash * Math.abs(detail) * 10;
    let h = lerp(hOcean, hLand, land);
    return { h, temp, hum, mount, land, marsh, ash };
  }
  // Informação de superfície determinística (usada por árvores, estruturas e spawns)
  surface(x, z) {
    const r = this.rawHeight(x, z);
    const d = Math.hypot(x, z);
    if (this.VY !== undefined) {
      const f = 1 - smooth(clamp((d - 34) / 22, 0, 1));
      if (f > 0) r.h = lerp(r.h, this.VY, f);
    }
    const h = Math.floor(r.h);
    let biome;
    if (h < SEA - 1 && r.land < 0.5) biome = BI.OCEAN;
    else if (h <= SEA + 1 && r.land < 0.8 && r.marsh < 0.4 && r.ash < 0.5) biome = BI.BEACH;
    else if (h > 96 || (r.mount > 0.55 && h > 82)) biome = BI.PEAKS;
    else if (r.temp < -0.32) biome = r.hum < -0.05 ? BI.TUNDRA : BI.PINE;
    else if (r.temp < -0.1) biome = BI.PINE;
    else if (r.ash > 0.5) biome = BI.ASH;
    else if (r.marsh > 0.45) biome = BI.MARSH;
    else if (r.hum > 0.02) biome = BI.FOREST;
    else biome = BI.MEADOW;
    return { h, biome, temp: r.temp, hum: r.hum };
  }

  // ---------- geração de chunk ----------
  generate(chunk) {
    const { cx, cz } = chunk; const bl = chunk.blocks; const x0 = cx * CH, z0 = cz * CH;
    const heights = new Int16Array(CA); const biomes = chunk.biomes;
    for (let lz = 0; lz < CH; lz++) for (let lx = 0; lx < CH; lx++) {
      const wx = x0 + lx, wz = z0 + lz;
      const s = this.surface(wx, wz); const h = clamp(s.h, 2, WH - 2);
      heights[lx + lz * CH] = h; biomes[lx + lz * CH] = s.biome;
      const bio = s.biome;
      const depthDirt = 3 + ((hashInt(wx, wz, 5) & 3) >> 1);
      for (let y = 0; y <= h; y++) {
        let id = B.stone;
        if (y === 0 || (y < 3 && hashInt(wx, y, wz) % 3 === 0)) id = B.bedrock;
        else if (y > h - depthDirt) {
          const top = y === h;
          switch (bio) {
            case BI.OCEAN: id = h < SEA - 8 ? B.gravel : B.sand; break;
            case BI.BEACH: id = y > h - 3 ? B.sand : B.sandstone; break;
            case BI.PEAKS: id = top ? (h > 88 ? B.snow : B.snow_grass) : (h > 90 ? B.stone : B.dirt); break;
            case BI.TUNDRA: id = top ? (hashInt(wx, wz, 9) % 9 === 0 ? B.gravel : B.snow_grass) : B.dirt; break;
            case BI.PINE: id = top ? (s.temp < -0.25 ? B.snow_grass : B.grass) : B.dirt; break;
            case BI.MARSH: id = top ? (hashInt(wx, wz, 11) % 4 === 0 ? B.mud : B.grass) : (y > h - 2 ? B.mud : B.dirt); break;
            case BI.ASH: id = top ? B.ash : y > h - 2 ? B.ash : B.basalt; break;
            default: id = top ? B.grass : B.dirt;
          }
          if (top && h < SEA && bio !== BI.OCEAN && bio !== BI.ASH) id = bio === BI.MARSH ? B.mud : B.dirt;
        } else if (bio === BI.ASH && y > h - 8) id = B.basalt;
        bl[idx(lx, y, lz)] = id;
      }
      if (h < SEA) {
        const cold = s.temp < -0.3 || bio === BI.PEAKS;
        for (let y = h + 1; y <= SEA; y++) bl[idx(lx, y, lz)] = bio === BI.ASH ? B.lava : (y === SEA && cold ? B.ice : B.water);
      }
      // lagoas de lava nas terras de cinza
      if (bio === BI.ASH && h >= SEA && this.n3.noise2(wx / 22, wz / 22) > 0.62) { bl[idx(lx, h, lz)] = B.lava; bl[idx(lx, h - 1, lz)] = B.lava; }
      // obsidiana exposta
      if (bio === BI.ASH && this.n3.noise2(wx / 9 + 50, wz / 9) > 0.7) bl[idx(lx, h, lz)] = B.obsidian;
    }
    this.carveCaves(chunk, heights);
    // minérios + decoração por célula de 16, com o mesmo gerador aleatório sequencial por célula
    for (let gz = z0; gz < z0 + CH; gz += CELL) for (let gx = x0; gx < x0 + CH; gx += CELL) {
      const rng = mulberry32(hashInt(gx >> 4, gz >> 4, this.seed));
      const cell = { lx0: gx - x0, lz0: gz - z0 };
      this.ores(chunk, rng, cell);
      this.decorate(chunk, rng, heights, cell);
    }
    this.trees(chunk);
    this.structures(chunk);
    chunk.heights = heights;
  }

  carveCaves(chunk, heights) {
    const bl = chunk.blocks; const x0 = chunk.cx * CH, z0 = chunk.cz * CH; const c = this.cave;
    const SX = (CH >> 2) + 1, SY = WH / 4 + 1; const grid = new Float32Array(SX * SX * SY);
    for (let gx = 0; gx < SX; gx++) for (let gz = 0; gz < SX; gz++) for (let gy = 0; gy < SY; gy++) {
      const x = x0 + gx * 4, y = gy * 4, z = z0 + gz * 4;
      const a = c.noise3(x / 42, y / 26, z / 42), b = c.noise3(x / 42 + 300, y / 26 + 10, z / 42 - 300);
      const spag = a * a + b * b - 0.012;
      const ch = y < 44 ? 0.62 - c.noise3(x / 75 - 100, y / 34, z / 75 + 100) : 1;
      grid[(gx * SX + gz) * SY + gy] = Math.min(spag * 40, ch * 3);
    }
    for (let lx = 0; lx < CH; lx++) for (let lz = 0; lz < CH; lz++) {
      const h = heights[lx + lz * CH]; const gx = lx >> 2, gz = lz >> 2, fx = (lx & 3) / 4, fz = (lz & 3) / 4;
      const maxY = h < SEA + 2 ? h - 6 : h;
      for (let y = 4; y <= maxY; y++) {
        const gy = y >> 2, fy = (y & 3) / 4;
        const g = (X, Z, Y) => grid[((gx + X) * SX + gz + Z) * SY + gy + Y];
        const v = lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), fx), lerp(g(0, 1, 0), g(1, 1, 0), fx), fz), lerp(lerp(g(0, 0, 1), g(1, 0, 1), fx), lerp(g(0, 1, 1), g(1, 1, 1), fx), fz), fy);
        if (v < 0) {
          const i = idx(lx, y, lz); const cur = bl[i];
          if (cur === B.bedrock || cur === B.water || cur === B.lava) continue;
          if (y < h && bl[idx(lx, y + 1, lz)] === B.water) continue;
          bl[i] = y < 11 ? B.lava : B.air;
        }
      }
    }
  }

  ores(chunk, rng, cell) {
    const bl = chunk.blocks; const { lx0, lz0 } = cell;
    const vein = (id, n, ymin, ymax, size, repl = B.stone) => {
      for (let i = 0; i < n; i++) {
        let x = Math.floor(rng() * 16), z = Math.floor(rng() * 16), y = ymin + Math.floor(rng() * (ymax - ymin));
        const s = size[0] + Math.floor(rng() * (size[1] - size[0] + 1));
        for (let k = 0; k < s; k++) {
          if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 0 && y < WH) { const j = idx(lx0 + x, y, lz0 + z); if (bl[j] === repl || (repl === B.stone && bl[j] === B.basalt)) bl[j] = id; }
          const r = rng(); if (r < 0.33) x += rng() < 0.5 ? 1 : -1; else if (r < 0.66) z += rng() < 0.5 ? 1 : -1; else y += rng() < 0.5 ? 1 : -1;
        }
      }
    };
    const bio = chunk.biomes[lx0 + 8 + (lz0 + 8) * CH];
    vein(B.coal_ore, 16, 5, 100, [5, 12]);
    vein(B.iron_ore, 11, 5, 64, [4, 8]);
    vein(B.silver_ore, 4, 5, 40, [3, 6]);
    vein(B.gold_ore, 3, 5, 30, [3, 6]);
    vein(B.soul_ore, 2, 5, 26, [2, 4]);
    vein(B.ori_ore, bio === BI.ASH || bio === BI.PEAKS ? 4 : 2, 5, 20, [2, 4]);
    vein(B.lumen, 2, 5, 42, [2, 4]);
    vein(B.gravel, 5, 10, 90, [6, 14]);
    vein(B.dirt, 5, 30, 90, [6, 14]);
    if (bio === BI.ASH) vein(B.obsidian, 4, 8, 50, [4, 8]);
  }

  decorate(chunk, rng, heights, cell) {
    const bl = chunk.blocks; const x0 = chunk.cx * CH, z0 = chunk.cz * CH;
    for (let lx = cell.lx0; lx < cell.lx0 + 16; lx++) for (let lz = cell.lz0; lz < cell.lz0 + 16; lz++) {
      const h = heights[lx + lz * CH]; if (h >= WH - 2) continue;
      const top = bl[idx(lx, h, lz)], above = bl[idx(lx, h + 1, lz)];
      if (above !== B.air) continue;
      const bio = chunk.biomes[lx + lz * CH]; const r = rng(); const wx = x0 + lx, wz = z0 + lz;
      if (Math.hypot(wx, wz) < 40) { if (top === B.grass && r < 0.05) bl[idx(lx, h + 1, lz)] = B.tallgrass; continue; }
      let p = B.air;
      if (top === B.grass) {
        const fl = this.n3.noise2(wx / 30, wz / 30);
        if (bio === BI.MEADOW) p = r < 0.22 ? B.tallgrass : r < 0.26 ? (fl > 0.2 ? B.flower_yellow : fl < -0.2 ? B.flower_blue : B.flower_red) : B.air;
        else if (bio === BI.FOREST) p = r < 0.12 ? B.tallgrass : r < 0.14 ? B.flower_red : r < 0.155 ? B.mush_brown : r < 0.162 ? B.mush_red : B.air;
        else if (bio === BI.PINE) p = r < 0.06 ? B.tallgrass : r < 0.07 ? B.mush_brown : r < 0.075 ? B.flower_blue : B.air;
        else if (bio === BI.MARSH) p = r < 0.15 ? B.tallgrass : r < 0.19 ? B.reeds : r < 0.21 ? B.mush_red : r < 0.23 ? B.mush_brown : B.air;
        else p = r < 0.1 ? B.tallgrass : B.air;
      } else if (top === B.snow_grass) p = r < 0.015 ? B.flower_blue : r < 0.03 ? B.tallgrass : B.air;
      else if (top === B.ash) p = r < 0.02 ? B.deadbush : B.air;
      else if (top === B.sand && bio === BI.BEACH) p = r < 0.01 ? B.reeds : B.air;
      else if (top === B.mud) p = r < 0.1 ? B.reeds : B.air;
      if (p) bl[idx(lx, h + 1, lz)] = p;
    }
  }

  // Árvores (inclui árvores de chunks vizinhos que atravessam a borda)
  trees(chunk) {
    const x0 = chunk.cx * CH, z0 = chunk.cz * CH;
    const set = (x, y, z, id, onlyAir) => {
      const lx = x - x0, lz = z - z0; if (lx < 0 || lx > CM || lz < 0 || lz > CM || y < 1 || y >= WH) return;
      const i = idx(lx, y, lz); const cur = chunk.blocks[i];
      if (onlyAir) { if (cur === B.air || cur === B.tallgrass) chunk.blocks[i] = id; }
      else if (cur !== B.bedrock) chunk.blocks[i] = id;
    };
    // células de árvore (16x16) cujas copas podem alcançar este chunk (tronco a 1..14 da borda, copa até ±3)
    const c0x = (x0 - 16) >> 4, c1x = (x0 + CH + 15) >> 4, c0z = (z0 - 16) >> 4, c1z = (z0 + CH + 15) >> 4;
    for (let ncx = c0x; ncx <= c1x; ncx++) for (let ncz = c0z; ncz <= c1z; ncz++) {
      const rng = mulberry32(hashInt(ncx, ncz, this.seed, 4242));
      const center = this.surface(ncx * 16 + 8, ncz * 16 + 8);
      const dens = [0, 0, 0.6, 7, 6, 0.5, 0.25, 2.2, 1.2][center.biome];
      let n = Math.floor(dens) + (rng() < dens % 1 ? 1 : 0);
      for (let t = 0; t < n; t++) {
        const wx = ncx * 16 + 1 + Math.floor(rng() * 14), wz = ncz * 16 + 1 + Math.floor(rng() * 14);
        const kindR = rng(), hR = rng(), extra = rng();
        if (Math.hypot(wx, wz) < 46) continue;
        const s = this.surface(wx, wz);
        if (s.h < SEA + 1 || s.h > 100) continue;
        if (this.nearDungeonEntrance(wx, wz)) continue;
        const y = s.h + 1; const bio = s.biome;
        if (bio === BI.ASH) { // árvore morta
          const th = 3 + Math.floor(hR * 3);
          for (let i = 0; i < th; i++) set(wx, y + i, wz, B.log_pine);
          set(wx + 1, y + th - 1, wz, B.log_pine); set(wx - 1, y + th - 2, wz, B.log_pine);
          continue;
        }
        if (bio === BI.PINE || bio === BI.TUNDRA || bio === BI.PEAKS) {
          const th = 7 + Math.floor(hR * 5);
          for (let i = 0; i < th; i++) set(wx, y + i, wz, B.log_pine);
          let r = 1; set(wx, y + th, wz, B.leaves_pine, true); set(wx, y + th + 1, wz, B.leaves_pine, true);
          for (let i = th - 1; i >= 2; i--) {
            const rr = (th - i) % 2 === 0 ? Math.min(r, 3) : Math.max(1, Math.min(r, 3) - 1);
            for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) if (Math.abs(dx) + Math.abs(dz) <= rr + (rr > 1 ? 1 : 0) && (dx || dz)) set(wx + dx, y + i, wz + dz, B.leaves_pine, true);
            if ((th - i) % 2 === 0) r++;
          }
          continue;
        }
        const birch = bio === BI.FOREST && kindR < 0.35;
        const log = birch ? B.log_birch : B.log_oak, lv = birch ? B.leaves_birch : B.leaves_oak;
        const th = (birch ? 5 : 4) + Math.floor(hR * 3) + (bio === BI.MARSH ? 1 : 0);
        for (let i = 0; i < th; i++) set(wx, y + i, wz, log);
        for (let ly = th - 3; ly <= th; ly++) {
          const rr = ly >= th - 1 ? 1 : 2;
          for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
            if (Math.abs(dx) === rr && Math.abs(dz) === rr && (ly === th || extra < 0.5)) continue;
            set(wx + dx, y + ly, wz + dz, lv, true);
          }
        }
        set(wx, y + th + 1, wz, lv, true);
        if (bio === BI.MARSH) for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) for (let k = 1; k < 4; k++) set(wx + dx, y + th - 2 - k, wz + dz, lv, true);
      }
    }
  }

  // ---------- estruturas ----------
  dungeonAt(rx, rz) {
    const k = rx + ',' + rz; if (this.dungeons.has(k)) return this.dungeons.get(k);
    const d = this.makeDungeon(rx, rz); this.dungeons.set(k, d); return d;
  }
  nearDungeonEntrance(x, z) {
    const rx = Math.floor(x / REG), rz = Math.floor(z / REG);
    for (let a = rx - 1; a <= rx + 1; a++) for (let b = rz - 1; b <= rz + 1; b++) { const d = this.dungeonAt(a, b); if (d && Math.abs(d.entrance.x - x) < 8 && Math.abs(d.entrance.z - z) < 8) return true; }
    return false;
  }
  dungeonsAround(x, z, r = 1) {
    const out = []; const rx = Math.floor(x / REG), rz = Math.floor(z / REG);
    for (let a = rx - r; a <= rx + r; a++) for (let b = rz - r; b <= rz + r; b++) { const d = this.dungeonAt(a, b); if (d) out.push(d); }
    return out;
  }
  makeDungeon(rx, rz) {
    const rng = mulberry32(hashInt(rx, rz, this.seed, 77));
    if (rng() > 0.62) return null;
    const ex = rx * REG + 18 + Math.floor(rng() * 60), ez = rz * REG + 18 + Math.floor(rng() * 60);
    if (Math.abs(ex) < 80 && Math.abs(ez) < 80) return null;
    const s = this.surface(ex, ez); if (s.h <= SEA + 1 || s.h > 104) return null;
    const top = s.h + 1;
    const floorY = clamp(top - 16 - Math.floor(rng() * 12), 12, top - 10);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [dx, dz] = dirs[Math.floor(rng() * 4)];
    const boxes = []; const rooms = [];
    const n = top - floorY;
    for (let i = 0; i <= n; i++) {
      const cx = ex + dx * i, cz = ez + dz * i, cy = top - i;
      boxes.push({ x0: cx - (dz ? 1 : 0), x1: cx + (dz ? 1 : 0), z0: cz - (dx ? 1 : 0), z1: cz + (dx ? 1 : 0), y0: cy, y1: cy + 3, stair: true });
    }
    const overl = (a, b, m) => a.x0 - m <= b.x1 && a.x1 + m >= b.x0 && a.z0 - m <= b.z1 && a.z1 + m >= b.z0 && a.y0 - m <= b.y1 && a.y1 + m >= b.y0;
    const mkRoom = (cx, cz, w, d, h, depth) => ({ x0: cx - (w >> 1), x1: cx + (w >> 1), z0: cz - (d >> 1), z1: cz + (d >> 1), y0: floorY, y1: floorY + h - 1, cx, cz, depth });
    const first = mkRoom(ex + dx * (n + 5), ez + dz * (n + 5), 9, 9, 5, 0);
    rooms.push(first); boxes.push(first);
    const corridor = (a, b) => {
      if (a.cx === b.cx) boxes.push({ x0: a.cx - 1, x1: a.cx + 1, z0: Math.min(a.cz, b.cz), z1: Math.max(a.cz, b.cz), y0: floorY, y1: floorY + 3, corr: true });
      else boxes.push({ x0: Math.min(a.cx, b.cx), x1: Math.max(a.cx, b.cx), z0: a.cz - 1, z1: a.cz + 1, y0: floorY, y1: floorY + 3, corr: true });
    };
    const target = 4 + Math.floor(rng() * 4);
    for (let tries = 0; tries < 60 && rooms.length < target; tries++) {
      const p = rooms[Math.floor(rng() * rooms.length)]; const [ddx, ddz] = dirs[Math.floor(rng() * 4)];
      const dist = 12 + Math.floor(rng() * 5); const w = 7 + 2 * Math.floor(rng() * 3), d = 7 + 2 * Math.floor(rng() * 3);
      const r = mkRoom(p.cx + ddx * dist, p.cz + ddz * dist, w, d, 5, p.depth + 1);
      if (boxes.some((b) => !b.corr && overl(r, b, 2))) continue;
      rooms.push(r); boxes.push(r); corridor(p, r);
    }
    const deepest = rooms.reduce((a, b) => (b.depth > a.depth ? b : a), rooms[0]);
    let boss = null;
    for (let t = 0; t < 4 && !boss; t++) {
      const [ddx, ddz] = dirs[(t + Math.floor(rng() * 4)) % 4];
      const r = mkRoom(deepest.cx + ddx * 17, deepest.cz + ddz * 17, 15, 15, 8, deepest.depth + 1);
      if (boxes.some((b) => !b.corr && overl(r, b, 2))) continue;
      boss = r; rooms.push(r); boxes.push(r); corridor(deepest, r);
    }
    if (!boss) { boss = deepest; }
    boss.boss = true;
    const bbox = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const b of boxes) { bbox.x0 = Math.min(bbox.x0, b.x0 - 2); bbox.z0 = Math.min(bbox.z0, b.z0 - 2); bbox.x1 = Math.max(bbox.x1, b.x1 + 2); bbox.z1 = Math.max(bbox.z1, b.z1 + 2); }
    const name = 'Túmulo de ' + DUNGEON_NAMES[hashInt(rx, rz, this.seed, 3) % DUNGEON_NAMES.length];
    return { id: rx + ',' + rz, name, entrance: { x: ex, y: top, z: ez }, dir: [dx, dz], boxes, rooms, boss, bbox, floorY, seed: hashInt(rx, rz, this.seed, 99) };
  }

  structures(chunk) {
    const x0 = chunk.cx * CH, z0 = chunk.cz * CH, x1 = x0 + CM, z1 = z0 + CM;
    const b = new Builder(chunk);
    if (x1 >= -40 && x0 <= 40 && z1 >= -40 && z0 <= 40) buildVillage(b, this.VY);
    for (const d of this.dungeonsAround(x0 + (CH >> 1), z0 + (CH >> 1), 1)) {
      if (d.bbox.x1 < x0 || d.bbox.x0 > x1 || d.bbox.z1 < z0 || d.bbox.z0 > z1) continue;
      buildDungeon(b, d);
    }
  }
}

// Escritor de blocos recortado ao chunk
export class Builder {
  constructor(chunk) { this.c = chunk; this.x0 = chunk.cx * CH; this.z0 = chunk.cz * CH; }
  in(x, y, z) { const lx = x - this.x0, lz = z - this.z0; return lx >= 0 && lx < CH && lz >= 0 && lz < CH && y > 0 && y < WH; }
  set(x, y, z, id) { if (this.in(x, y, z)) this.c.blocks[idx(x - this.x0, y, z - this.z0)] = id; }
  get(x, y, z) { return this.in(x, y, z) ? this.c.blocks[idx(x - this.x0, y, z - this.z0)] : -1; }
  fill(ax, ay, az, bx, by, bz, id, cond) {
    const X0 = Math.max(Math.min(ax, bx), this.x0), X1 = Math.min(Math.max(ax, bx), this.x0 + CM);
    const Z0 = Math.max(Math.min(az, bz), this.z0), Z1 = Math.min(Math.max(az, bz), this.z0 + CM);
    const Y0 = Math.max(Math.min(ay, by), 1), Y1 = Math.min(Math.max(ay, by), WH - 1);
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) for (let y = Y0; y <= Y1; y++) {
      const i = idx(x - this.x0, y, z - this.z0);
      if (cond && !cond(this.c.blocks[i], x, y, z)) continue;
      this.c.blocks[i] = typeof id === 'function' ? id(x, y, z) : id;
    }
  }
  marker(type, x, y, z, data = {}) { if (this.in(x, y, z)) this.c.markers.push({ type, x, y, z, ...data }); }
}

const brickVar = (x, y, z) => { const h = hashInt(x, y, z, 5) % 10; return h < 7 ? B.stonebrick : h < 9 ? B.mossy_brick : B.cracked_brick; };

function buildDungeon(b, d) {
  // 1) cascas
  for (const bx of d.boxes) {
    b.fill(bx.x0 - 1, bx.y0 - 1, bx.z0 - 1, bx.x1 + 1, bx.y1 + 1, bx.z1 + 1, brickVar, bx.stair ? (cur) => cur !== B.air && cur !== B.water && cur !== B.tallgrass : (cur) => cur !== B.bedrock);
  }
  // 2) interiores
  for (const bx of d.boxes) b.fill(bx.x0, bx.y0, bx.z0, bx.x1, bx.y1, bx.z1, B.air);
  // 3) detalhes
  const rng = mulberry32(d.seed);
  const types = ['draugr', 'draugr', 'skeleton', 'spider', 'draugr'];
  for (const r of d.rooms) {
    const y = r.y0;
    for (const [cx, cz] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) b.set(cx, y, cz, B.torch);
    if (r.boss) {
      b.marker('boss', r.cx, y, r.cz, { dungeon: d.id, kind: 'draugr_lord' });
      const [dx, dz] = [Math.sign(r.cx - (r.x0 + r.x1) / 2) || 0, 0];
      // monólito no fundo da sala
      const mx = r.cx, mz = r.z1; for (let k = 0; k < 3; k++) b.set(mx, y + k, mz, B.monolith);
      b.set(mx - 2, y, r.z1, B.chest); b.marker('loot', mx - 2, y, r.z1, { tier: 3 });
      b.set(mx + 2, y, r.z1, B.chest); b.marker('loot', mx + 2, y, r.z1, { tier: 2 });
      for (const [px, pz] of [[r.x0 + 3, r.z0 + 3], [r.x1 - 3, r.z0 + 3], [r.x0 + 3, r.z1 - 3], [r.x1 - 3, r.z1 - 3]]) { for (let k = 0; k < r.y1 - r.y0 + 1; k++) b.set(px, y + k, pz, B.stonebrick); b.set(px, y + 3, pz, B.lumen); }
      for (let i = 0; i < 6; i++) b.set(r.x0 + 1 + Math.floor(rng() * (r.x1 - r.x0 - 1)), y, r.z0 + 1 + Math.floor(rng() * (r.z1 - r.z0 - 1)), B.bones);
      continue;
    }
    const nsp = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < nsp; i++) {
      const sx = r.x0 + 1 + Math.floor(rng() * (r.x1 - r.x0 - 1)), sz = r.z0 + 1 + Math.floor(rng() * (r.z1 - r.z0 - 1));
      b.marker('spawn', sx, y, sz, { kind: types[Math.floor(rng() * types.length)], dungeon: d.id });
    }
    if (rng() < 0.55) { const cx = rng() < 0.5 ? r.x0 : r.x1, cz = r.z0 + 1 + Math.floor(rng() * (r.z1 - r.z0 - 1)); b.set(cx, y, cz, B.chest); b.marker('loot', cx, y, cz, { tier: 1 }); }
    for (let i = 0; i < 4; i++) { const cx = rng() < 0.5 ? r.x0 : r.x1, cz = rng() < 0.5 ? r.z0 : r.z1; b.set(cx, r.y1, cz, B.cobweb); }
    for (let i = 0; i < 2; i++) b.set(r.x0 + 1 + Math.floor(rng() * (r.x1 - r.x0 - 1)), y, r.z0 + 1 + Math.floor(rng() * (r.z1 - r.z0 - 1)), rng() < 0.5 ? B.bones : B.cobweb);
  }
  // ruína na entrada
  const e = d.entrance; const [dx, dz] = d.dir; const px = dz ? 2 : 0, pz = dx ? 2 : 0;
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.set(e.x - dx + px * s, e.y + k, e.z - dz + pz * s, brickVar(e.x, e.y + k, e.z + s));
  for (let s = -2; s <= 2; s++) b.set(e.x - dx + (dz ? s : 0), e.y + 4, e.z - dz + (dx ? s : 0), B.stonebrick);
  b.set(e.x - dx + px * 1, e.y + 5, e.z - dz + pz * 1, B.torch); b.set(e.x - dx - px, e.y + 5, e.z - dz - pz, B.torch);
  b.marker('dungeon_entrance', e.x, e.y, e.z, { dungeon: d.id });
}

// ---------- Vila de Hearthvale ----------
function buildVillage(b, VY) {
  const Y = VY;
  // limpa o ar sobre a área e nivela
  b.fill(-38, Y + 1, -38, 38, Y + 16, 38, B.air, (cur, x, y, z) => cur !== B.air && Math.hypot(x, z) < 38);
  b.fill(-38, Y, -38, 38, Y, 38, B.grass, (cur, x, y, z) => Math.hypot(x, z) < 38);
  b.fill(-38, Y - 4, -38, 38, Y - 1, 38, B.dirt, (cur, x, y, z) => Math.hypot(x, z) < 38 && (cur === B.air || cur === B.water || cur === B.lava));
  // praça
  b.fill(-7, Y, -7, 7, Y, 7, (x, y, z) => (hashInt(x, z, 1) % 5 === 0 ? B.cobble : B.stonebrick), (c, x, y, z) => Math.hypot(x, z) <= 7.3);
  // poço
  b.fill(-2, Y + 1, -2, 2, Y + 1, 2, B.stonebrick); b.fill(-1, Y - 3, -1, 1, Y + 1, 1, B.water); b.fill(-1, Y - 4, -1, 1, Y - 4, 1, B.stonebrick);
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.fill(x, Y + 2, z, x, Y + 3, z, B.log_oak);
  b.fill(-2, Y + 4, -2, 2, Y + 4, 2, B.slab_planks);
  // caminhos
  const path = (x0, z0, x1, z1) => b.fill(x0, Y, z0, x1, Y, z1, (x, y, z) => (hashInt(x, z, 2) % 3 ? B.gravel : B.cobble));
  path(-1, -18, 1, -8); path(8, -1, 18, 1); path(-18, -1, -8, 1); path(-1, 8, 1, 30); path(-14, 22, 14, 24);
  // casas
  house(b, -8, -27, 17, 10, 'S', Y, 'hall');
  house(b, 14, -5, 9, 11, 'W', Y, 'smithy');
  house(b, -22, -5, 9, 11, 'E', Y, 'alchemist');
  house(b, -15, 14, 9, 8, 'S', Y, 'house');
  house(b, 6, 14, 9, 8, 'S', Y, 'inn');
  // santuário
  b.fill(9, Y + 1, -12, 11, Y + 1, -10, B.stonebrick); b.set(10, Y + 2, -11, B.shrine);
  // campo de treino
  b.set(26, Y + 1, -2, B.dummy); b.set(26, Y + 1, 2, B.dummy); b.set(30, Y + 1, 0, B.target); b.set(30, Y + 2, 0, B.target);
  // postes de luz
  for (const [x, z] of [[6, 6], [-6, 6], [6, -6], [-6, -6], [3, 20], [-3, 20], [0, -16], [16, 4], [-16, 4]]) { b.fill(x, Y + 1, z, x, Y + 2, z, B.log_oak); b.set(x, Y + 3, z, B.torch); }
  // canteiros de flores do alquimista
  for (let i = 0; i < 10; i++) b.set(-30 + (i % 5) * 2, Y + 1, -8 + Math.floor(i / 5) * 3, [B.flower_red, B.flower_blue, B.flower_yellow, B.mush_brown, B.mush_red][i % 5]);
  b.marker('npc', 0, Y + 1, -20, { role: 'elder' });
  b.marker('npc', 17, Y + 1, 0, { role: 'smith' });
  b.marker('npc', -18, Y + 1, 0, { role: 'alchemist' });
}

function house(b, x0, z0, w, d, door, Y, kind) {
  const x1 = x0 + w - 1, z1 = z0 + d - 1;
  const wallH = kind === 'hall' ? 5 : 4;
  b.fill(x0, Y, z0, x1, Y, z1, B.planks_pine);
  b.fill(x0, Y + 1, z0, x1, Y + wallH, z1, B.planks_oak);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.fill(x, Y + 1, z, x, Y + wallH, z, B.log_oak);
  b.fill(x0 + 1, Y + 1, z0 + 1, x1 - 1, Y + wallH, z1 - 1, B.air);
  // janelas
  for (let x = x0 + 2; x < x1 - 1; x += 3) { b.set(x, Y + 2, z0, B.glass); b.set(x, Y + 2, z1, B.glass); }
  for (let z = z0 + 2; z < z1 - 1; z += 3) { b.set(x0, Y + 2, z, B.glass); b.set(x1, Y + 2, z, B.glass); }
  // porta
  const mx = (x0 + x1) >> 1, mz = (z0 + z1) >> 1;
  const dp = door === 'S' ? [mx, z1] : door === 'N' ? [mx, z0] : door === 'E' ? [x1, mz] : [x0, mz];
  b.fill(dp[0], Y + 1, dp[1], dp[0], Y + 2, dp[1], B.air);
  if (kind === 'smithy') b.fill(x0, Y + 1, z0 + 1, x0, Y + 3, z1 - 1, B.air);
  // telhado em degraus
  const alongX = w >= d;
  const half = Math.ceil((alongX ? d : w) / 2);
  for (let i = 0; i <= half; i++) {
    const y = Y + wallH + 1 + i;
    if (alongX) { b.fill(x0 - 1, y, z0 - 1 + i, x1 + 1, y, z0 - 1 + i, B.planks_pine); b.fill(x0 - 1, y, z1 + 1 - i, x1 + 1, y, z1 + 1 - i, B.planks_pine); if (z0 - 1 + i < z1 + 1 - i) { b.fill(x0, y, z0 + i, x0, y, z1 - i, B.planks_oak); b.fill(x1, y, z0 + i, x1, y, z1 - i, B.planks_oak); } }
    else { b.fill(x0 - 1 + i, y, z0 - 1, x0 - 1 + i, y, z1 + 1, B.planks_pine); b.fill(x1 + 1 - i, y, z0 - 1, x1 + 1 - i, y, z1 + 1, B.planks_pine); if (x0 - 1 + i < x1 + 1 - i) { b.fill(x0 + i, y, z0, x1 - i, y, z0, B.planks_oak); b.fill(x0 + i, y, z1, x1 - i, y, z1, B.planks_oak); } }
  }
  // interior
  const iy = Y + 1;
  b.set(x0 + 1, iy + 2, z0 + 1, B.torch);
  if (kind === 'hall') {
    for (let x = x0 + 2; x <= x1 - 2; x += 2) b.set(x, iy, z0 + 1, B.bookshelf);
    b.set(mx, iy, z0 + 2, B.enchanter); b.set(x0 + 1, iy, z1 - 1, B.bed); b.set(x1 - 1, iy, z1 - 1, B.chest); b.marker('loot', x1 - 1, iy, z1 - 1, { tier: 0 });
    b.fill(mx - 3, iy - 1, z0 + 4, mx + 3, iy - 1, z0 + 5, B.stonebrick); b.set(mx - 3, iy, z0 + 4, B.campfire);
    for (const x of [x0 + 2, x1 - 2]) b.set(x, iy, mz, B.torch);
  } else if (kind === 'smithy') {
    b.set(x1 - 1, iy, z0 + 1, B.forge); b.set(x1 - 1, iy, z0 + 3, B.anvil); b.set(x1 - 1, iy, z1 - 1, B.smelter); b.set(x1 - 1, iy, z1 - 3, B.crafting_table);
    b.set(x1 - 2, iy, z1 - 1, B.chest); b.marker('loot', x1 - 2, iy, z1 - 1, { tier: 0 });
  } else if (kind === 'alchemist') {
    b.set(x0 + 1, iy, z0 + 1, B.alchemy); b.set(x0 + 1, iy, z1 - 1, B.alchemy); b.set(x0 + 1, iy, mz + 2, B.bookshelf); b.set(x0 + 1, iy + 1, mz + 2, B.bookshelf);
    b.set(x1 - 1, iy, z0 + 1, B.bed);
  } else if (kind === 'inn') {
    b.set(x0 + 1, iy, z0 + 1, B.bed); b.set(x0 + 3, iy, z0 + 1, B.bed); b.set(x1 - 1, iy, z0 + 1, B.bed); b.set(x1 - 1, iy, z0 + 3, B.crafting_table); b.set(x0 + 1, iy, z1 - 2, B.campfire);
  } else {
    b.set(x0 + 1, iy, z0 + 1, B.bed); b.set(x1 - 1, iy, z0 + 1, B.crafting_table); b.set(x1 - 1, iy, z0 + 2, B.chest); b.marker('loot', x1 - 1, iy, z0 + 2, { tier: 0 });
  }
}
export { BLOCKS };
