// Definição de blocos + texturas pixel-art 16x16 geradas proceduralmente (arte original).
import { mulberry32, hexToRgb, clamp } from './util.js';

export const TILE = 16;
const ATLAS_COLS = 16, ATLAS_ROWS = 8;
export const ATLAS = { cols: ATLAS_COLS, rows: ATLAS_ROWS };
// Em Web Workers (e em testes Node) não há DOM: só os dados dos blocos/tiles são necessários lá.
const HAS_DOM = typeof document !== 'undefined';
export const atlasCanvas = HAS_DOM ? document.createElement('canvas') : null;
if (atlasCanvas) { atlasCanvas.width = ATLAS_COLS * TILE; atlasCanvas.height = ATLAS_ROWS * TILE; }
const actx = atlasCanvas ? atlasCanvas.getContext('2d') : null;
const tiles = {}; // nome -> índice
const tileData = []; // índice -> Uint8ClampedArray (16*16*4)
const tileAvg = []; // cor média
const TINT_A = 250; // alpha que marca pixel "tingível" pelo bioma

function rgbOf(c) { return typeof c === 'string' ? hexToRgb(c) : c; }

class Painter {
  constructor(seed) { this.d = new Uint8ClampedArray(TILE * TILE * 4); this.rng = mulberry32(seed); }
  set(x, y, c, a = 255, v = 0) {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const [r, g, b] = rgbOf(c); const i = (y * TILE + x) * 4;
    const k = v ? 1 + (this.rng() * 2 - 1) * v : 1;
    this.d[i] = r * k; this.d[i + 1] = g * k; this.d[i + 2] = b * k; this.d[i + 3] = a;
  }
  get(x, y) { const i = (y * TILE + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]; }
  fill(c, v = 0.1, a = 255) { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) this.set(x, y, c, a, v); }
  rect(x0, y0, w, h, c, v = 0, a = 255) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a, v); }
  blotch(c, n, size = 2, v = 0.08, a = 255) {
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(this.rng() * TILE), cy = Math.floor(this.rng() * TILE);
      const s = 1 + Math.floor(this.rng() * size);
      for (let k = 0; k < s * 2; k++) this.set((cx + Math.floor(this.rng() * s)) % TILE, (cy + Math.floor(this.rng() * s)) % TILE, c, a, v);
    }
  }
  speck(c, n, v = 0.05, a = 255) { for (let i = 0; i < n; i++) this.set(Math.floor(this.rng() * TILE), Math.floor(this.rng() * TILE), c, a, v); }
  clear() { this.d.fill(0); }
  darken(x, y, f) { const i = (y * TILE + x) * 4; this.d[i] *= f; this.d[i + 1] *= f; this.d[i + 2] *= f; }
}

let tileCount = 0;
function tex(name, fn) {
  const idx = tileCount++;
  const p = new Painter(idx * 7919 + 13);
  fn(p);
  tiles[name] = idx; tileData[idx] = p.d;
  if (actx) actx.putImageData(new ImageData(p.d, TILE, TILE), (idx % ATLAS_COLS) * TILE, Math.floor(idx / ATLAS_COLS) * TILE);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < p.d.length; i += 4) if (p.d[i + 3] > 128) { r += p.d[i]; g += p.d[i + 1]; b += p.d[i + 2]; n++; }
  tileAvg[idx] = n ? [r / n, g / n, b / n] : [128, 128, 128];
}

// ---------- pintores reutilizáveis ----------
const stoneBase = (p, c = '#7e7e80') => { p.fill(c, 0.07); p.blotch('#6c6c6e', 10, 3, 0.05); p.blotch('#929294', 8, 2, 0.05); };
const dirtBase = (p) => { p.fill('#7a5638', 0.12); p.blotch('#5f4029', 10, 2, 0.1); p.speck('#94704c', 10); };
function ore(color, hi, shape = 'blob') {
  return (p) => {
    stoneBase(p);
    const n = 4 + Math.floor(p.rng() * 3);
    for (let i = 0; i < n; i++) {
      const cx = 2 + Math.floor(p.rng() * 12), cy = 2 + Math.floor(p.rng() * 12);
      const pts = shape === 'crystal' ? [[0, 0], [0, -1], [0, 1], [1, 0], [0, -2]] : [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0]];
      for (const [dx, dy] of pts) if (p.rng() < 0.85) p.set(cx + dx, cy + dy, color, 255, 0.12);
      p.set(cx, cy, hi);
    }
  };
}
function logSide(base, dark, birch = false) {
  return (p) => {
    for (let x = 0; x < 16; x++) {
      const col = birch ? '#e4e0d4' : base; const k = 0.85 + p.rng() * 0.3;
      for (let y = 0; y < 16; y++) p.set(x, y, col, 255, 0.04), p.darken(x, y, k);
      if (!birch && p.rng() < 0.35) for (let y = 0; y < 16; y++) if (p.rng() < 0.8) p.set(x, y, dark, 255, 0.08);
    }
    if (birch) for (let i = 0; i < 7; i++) { const y = Math.floor(p.rng() * 16), x = Math.floor(p.rng() * 13); const w = 1 + Math.floor(p.rng() * 3); for (let k = 0; k < w; k++) p.set(x + k, y, '#2e2a26', 255, 0.1); }
  };
}
function logTop(bark, inner) {
  return (p) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d > 6.5) p.set(x, y, bark, 255, 0.08);
      else p.set(x, y, Math.floor(d) % 2 ? inner : shadeHex(inner, 0.85), 255, 0.05);
    }
  };
}
function shadeHex(h, f) { const [r, g, b] = hexToRgb(h); return [r * f, g * f, b * f]; }
function planks(base) {
  return (p) => {
    for (let b = 0; b < 4; b++) {
      const k = 0.9 + p.rng() * 0.2; const off = Math.floor(p.rng() * 16);
      for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < 16; x++) {
        let c = shadeHex(base, k * (0.95 + p.rng() * 0.08));
        if (y === b * 4 + 3) c = shadeHex(base, 0.62);
        if (x === off && y !== b * 4 + 3) c = shadeHex(base, 0.7);
        p.set(x, y, c);
      }
    }
  };
}
function leaves(density = 0.82, needle = false) {
  return (p) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (p.rng() > density) { p.set(x, y, [0, 0, 0], 0); continue; }
      const v = needle ? (((x + y * 3) % 5 === 0) ? 0.55 : 0.75) : 0.6 + p.rng() * 0.35;
      p.set(x, y, [210 * v, 230 * v, 200 * v], TINT_A);
    }
  };
}
function bricks(base, mortar, variant) {
  return (p) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / 4); const ox = row % 2 ? 4 : 0;
      const m = y % 4 === 3 || (x + ox) % 8 === 7;
      p.set(x, y, m ? mortar : base, 255, m ? 0.04 : 0.07);
    }
    if (variant === 'mossy') { p.blotch('#4f7a33', 9, 3, 0.15); p.blotch('#3d6127', 5, 2, 0.1); }
    if (variant === 'cracked') { let x = 3, y = 0; for (let i = 0; i < 14; i++) { p.set(x, y, '#3a3a3c'); y++; x += Math.floor(p.rng() * 3) - 1; } x = 12; y = 6; for (let i = 0; i < 8; i++) { p.set(x, y, '#3a3a3c'); x--; y += p.rng() < 0.5 ? 1 : 0; } }
  };
}
function plant(fn) { return (p) => { p.clear(); fn(p); }; }
function flower(petal, center) {
  return plant((p) => {
    for (let y = 7; y < 16; y++) p.set(7, y, '#3f7a2a'); p.set(6, 11, '#4a8a30'); p.set(5, 10, '#4a8a30'); p.set(8, 12, '#4a8a30'); p.set(9, 11, '#4a8a30');
    const pts = [[7, 3], [6, 4], [8, 4], [7, 5], [5, 4], [9, 4], [7, 2], [6, 3], [8, 3], [6, 5], [8, 5]];
    for (const [x, y] of pts) p.set(x, y, petal, 255, 0.1);
    p.set(7, 4, center);
  });
}

// ---------- texturas ----------
tex('stone', (p) => stoneBase(p));
tex('cobble', (p) => {
  p.fill('#7a7a7a', 0.05);
  const seeds = []; for (let i = 0; i < 9; i++) seeds.push([p.rng() * 16, p.rng() * 16, 0.75 + p.rng() * 0.4]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let a = 1e9, b = 1e9, k = 1;
    for (const [sx, sy, sk] of seeds) for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
      const d = (x - sx - ox) ** 2 + (y - sy - oy) ** 2; if (d < a) { b = a; a = d; k = sk; } else if (d < b) b = d;
    }
    const edge = Math.sqrt(b) - Math.sqrt(a) < 1.1;
    p.set(x, y, edge ? '#4a4a4c' : shadeHex('#8a8a8c', k), 255, 0.06);
  }
});
tex('dirt', dirtBase);
tex('grass_top', (p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = 0.62 + p.rng() * 0.3; p.set(x, y, [200 * v, 225 * v, 190 * v], TINT_A); } });
tex('grass_side', (p) => {
  dirtBase(p);
  for (let x = 0; x < 16; x++) { const h = 3 + Math.floor(p.rng() * 3); for (let y = 0; y < h; y++) { const v = 0.6 + p.rng() * 0.3; p.set(x, y, [200 * v, 225 * v, 190 * v], TINT_A); } }
});
tex('bedrock', (p) => { p.fill('#3a3a3a', 0.2); p.blotch('#1c1c1c', 14, 3, 0.1); p.blotch('#5a5a5a', 8, 2, 0.1); });
tex('sand', (p) => { p.fill('#d8cb93', 0.06); p.speck('#c2b37a', 20); p.speck('#e8dcab', 14); });
tex('sandstone', (p) => { p.fill('#d4c48a', 0.04); for (const y of [3, 4, 9, 13]) for (let x = 0; x < 16; x++) p.set(x, y, '#bfae72', 255, 0.05); });
tex('sandstone_top', (p) => { p.fill('#d8c990', 0.04); p.speck('#c9b97c', 12); });
tex('gravel', (p) => { p.fill('#837d79', 0.1); p.blotch('#6b6461', 12, 2, 0.1); p.blotch('#a29a95', 10, 2, 0.08); p.blotch('#5a4f4a', 6, 1); });
tex('snow', (p) => { p.fill('#f1f5fa', 0.03); p.speck('#dfe7f2', 18); });
tex('snow_side', (p) => {
  dirtBase(p);
  for (let x = 0; x < 16; x++) { const h = 3 + Math.floor(p.rng() * 3); for (let y = 0; y < h; y++) p.set(x, y, '#f1f5fa', 255, 0.03); }
});
tex('ice', (p) => { p.fill('#8fb8ec', 0.05); for (let i = 0; i < 4; i++) { let x = Math.floor(p.rng() * 16), y = Math.floor(p.rng() * 16); for (let k = 0; k < 6; k++) { p.set(x, y, '#d6e8ff'); x++; y += p.rng() < 0.4 ? 1 : 0; } } });
tex('water', (p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const w = Math.sin((x + y * 0.5) * 0.8) * 0.5 + 0.5; p.set(x, y, [40 + w * 30, 90 + w * 40, 200 + w * 30], 175); } });
tex('lava', (p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const w = Math.sin(x * 0.9 + Math.cos(y * 0.7) * 2) * 0.5 + 0.5; p.set(x, y, [210 + w * 45, 70 + w * 110, 10 + w * 30], 255, 0.05); } p.blotch('#8a2a08', 5, 2); });
tex('log_oak', logSide('#6b5134', '#4e3a24'));
tex('log_oak_top', logTop('#5c4430', '#b08f5c'));
tex('log_pine', logSide('#4a3524', '#33241a'));
tex('log_pine_top', logTop('#3e2c1e', '#9c7a4c'));
tex('log_birch', logSide('#e4e0d4', '#2e2a26', true));
tex('log_birch_top', logTop('#d8d4c8', '#c4a878'));
tex('planks_oak', planks('#a8844f'));
tex('planks_pine', planks('#7a5a38'));
tex('leaves_oak', leaves(0.8));
tex('leaves_pine', leaves(0.85, true));
tex('leaves_birch', leaves(0.78));
tex('coal_ore', ore('#222222', '#3c3c3c'));
tex('iron_ore', ore('#c9a184', '#e3c3a8'));
tex('silver_ore', ore('#d8dde3', '#ffffff'));
tex('gold_ore', ore('#f2c62e', '#fff08a'));
tex('ori_ore', ore('#2fbf9f', '#a6ffe8', 'crystal'));
tex('soul_ore', ore('#9b4fe0', '#e6c7ff', 'crystal'));
tex('lumen', (p) => { stoneBase(p, '#4a4f5a'); for (let i = 0; i < 6; i++) { const x = 2 + Math.floor(p.rng() * 12), y = 2 + Math.floor(p.rng() * 12); p.set(x, y, '#c8fbff'); p.set(x + 1, y, '#5fe0ff'); p.set(x, y + 1, '#5fe0ff'); p.set(x - 1, y, '#3bb8e0'); p.set(x, y - 1, '#3bb8e0'); } });
tex('glass', (p) => { p.clear(); for (let i = 0; i < 16; i++) { p.set(i, 0, '#d4ecf2'); p.set(i, 15, '#d4ecf2'); p.set(0, i, '#d4ecf2'); p.set(15, i, '#d4ecf2'); } for (let i = 0; i < 4; i++) { p.set(3 + i, 4 + i, '#ffffff', 200); p.set(9 + i, 3 + i, '#ffffff', 160); } });
tex('stonebrick', bricks('#7c7c7e', '#535355'));
tex('mossy_brick', bricks('#757a72', '#4f5350', 'mossy'));
tex('cracked_brick', bricks('#76767a', '#4d4d50', 'cracked'));
tex('table_top', (p) => { planks('#a8844f')(p); for (let i = 1; i < 15; i++) { p.set(i, 1, '#5b4128'); p.set(i, 14, '#5b4128'); p.set(1, i, '#5b4128'); p.set(14, i, '#5b4128'); p.set(i, 7, '#6e5032'); p.set(7, i, '#6e5032'); } });
tex('table_side', (p) => { planks('#9a7746')(p); p.rect(0, 0, 16, 3, '#5b4128', 0.05); for (let y = 5; y < 13; y++) p.set(4, y, '#8a8a8a'); p.rect(2, 4, 5, 2, '#9c9c9c'); for (let y = 6; y < 14; y++) p.set(11, y, '#6b4a2a'); p.rect(9, 5, 5, 2, '#b8b8b8'); });
tex('smelter_front', (p) => { bricks('#787878', '#4f4f4f')(p); p.rect(4, 8, 8, 6, '#1a1210'); p.rect(5, 11, 6, 2, '#e07a20', 0.2); p.rect(6, 12, 4, 1, '#ffd04a'); });
tex('smelter_side', (p) => bricks('#7a7a7a', '#525252')(p));
tex('smelter_top', (p) => { stoneBase(p, '#6a6a6a'); p.rect(5, 5, 6, 6, '#2a2a2a'); });
tex('forge_front', (p) => { bricks('#6e5a52', '#3a2c26')(p); p.rect(3, 6, 10, 8, '#1a0e08'); p.rect(4, 7, 8, 7, '#c84a10', 0.25); p.rect(5, 10, 6, 4, '#ffb030', 0.2); p.rect(6, 12, 4, 2, '#fff080'); });
tex('forge_top', (p) => { p.fill('#2a2222', 0.1); for (let i = 0; i < 16; i += 3) for (let j = 0; j < 16; j++) p.set(i, j, '#4a3a36'); p.blotch('#ff8a20', 8, 2, 0.2); p.speck('#ffe070', 6); });
tex('forge_side', (p) => bricks('#6e5a52', '#3a2c26')(p));
tex('anvil', (p) => { p.fill('#3d3e44', 0.08); p.rect(0, 0, 16, 2, '#6a6c74', 0.05); p.speck('#55575e', 20); });
tex('enchanter_top', (p) => { p.fill('#7a1e2a', 0.08); p.rect(3, 4, 10, 8, '#efe6cf', 0.04); for (let y = 4; y < 12; y++) p.set(8, y, '#8a7a5a'); for (let i = 0; i < 6; i++) p.set(4 + Math.floor(p.rng() * 3), 5 + i, '#5a3a8a'); for (let i = 0; i < 6; i++) p.set(9 + Math.floor(p.rng() * 3), 5 + i, '#5a3a8a'); });
tex('enchanter_side', (p) => { p.fill('#1e1428', 0.15); p.speck('#3a2850', 20); p.rect(0, 0, 16, 3, '#7a1e2a', 0.05); for (let i = 0; i < 5; i++) p.set(2 + i * 3, 8 + (i % 2) * 2, '#c86bff'); });
tex('alchemy_top', (p) => { planks('#8a6a40')(p); const cols = ['#d0303a', '#3a7ad0', '#3ad05a']; cols.forEach((c, i) => { const x = 3 + i * 4; p.rect(x, 5, 2, 4, c); p.set(x, 4, '#e8e8e8'); p.set(x + 1, 4, '#e8e8e8'); }); });
tex('alchemy_side', (p) => { planks('#7a5a38')(p); p.rect(2, 6, 12, 1, '#4a3420'); [['#d0303a', 3], ['#3ad05a', 7], ['#e0c030', 11]].forEach(([c, x]) => { p.rect(x, 3, 2, 3, c); }); });
tex('bed_top', (p) => { p.fill('#a32a2a', 0.06); for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) p.set(x, y, '#8a2020'); p.rect(2, 1, 12, 4, '#efeae0', 0.03); });
tex('bed_side', (p) => { planks('#8a6a40')(p); p.rect(0, 0, 16, 7, '#a32a2a', 0.06); p.rect(0, 0, 16, 1, '#efeae0'); });
tex('bookshelf', (p) => {
  planks('#a8844f')(p);
  const cols = ['#7a2a2a', '#2a4a7a', '#2a6a3a', '#7a6a2a', '#5a2a6a', '#3a3a3a'];
  for (const y0 of [1, 9]) { let x = 1; while (x < 15) { const w = 1 + Math.floor(p.rng() * 2); const c = cols[Math.floor(p.rng() * cols.length)]; const h = 5 + Math.floor(p.rng() * 2); for (let k = 0; k < w && x < 15; k++, x++) for (let y = y0 + (6 - h); y < y0 + 6; y++) p.set(x, y, c, 255, 0.08); } }
});
tex('chest_side', (p) => { planks('#9a6e3a')(p); for (let i = 0; i < 16; i++) { p.set(i, 0, '#4a3018'); p.set(i, 15, '#4a3018'); p.set(0, i, '#4a3018'); p.set(15, i, '#4a3018'); p.set(i, 5, '#4a3018'); } p.rect(7, 4, 2, 4, '#c8c8c8'); p.set(7, 6, '#555'); });
tex('chest_top', (p) => { planks('#9a6e3a')(p); for (let i = 0; i < 16; i++) { p.set(i, 0, '#4a3018'); p.set(i, 15, '#4a3018'); p.set(0, i, '#4a3018'); p.set(15, i, '#4a3018'); } });
tex('shrine', (p) => {
  p.fill('#cfc8b4', 0.05); p.speck('#b8b09a', 20);
  for (let i = 3; i < 13; i++) { p.set(i, 8, '#58e8ff'); p.set(8, i, '#58e8ff'); }
  for (let i = 0; i < 4; i++) { p.set(5 + i, 5 + i, '#9ff4ff'); p.set(11 - i, 5 + i, '#9ff4ff'); }
  p.set(8, 8, '#ffffff');
});
tex('target', (p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); const r = Math.floor(d / 2); p.set(x, y, d > 7.5 ? '#d8b84a' : r % 2 ? '#efe8d8' : '#c62a2a', 255, 0.05); } });
tex('hay', (p) => { p.fill('#d6b445', 0.08); for (let i = 0; i < 30; i++) { const y = Math.floor(p.rng() * 16), x = Math.floor(p.rng() * 12); for (let k = 0; k < 4; k++) p.set(x + k, y, '#b8942e'); } p.rect(0, 6, 16, 2, '#8a5a2a'); });
tex('hay_top', (p) => { p.fill('#d6b445', 0.12); p.speck('#a8862a', 30); });
tex('basalt', (p) => { for (let x = 0; x < 16; x++) { const k = x % 4 === 3 ? 0.6 : 0.9 + p.rng() * 0.2; for (let y = 0; y < 16; y++) p.set(x, y, shadeHex('#4a4a50', k), 255, 0.05); } });
tex('basalt_top', (p) => { p.fill('#45454c', 0.08); for (let i = 0; i < 16; i++) { p.set(i, 7, '#2a2a30'); p.set(7, i, '#2a2a30'); } });
tex('ash', (p) => { p.fill('#5d5957', 0.1); p.speck('#8a8580', 14); p.speck('#3c3836', 14); });
tex('obsidian', (p) => { p.fill('#170f22', 0.15); p.blotch('#2e1f46', 8, 3, 0.1); p.speck('#6a4aa0', 6); });
tex('mud', (p) => { p.fill('#4a3a2a', 0.1); p.blotch('#3a2c1f', 10, 3); p.speck('#5e4c38', 10); });
tex('tallgrass', plant((p) => { for (let i = 0; i < 9; i++) { const x = 1 + Math.floor(p.rng() * 14); const h = 6 + Math.floor(p.rng() * 9); let cx = x; for (let y = 15; y > 15 - h; y--) { const v = 0.55 + p.rng() * 0.35; p.set(cx, y, [200 * v, 225 * v, 190 * v], TINT_A); if (p.rng() < 0.2) cx += p.rng() < 0.5 ? -1 : 1; } } }));
tex('flower_red', flower('#c8202c', '#f0d040'));
tex('flower_blue', flower('#3a5ae0', '#e0e8ff'));
tex('flower_yellow', flower('#f0c828', '#c87018'));
tex('mush_red', plant((p) => { p.rect(7, 10, 2, 6, '#e8dccc'); p.rect(4, 6, 8, 4, '#c42020', 0.05); p.rect(5, 5, 6, 1, '#c42020'); p.set(5, 7, '#fff'); p.set(8, 6, '#fff'); p.set(10, 8, '#fff'); }));
tex('mush_brown', plant((p) => { p.rect(7, 11, 2, 5, '#d8ccb8'); p.rect(4, 8, 8, 3, '#8a6040', 0.06); p.rect(5, 7, 6, 1, '#9a7050'); }));
tex('deadbush', plant((p) => { const br = (x, y, dx, n) => { for (let i = 0; i < n; i++) { p.set(x, y, '#6a4a2a'); y--; x += dx * (i % 2); } }; br(8, 15, 0, 5); br(8, 11, 1, 7); br(8, 11, -1, 7); br(8, 13, 1, 4); br(7, 12, -1, 5); }));
tex('reeds', plant((p) => { for (const x of [3, 7, 11, 13]) { const h = 10 + Math.floor(p.rng() * 6); for (let y = 15; y > 15 - h; y--) p.set(x, y, '#7fa84a', 255, 0.1); p.set(x, 15 - h, '#5a3a1a'); p.set(x, 16 - h, '#5a3a1a'); } }));
tex('cobweb', plant((p) => { for (let i = 0; i < 16; i++) { p.set(i, i, '#eeeeee', 200); p.set(15 - i, i, '#eeeeee', 200); p.set(7, i, '#dddddd', 160); p.set(i, 7, '#dddddd', 160); } for (let a = 0; a < 6.28; a += 0.2) { p.set(Math.round(7.5 + Math.cos(a) * 5), Math.round(7.5 + Math.sin(a) * 5), '#e8e8e8', 170); p.set(Math.round(7.5 + Math.cos(a) * 2.5), Math.round(7.5 + Math.sin(a) * 2.5), '#e8e8e8', 170); } }));
tex('bones', plant((p) => { p.rect(5, 6, 1, 8, '#e8e2d0'); p.rect(4, 6, 3, 1, '#f2ecdc'); p.rect(4, 13, 3, 1, '#f2ecdc'); p.rect(4, 12, 8, 2, '#f0eadb'); p.rect(9, 3, 4, 4, '#ece6d6'); p.set(10, 4, '#222'); p.set(12, 4, '#222'); p.rect(10, 6, 2, 1, '#555'); }));
tex('monolith', (p) => { p.fill('#2e3238', 0.08); p.speck('#22262a', 20); const g = ['#ff9a3a', '#ffcf6a']; for (let r = 0; r < 4; r++) { const y = 2 + r * 4; for (let k = 0; k < 3; k++) { const x = 2 + k * 5; p.set(x, y, g[0]); p.set(x + 1, y + 1, g[1]); p.set(x + 2, y, g[0]); p.set(x + 1, y + 2, g[0]); } } });
tex('torch', plant((p) => { for (let y = 6; y < 16; y++) { p.set(7, y, '#6b4a2a'); p.set(8, y, '#5a3c20'); } p.rect(7, 3, 2, 3, '#ffb020'); p.set(7, 2, '#ffe070'); p.set(8, 2, '#ff8a10'); p.set(7, 4, '#fff6b0'); }));
tex('campfire', plant((p) => { for (let x = 1; x < 15; x++) { p.set(x, 14, '#5a3c20'); p.set(x, 15, '#4a3018'); p.set(x, Math.round(15 - x * 0.35), '#6b4a2a'); } p.rect(5, 6, 6, 7, '#ff8a10', 0.2); p.rect(6, 4, 4, 4, '#ffb020', 0.2); p.rect(7, 2, 2, 4, '#ffe070', 0.1); p.rect(6, 10, 4, 3, '#fff6b0'); }));
tex('dummy', plant((p) => { for (let y = 2; y < 16; y++) p.set(7, y, '#6b4a2a'), p.set(8, y, '#5a3c20'); p.rect(2, 6, 12, 2, '#6b4a2a'); p.rect(5, 5, 6, 7, '#d6b445', 0.12); p.rect(6, 1, 4, 4, '#c8a63a', 0.1); p.set(7, 2, '#3a2a10'); p.set(8, 2, '#3a2a10'); p.rect(5, 7, 6, 1, '#8a5a2a'); }));
// rachaduras de quebra (10 estágios)
{
  const rng = mulberry32(777);
  const segs = []; let x = 8, y = 8;
  for (let i = 0; i < 90; i++) { if (i % 9 === 0) { x = 8 + Math.floor(rng() * 5 - 2); y = 8 + Math.floor(rng() * 5 - 2); } x = clamp(x + Math.floor(rng() * 3) - 1, 0, 15); y = clamp(y + Math.floor(rng() * 3) - 1, 0, 15); segs.push([x, y]); }
  for (let s = 0; s < 10; s++) tex('crack' + s, (p) => { p.clear(); for (let i = 0; i < (s + 1) * 9; i++) p.set(segs[i][0], segs[i][1], '#000000', 200); });
}

export function tileIndex(name) { return tiles[name]; }
export function tileUV(name) {
  const i = tiles[name]; const c = i % ATLAS_COLS, r = Math.floor(i / ATLAS_COLS);
  const e = 0.0004;
  return [c / ATLAS_COLS + e, 1 - (r + 1) / ATLAS_ROWS + e, (c + 1) / ATLAS_COLS - e, 1 - r / ATLAS_ROWS - e];
}
export function tilePixels(name) { return tileData[tiles[name]]; }
export function tileAverage(name) { return tileAvg[tiles[name]]; }

// ---------- definição dos blocos ----------
export const BLOCKS = [];
export const B = {};
const DEF = { solid: true, opaque: true, cutout: false, liquid: false, cross: false, shape: null, light: 0, hardness: 1, tool: null, needsTool: false, tier: 0, sound: 'stone', tint: null };
function block(key, name, o) {
  const d = Object.assign({}, DEF, o, { key, name, id: BLOCKS.length });
  if (typeof d.tex === 'string') d.tex = { top: d.tex, bottom: d.tex, side: d.tex };
  else if (d.tex) { d.tex.bottom ||= d.tex.top; d.tex.side ||= d.tex.top; }
  if (d.cross || d.shape || d.cutout || d.liquid) d.opaque = false;
  if (d.cross) { d.solid = false; d.cutout = true; d.hardness = o.hardness ?? 0; d.sound = o.sound || 'plant'; }
  B[key] = d.id; BLOCKS.push(d); return d;
}
block('air', 'Ar', { solid: false, opaque: false, hardness: 0 });
block('grass', 'Grama', { tex: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, tint: 'grass', hardness: 0.6, tool: 'shovel', drop: 'dirt', sound: 'grass' });
block('dirt', 'Terra', { tex: 'dirt', hardness: 0.5, tool: 'shovel', sound: 'dirt' });
block('stone', 'Pedra', { tex: 'stone', hardness: 1.5, tool: 'pick', needsTool: true, tier: 1, drop: 'cobble' });
block('cobble', 'Pedregulho', { tex: 'cobble', hardness: 2, tool: 'pick', needsTool: true, tier: 1 });
block('bedrock', 'Rocha-Mãe', { tex: 'bedrock', hardness: -1 });
block('sand', 'Areia', { tex: 'sand', hardness: 0.5, tool: 'shovel', sound: 'sand' });
block('sandstone', 'Arenito', { tex: { top: 'sandstone_top', side: 'sandstone' }, hardness: 0.8, tool: 'pick', needsTool: true, tier: 1 });
block('gravel', 'Cascalho', { tex: 'gravel', hardness: 0.6, tool: 'shovel', sound: 'sand', drop: (r) => (r() < 0.12 ? [['flint', 1]] : [['gravel', 1]]) });
block('snow_grass', 'Grama Nevada', { tex: { top: 'snow', side: 'snow_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 'dirt', sound: 'snow' });
block('snow', 'Neve', { tex: 'snow', hardness: 0.2, tool: 'shovel', sound: 'snow' });
block('ice', 'Gelo', { tex: 'ice', hardness: 0.5, tool: 'pick', sound: 'glass', drop: null });
block('water', 'Água', { tex: 'water', solid: false, liquid: true, hardness: -1 });
block('lava', 'Lava', { tex: 'lava', solid: false, liquid: true, light: 15, hardness: -1 });
block('log_oak', 'Tronco de Carvalho', { tex: { top: 'log_oak_top', side: 'log_oak' }, hardness: 2, tool: 'axe', sound: 'wood' });
block('log_pine', 'Tronco de Pinheiro', { tex: { top: 'log_pine_top', side: 'log_pine' }, hardness: 2, tool: 'axe', sound: 'wood' });
block('log_birch', 'Tronco de Bétula', { tex: { top: 'log_birch_top', side: 'log_birch' }, hardness: 2, tool: 'axe', sound: 'wood' });
block('planks_oak', 'Tábuas de Carvalho', { tex: 'planks_oak', hardness: 2, tool: 'axe', sound: 'wood' });
block('planks_pine', 'Tábuas de Pinho', { tex: 'planks_pine', hardness: 2, tool: 'axe', sound: 'wood' });
block('leaves_oak', 'Folhas de Carvalho', { tex: 'leaves_oak', cutout: true, tint: 'grass', hardness: 0.2, sound: 'plant', drop: (r) => (r() < 0.06 ? [['apple', 1]] : r() < 0.08 ? [['stick', 1]] : null) });
block('leaves_pine', 'Agulhas de Pinheiro', { tex: 'leaves_pine', cutout: true, tint: '#3f6e44', hardness: 0.2, sound: 'plant', drop: (r) => (r() < 0.08 ? [['stick', 1]] : null) });
block('leaves_birch', 'Folhas de Bétula', { tex: 'leaves_birch', cutout: true, tint: '#7fa84f', hardness: 0.2, sound: 'plant', drop: (r) => (r() < 0.08 ? [['stick', 1]] : null) });
block('coal_ore', 'Minério de Carvão', { tex: 'coal_ore', hardness: 3, tool: 'pick', needsTool: true, tier: 1, drop: 'coal', xp: 2 });
block('iron_ore', 'Minério de Ferro', { tex: 'iron_ore', hardness: 3, tool: 'pick', needsTool: true, tier: 2, xp: 4 });
block('silver_ore', 'Minério de Prata', { tex: 'silver_ore', hardness: 3, tool: 'pick', needsTool: true, tier: 3, xp: 6 });
block('gold_ore', 'Minério de Ouro', { tex: 'gold_ore', hardness: 3, tool: 'pick', needsTool: true, tier: 3, xp: 7 });
block('ori_ore', 'Minério de Oricalco', { tex: 'ori_ore', hardness: 4, tool: 'pick', needsTool: true, tier: 4, xp: 12 });
block('soul_ore', 'Veio de Cristal de Alma', { tex: 'soul_ore', hardness: 3, tool: 'pick', needsTool: true, tier: 3, drop: (r) => [['soul_gem', 1 + (r() < 0.3 ? 1 : 0)]], xp: 9 });
block('lumen', 'Cristal Lúmen', { tex: 'lumen', hardness: 1, tool: 'pick', light: 14, sound: 'glass' });
block('glass', 'Vidro', { tex: 'glass', cutout: true, hardness: 0.3, sound: 'glass', drop: null });
block('stonebrick', 'Tijolos de Pedra', { tex: 'stonebrick', hardness: 1.5, tool: 'pick', needsTool: true, tier: 1 });
block('mossy_brick', 'Tijolos Musgosos', { tex: 'mossy_brick', hardness: 1.5, tool: 'pick', needsTool: true, tier: 1 });
block('cracked_brick', 'Tijolos Rachados', { tex: 'cracked_brick', hardness: 1.5, tool: 'pick', needsTool: true, tier: 1 });
block('crafting_table', 'Bancada de Trabalho', { tex: { top: 'table_top', side: 'table_side', bottom: 'planks_oak' }, hardness: 2.5, tool: 'axe', sound: 'wood', station: 'table', func: true });
block('smelter', 'Fundição', { tex: { top: 'smelter_top', side: 'smelter_front' }, hardness: 3.5, tool: 'pick', needsTool: true, tier: 1, station: 'smelter', func: true });
block('forge', 'Forja', { tex: { top: 'forge_top', side: 'forge_front', bottom: 'forge_side' }, hardness: 3.5, tool: 'pick', needsTool: true, tier: 1, light: 12, station: 'forge', func: true });
block('anvil', 'Bigorna', { tex: 'anvil', shape: [1, 0, 3, 15, 12, 13], hardness: 5, tool: 'pick', needsTool: true, tier: 1, sound: 'metal', station: 'anvil', func: true });
block('enchanter', 'Altar Arcano', { tex: { top: 'enchanter_top', side: 'enchanter_side', bottom: 'obsidian' }, shape: [0, 0, 0, 16, 12, 16], hardness: 5, tool: 'pick', needsTool: true, tier: 1, light: 7, station: 'enchanter', func: true });
block('alchemy', 'Laboratório Alquímico', { tex: { top: 'alchemy_top', side: 'alchemy_side', bottom: 'planks_pine' }, shape: [0, 0, 0, 16, 14, 16], hardness: 2, tool: 'axe', sound: 'wood', station: 'alchemy', func: true });
block('bed', 'Cama', { tex: { top: 'bed_top', side: 'bed_side', bottom: 'planks_oak' }, shape: [0, 0, 0, 16, 9, 16], hardness: 0.4, sound: 'wood', interact: 'bed', func: true });
block('bookshelf', 'Estante', { tex: { top: 'planks_oak', side: 'bookshelf' }, hardness: 1.5, tool: 'axe', sound: 'wood', interact: 'book', func: true });
block('chest', 'Baú', { tex: { top: 'chest_top', side: 'chest_side' }, shape: [1, 0, 1, 15, 14, 15], hardness: 2.5, tool: 'axe', sound: 'wood', interact: 'chest', func: true });
block('shrine', 'Santuário dos Antigos', { tex: 'shrine', hardness: 3, tool: 'pick', needsTool: true, tier: 1, light: 12, interact: 'shrine', func: true });
block('dummy', 'Boneco de Treino', { tex: 'dummy', cross: true, solid: true, hardness: 1, tool: 'axe', sound: 'wood', func: true });
block('target', 'Alvo de Arquearia', { tex: { top: 'hay_top', side: 'target' }, hardness: 0.6, sound: 'grass', func: true });
block('hay', 'Fardo de Feno', { tex: { top: 'hay_top', side: 'hay' }, hardness: 0.5, sound: 'grass' });
block('campfire', 'Fogueira', { tex: 'campfire', cross: true, light: 14, hardness: 1, tool: 'axe', sound: 'wood', station: 'campfire', func: true });
block('torch', 'Tocha', { tex: 'torch', cross: true, light: 14, sound: 'wood' });
block('basalt', 'Basalto', { tex: { top: 'basalt_top', side: 'basalt' }, hardness: 1.25, tool: 'pick', needsTool: true, tier: 1 });
block('ash', 'Cinzas', { tex: 'ash', hardness: 0.5, tool: 'shovel', sound: 'sand', drop: (r) => (r() < 0.1 ? [['ash_salt', 1]] : [['ash', 1]]) });
block('obsidian', 'Obsidiana', { tex: 'obsidian', hardness: 15, tool: 'pick', needsTool: true, tier: 3 });
block('mud', 'Lama', { tex: 'mud', hardness: 0.5, tool: 'shovel', sound: 'dirt' });
block('tallgrass', 'Capim Alto', { tex: 'tallgrass', cross: true, tint: 'grass', drop: (r) => (r() < 0.35 ? [['fiber', 1]] : null) });
block('flower_red', 'Rosa-de-Sangue', { tex: 'flower_red', cross: true });
block('flower_blue', 'Lírio-da-Geada', { tex: 'flower_blue', cross: true });
block('flower_yellow', 'Flor-do-Sol', { tex: 'flower_yellow', cross: true });
block('mush_red', 'Cogumelo Rubro', { tex: 'mush_red', cross: true });
block('mush_brown', 'Cogumelo Pardo', { tex: 'mush_brown', cross: true });
block('deadbush', 'Arbusto Seco', { tex: 'deadbush', cross: true, drop: (r) => [['stick', 1 + (r() < 0.5 ? 1 : 0)]] });
block('reeds', 'Juncos', { tex: 'reeds', cross: true });
block('cobweb', 'Teia', { tex: 'cobweb', cross: true, hardness: 1.5, drop: (r) => (r() < 0.6 ? [['silk', 1]] : null) });
block('bones', 'Ossada', { tex: 'bones', cross: true, hardness: 0.3, drop: (r) => [['bone', 1 + Math.floor(r() * 2)]] });
block('monolith', 'Monólito Rúnico', { tex: 'monolith', hardness: -1, light: 8, interact: 'monolith' });
block('slab_planks', 'Laje de Madeira', { tex: 'planks_oak', shape: [0, 0, 0, 16, 8, 16], hardness: 2, tool: 'axe', sound: 'wood' });
block('slab_stone', 'Laje de Pedra', { tex: 'stonebrick', shape: [0, 0, 0, 16, 8, 16], hardness: 2, tool: 'pick', needsTool: true, tier: 1 });

export const BLOCK_COUNT = BLOCKS.length;
// Tabelas rápidas para o mesher / física
export const IS_OPAQUE = new Uint8Array(256), IS_SOLID = new Uint8Array(256), LIGHT_EMIT = new Uint8Array(256), IS_TRANSPARENT_LIGHT = new Uint8Array(256);
// atenuação extra da luz ao atravessar o bloco (água, folhas e teias filtram a luz)
export const LIGHT_ATTEN = new Uint8Array(256);
for (const b of BLOCKS) {
  IS_OPAQUE[b.id] = b.opaque ? 1 : 0;
  IS_SOLID[b.id] = b.solid ? 1 : 0;
  LIGHT_EMIT[b.id] = b.light;
  IS_TRANSPARENT_LIGHT[b.id] = b.opaque ? 0 : 1;
}
for (const k of ['water', 'leaves_oak', 'leaves_pine', 'leaves_birch', 'cobweb']) LIGHT_ATTEN[B[k]] = 1;

// ---------- ícones isométricos ----------
const iconCache = {};
export const BIOME_ICON_TINT = [124, 189, 79];
function tileCanvas(name, shadeF, tint) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const d = new Uint8ClampedArray(tilePixels(name));
  for (let i = 0; i < d.length; i += 4) {
    let f = shadeF; let tr = 1, tg = 1, tb = 1;
    if (d[i + 3] > 240 && d[i + 3] < 254 && tint) { tr = tint[0] / 255; tg = tint[1] / 255; tb = tint[2] / 255; d[i + 3] = 255; }
    d[i] *= f * tr; d[i + 1] *= f * tg; d[i + 2] *= f * tb;
  }
  c.getContext('2d').putImageData(new ImageData(d, 16, 16), 0, 0);
  return c;
}
export function tintRGB(def) {
  if (!def.tint) return null;
  if (def.tint === 'grass') return BIOME_ICON_TINT;
  return hexToRgb(def.tint);
}
export function blockIcon(id) {
  if (iconCache[id]) return iconCache[id];
  const def = BLOCKS[id];
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
  const tint = tintRGB(def);
  if (def.cross) {
    ctx.drawImage(tileCanvas(def.tex.side, 1, tint), 0, 0, 32, 32);
  } else {
    const topT = def.key === 'grass' ? tint : tint;
    ctx.setTransform(1, -0.5, 1, 0.5, 0, 8); ctx.drawImage(tileCanvas(def.tex.top, 1, topT), 0, 0);
    const sideTint = def.key === 'grass' ? tint : tint;
    ctx.setTransform(1, 0.5, 0, 1, 0, 8); ctx.drawImage(tileCanvas(def.tex.side, 0.78, sideTint), 0, 0);
    ctx.setTransform(1, -0.5, 0, 1, 16, 16); ctx.drawImage(tileCanvas(def.tex.side, 0.6, sideTint), 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  iconCache[id] = c; return c;
}
// pixels 16x16 do ícone "plano" (para itens-bloco do tipo planta, usado na extrusão 3D)
export function crossPixels(id) {
  const def = BLOCKS[id]; const tint = tintRGB(def);
  const c = tileCanvas(def.tex.side, 1, tint);
  return c.getContext('2d').getImageData(0, 0, 16, 16).data;
}
