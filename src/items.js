// Itens, equipamentos com raridade/encantamentos e ícones pixel-art procedurais.
import { BLOCKS, B, blockIcon, crossPixels } from './blocks.js';
import { hexToRgb, mulberry32 } from './util.js';

export const ITEMS = [];
export const I = {};

export const RARITY = [
  { name: 'Comum', color: '#e6e6e6', mul: 1.0, aff: 0 },
  { name: 'Incomum', color: '#5fd35f', mul: 1.12, aff: 1 },
  { name: 'Raro', color: '#4fa3ff', mul: 1.25, aff: 1 },
  { name: 'Épico', color: '#c06bff', mul: 1.45, aff: 2 },
  { name: 'Lendário', color: '#ff9a2e', mul: 1.75, aff: 3 },
];

export const ENCH = {
  fire: { name: 'Fogo', adj: 'Flamejante', w: true, base: 4, fmt: (v) => `+${v} de dano de fogo (queima)` },
  frost: { name: 'Gelo', adj: 'Glacial', w: true, base: 4, fmt: (v) => `+${v} de dano de gelo (lentidão)` },
  shock: { name: 'Choque', adj: 'Trovejante', w: true, base: 5, fmt: (v) => `+${v} de dano de choque (drena magia)` },
  drain: { name: 'Absorção', adj: 'do Vampiro', w: true, base: 6, fmt: (v) => `Absorve ${v}% do dano como vida` },
  crit: { name: 'Crítico', adj: 'do Carrasco', w: true, base: 6, fmt: (v) => `+${v}% de chance de crítico` },
  power: { name: 'Poder', adj: 'Brutal', w: true, base: 10, fmt: (v) => `+${v}% de dano` },
  soul: { name: 'Captura de Alma', adj: 'das Almas', w: true, base: 30, fmt: (v) => `${v}% de chance de capturar alma (Cristal de Alma)` },
  hp: { name: 'Vitalidade', adj: 'da Vitalidade', a: true, base: 10, fmt: (v) => `+${v} de Vida máxima` },
  mp: { name: 'Arcano', adj: 'do Arcano', a: true, base: 10, fmt: (v) => `+${v} de Magia máxima` },
  sp: { name: 'Fôlego', adj: 'do Fôlego', a: true, base: 10, fmt: (v) => `+${v} de Vigor máximo` },
  regen: { name: 'Renovação', adj: 'da Renovação', a: true, base: 15, fmt: (v) => `+${v}% de regeneração` },
  resist: { name: 'Proteção', adj: 'da Proteção', a: true, base: 8, fmt: (v) => `+${v}% de resistência mágica` },
  mining: { name: 'Minerador', adj: 'do Minerador', a: true, t: true, base: 15, fmt: (v) => `+${v}% de velocidade de mineração` },
  speed: { name: 'Vento', adj: 'do Vento', a: true, base: 5, fmt: (v) => `+${v}% de velocidade de movimento` },
  stealth: { name: 'Sombras', adj: 'das Sombras', a: true, base: 10, fmt: (v) => `+${v}% de furtividade` },
};
const LEGEND_NAMES = ['Presa do Inverno', 'Lamento do Corvo', 'Juramento de Ferro', 'Ruína dos Reis', 'Uivo da Tempestade', 'Coração de Brasa', 'Sussurro Sombrio', 'Aurora Partida', 'Fúria de Ymir', 'Canção da Geada', 'Último Suspiro', 'Lâmina do Norte', 'Guardião da Aurora', 'Véu das Cinzas', 'Eco dos Antigos', 'Dente do Lobo Branco'];

export const MATS = {
  wood: { n: 'Madeira', tier: 1, mul: 0.8, dur: 60, speed: 2, pal: ['#a8844f', '#6e5232', '#c8a46a'] },
  stone: { n: 'Pedra', tier: 2, mul: 1.0, dur: 130, speed: 4, pal: ['#8a8a8c', '#5e5e60', '#b0b0b2'] },
  iron: { n: 'Ferro', tier: 3, mul: 1.3, dur: 250, speed: 6, ar: 40, pal: ['#b8bcc4', '#7a7e86', '#eef1f6'], val: 1 },
  steel: { n: 'Aço', tier: 4, mul: 1.6, dur: 450, speed: 7.5, ar: 56, pal: ['#8e9aaa', '#58636f', '#dfe8f2'], val: 2 },
  ori: { n: 'Oricalco', tier: 5, mul: 2.1, dur: 900, speed: 9, ar: 76, pal: ['#2fbf9f', '#1a7a66', '#a6ffe8'], val: 4 },
  dragon: { n: 'Osso de Dragão', tier: 6, mul: 2.8, dur: 1800, speed: 12, ar: 100, pal: ['#e6dac0', '#9a8a6a', '#fffaea'], val: 8 },
  leather: { n: 'Couro', tier: 1, ar: 22, dur: 150, pal: ['#8a5a32', '#5a3a1e', '#b07a4a'], val: 0.5 },
};
export const WCLASS = {
  dagger: { n: 'Adaga', g: 'f', dmg: 5, spd: 2.2, reach: 3.0, cost: 1 },
  sword: { n: 'Espada', g: 'f', dmg: 8, spd: 1.6, reach: 3.3, cost: 2 },
  greatsword: { n: 'Montante', g: 'm', dmg: 14, spd: 0.95, reach: 3.8, cost: 4, two: true },
  hammer: { n: 'Martelo de Guerra', g: 'm', dmg: 17, spd: 0.8, reach: 3.8, cost: 5, two: true },
  bow: { n: 'Arco', g: 'm', dmg: 10, spd: 1, reach: 3, cost: 3 },
  pick: { n: 'Picareta', g: 'f', dmg: 4, spd: 1.2, reach: 3.2, cost: 3, tool: 'pick' },
  axe: { n: 'Machado', g: 'm', dmg: 7, spd: 1.0, reach: 3.3, cost: 3, tool: 'axe' },
  shovel: { n: 'Pá', g: 'f', dmg: 3.5, spd: 1.0, reach: 3.2, cost: 1, tool: 'shovel' },
};
export const ASLOT = {
  helmet: { n: 'Elmo', slot: 0, w: 0.15, cost: 3 },
  chest: { n: 'Couraça', slot: 1, w: 0.4, cost: 6 },
  legs: { n: 'Grevas', slot: 2, w: 0.28, cost: 5 },
  boots: { n: 'Botas', slot: 3, w: 0.17, cost: 3 },
};

function reg(key, o) {
  const id = o.id ?? (256 + ITEMS.filter((x) => x && x.id >= 256).length);
  const d = Object.assign({ key, id, stack: 64, type: 'material', value: 1 }, o);
  ITEMS[id] = d; I[key] = id; return d;
}

// Itens-bloco
for (const b of BLOCKS) {
  if (['air', 'water', 'lava', 'bedrock', 'monolith'].includes(b.key)) continue;
  reg(b.key, { id: b.id, name: b.name, type: 'block', block: b.id, value: b.func ? 20 : 1 });
}

// ---------- ícones procedurais ----------
const iconPix = {};
function newPix() { return new Uint8ClampedArray(16 * 16 * 4); }
function put(p, x, y, hex, a = 255) { if (x < 0 || y < 0 || x > 15 || y > 15) return; const [r, g, b] = typeof hex === 'string' ? hexToRgb(hex) : hex; const i = (y * 16 + x) * 4; p[i] = r; p[i + 1] = g; p[i + 2] = b; p[i + 3] = a; }
function fromAscii(rows, pal) {
  const p = newPix();
  rows.forEach((row, y) => { for (let x = 0; x < 16; x++) { const ch = row[x] || '.'; if (ch === '.' || ch === ' ') continue; const c = pal[ch]; if (c) put(p, x, y, c); } });
  return p;
}
function outline(p, col = '#1c1610') {
  const q = new Uint8ClampedArray(p);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (p[(y * 16 + x) * 4 + 3]) continue;
    let n = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < 16 && Y < 16 && p[(Y * 16 + X) * 4 + 3] > 200) n = true; }
    if (n) put(q, x, y, col);
  }
  return q;
}
const HANDLE = ['#6b4a2a', '#4a3018'];
function drawHandle(p, x0, y0, n) { for (let i = 0; i < n; i++) put(p, x0 + i, y0 - i, i % 3 === 0 ? HANDLE[1] : HANDLE[0]); }
function weaponPix(cls, mat) {
  const [a, b, c] = MATS[mat].pal; const p = newPix();
  if (cls === 'sword' || cls === 'dagger' || cls === 'greatsword') {
    const len = cls === 'dagger' ? 6 : cls === 'sword' ? 9 : 11;
    const sx = cls === 'greatsword' ? 5 : 5, sy = cls === 'greatsword' ? 10 : 10;
    for (let i = 0; i < len; i++) { put(p, sx + i, sy - i, c); put(p, sx + i + 1, sy - i, a); put(p, sx + i, sy - i - 1, a); if (cls === 'greatsword') { put(p, sx + i + 1, sy - i + 1, b); } }
    put(p, sx + len, sy - len, c);
    const guard = mat === 'dragon' ? '#8a1a1a' : mat === 'wood' ? HANDLE[0] : '#8a7a4a';
    for (let k = -2; k <= 2; k++) put(p, sx - 1 + k, sy + 1 + k, guard);
    put(p, sx - 2, sy + 2, HANDLE[0]); put(p, sx - 3, sy + 3, HANDLE[1]); put(p, sx - 4, sy + 4, HANDLE[0]); put(p, sx - 5, sy + 5, guard);
  } else if (cls === 'pick') {
    drawHandle(p, 2, 14, 11);
    const head = [[5, 3], [6, 2], [7, 2], [8, 2], [9, 2], [10, 3], [11, 3], [12, 4], [12, 5], [13, 6], [13, 7], [13, 8], [13, 9], [12, 10]];
    head.forEach(([x, y], i) => { put(p, x, y, i % 4 === 0 ? c : a); put(p, x + (y < 5 ? 0 : -1), y + (y < 5 ? 1 : 0), b); });
  } else if (cls === 'axe') {
    drawHandle(p, 2, 14, 11);
    for (let y = 1; y < 8; y++) for (let x = 8; x < 14; x++) { const d = (x - 8) + Math.abs(y - 4); if (d < 6 && !(x < 10 && (y < 2 || y > 6))) put(p, x, y, x === 13 || d === 5 ? c : y > 5 ? b : a); }
  } else if (cls === 'shovel') {
    drawHandle(p, 2, 14, 9);
    for (let y = 1; y < 7; y++) for (let x = 9; x < 15; x++) { if (Math.abs(x - 11.5) + Math.abs(y - 3.5) < 4) put(p, x, y, (x + y) % 5 === 0 ? c : a); }
    put(p, 13, 2, c);
  } else if (cls === 'hammer') {
    drawHandle(p, 2, 14, 10);
    for (let k = -3; k <= 3; k++) for (let w = -1; w <= 2; w++) { const x = 10 + k + w, y = 4 + k - w; put(p, x, y, w === 2 ? c : w === -1 ? b : a); }
  } else if (cls === 'bow') {
    const wood = mat === 'wood' ? '#8a5a2a' : a; const dark = mat === 'wood' ? '#5a3a1a' : b;
    for (let t = 0; t <= 24; t++) { const th = Math.PI + (t / 24) * Math.PI / 2; const x = Math.round(13 + 11 * Math.cos(th)), y = Math.round(13 + 11 * Math.sin(th)); put(p, x, y, t % 4 ? wood : dark); }
    for (let i = 0; i <= 11; i++) put(p, 2 + i, 13 - i, '#e8e2d0', 255);
  }
  return outline(p);
}
const ARMOR_ASCII = {
  helmet: ['................', '................', '.....aaaaaa.....', '....acccaaab....', '...acaaaaaaab...', '...aaaaaaaaab...', '..aaaaaaaaaaab..', '..aaabbbbbaaab..', '..aab.....baab..', '..ab.......bab..', '..ab.......bab..', '..ab.......bab..', '................'],
  chest: ['................', '..aaa......aaa..', '.aaaa......aaab.', '.acaaaaaaaaaaab.', '.acaaaaaaaaaaab.', '..bacaaaaaaab...', '...acaaaaaaab...', '...acabbbbaab...', '...acaaaaaaab...', '...acaaaaaaab...', '...acabbbbaab...', '...aaaaaaaaab...', '...bbbbbbbbbb...'],
  legs: ['................', '...aaaaaaaaaa...', '...aaaaaaaaab...', '...acaaaaaaab...', '...aca...aaab...', '...aca...aaab...', '...aca...aaab...', '...aca...aaab...', '...aca...aaab...', '...aca...aaab...', '...aca...aaab...', '...bbb...bbbb...'],
  boots: ['................', '................', '................', '................', '....aaa...aaa...', '....aca...aca...', '....aca...aca...', '....aaa...aaa...', '....aaa...aaa...', '...aaaa..aaaa...', '..aaaaa.aaaaa...', '..bbbbb.bbbbb...'],
};
const ASCII = {
  ingot: ['................', '................', '................', '................', '................', '......aaaaaaaaa.', '.....acccccccab.', '....acccccccabb.', '...aaaaaaaaaabb.', '...aaaaaaaaaab..', '...bbbbbbbbbb...'],
  gem: ['................', '................', '.......a........', '......aca.......', '.....accaa......', '....accaaaa.....', '....acaaaaab....', '...acaaaaaabb...', '...aaaaaaabbb...', '....aaaaabbb....', '.....aaabbb.....', '......abbb......', '.......bb.......'],
  lump: ['................', '................', '................', '.....aaaa.......', '....acaaaab.....', '...acaaaaaabb...', '...aaaaaaaaab...', '..aaaaaaaaaaab..', '..aaaaaaaaaabb..', '...aaaaaaaabb...', '....bbaaabbb....', '......bbbb......'],
  potion: ['................', '......kkkk......', '......kkkk......', '.......gg.......', '.......gg.......', '......gLLg......', '.....gLLLLg.....', '....gLcLLLLg....', '...gLcLLLLLLg...', '...gLLLLLLLLg...', '...gLLLLLLLbg...', '....gLLLLLbg....', '.....gggggg.....'],
  bottle: ['................', '......kkkk......', '......kkkk......', '.......gg.......', '.......gg.......', '......g..g......', '.....g....g.....', '....g.c....g....', '...g.c......g...', '...g........g...', '...g........g...', '....g......g....', '.....gggggg.....'],
  book: ['................', '................', '...aaaaaaaaaa...', '..acaaaaaaaaab..', '..acaccccccaab..', '..acaaaaaaaaab..', '..acaccccccaab..', '..acaaaaaaaaab..', '..acaaaaaaaaab..', '..acaaaaaaaaab..', '..apppppppppppb.', '..bbbbbbbbbbbb..'],
  tome: ['................', '...aaaaaaaaaa...', '..acaaaaaaaaab..', '..acaaaccaaaab..', '..acaaccccaaab..', '..acacccccc aab.', '..acaaccccaaab..', '..acaaaccaaaab..', '..acaaaaaaaaab..', '..acaaaaaaaaab..', '..apppppppppppb.', '..bbbbbbbbbbbb..'],
  apple: ['................', '.......s........', '.......sl.......', '....aaa.aaa.....', '...acaaaaaaab...', '...caaaaaaaab...', '...aaaaaaaaab...', '...aaaaaaaaab...', '...aaaaaaaabb...', '....aaaaaabb....', '.....abbbbb.....'],
  meat: ['................', '................', '................', '.......aaaa.....', '.....aacaaaab...', '....acaaaaaaab..', '...acaaaaaaaab..', '...aaaaaaaaabb..', '..wwaaaaaaabb...', '.wwwbaaaaabb....', '.ww..bbbbb......'],
  stew: ['................', '................', '................', '................', '...cccccccccc...', '..caaaaaaaaaac..', '..baaarraaaaab..', '...baaaaaraab...', '....bbbbbbbb....', '.....bbbbbb.....'],
  leather: ['................', '..a........a....', '..aaa....aaaa...', '...aaaaaaaaaa...', '...acaaaaaaab...', '..aaaaaaaaaaab..', '..aaaaaaaaaaab..', '...aaaaaaaaab...', '...aaaaaaaabb...', '..aaa.aaaa.bbb..', '..a.........b...'],
  coin: ['................', '................', '.....aaaaaa.....', '....acccccab....', '...acaaaaaaab...', '...acaabbaaab...', '...acabaabaab...', '...acaabbaaab...', '...acaaaaaaab...', '....abbbbbbb....', '.....bbbbbb.....'],
  scale: ['................', '................', '.......a........', '......aca.......', '.....acaaa......', '....acaaaaa.....', '....caaaaaab....', '...acaaaaaabb...', '...aaaaaaaabb...', '....aaaaabbb....', '......abbb......'],
  paper: ['................', '................', '...aaaaaaaa.....', '...acccccca.....', '...aaaaaaaab....', '...acccccccab...', '...aaaaaaaaab...', '...acccccccab...', '...aaaaaaaaab...', '...acccccccab...', '...bbbbbbbbbb...'],
};
function asciiPix(name, pal) { return outline(fromAscii(ASCII[name] || ARMOR_ASCII[name], pal)); }
function linePix(pts, col, col2) { const p = newPix(); pts.forEach(([x, y], i) => put(p, x, y, i % 2 && col2 ? col2 : col)); return outline(p); }

// ---------- materiais ----------
function mat(key, name, value, pixFn, extra = {}) { return reg(key, Object.assign({ name, value, pix: pixFn }, extra)); }
mat('stick', 'Graveto', 1, () => linePix([[3, 13], [4, 12], [5, 11], [6, 10], [7, 9], [8, 8], [9, 7], [10, 6], [11, 5], [12, 4]], '#8a5a2a', '#6b4a2a'));
mat('coal', 'Carvão', 2, () => asciiPix('lump', { a: '#2a2a2a', b: '#141414', c: '#4a4a4a' }));
mat('flint', 'Sílex', 1, () => asciiPix('gem', { a: '#4a4a52', b: '#2a2a30', c: '#7a7a84' }));
mat('iron_ingot', 'Lingote de Ferro', 6, () => asciiPix('ingot', { a: '#b8bcc4', b: '#7a7e86', c: '#eef1f6' }));
mat('steel_ingot', 'Lingote de Aço', 12, () => asciiPix('ingot', { a: '#8e9aaa', b: '#58636f', c: '#dfe8f2' }));
mat('silver_ingot', 'Lingote de Prata', 20, () => asciiPix('ingot', { a: '#d8dde3', b: '#9aa0a8', c: '#ffffff' }));
mat('gold_ingot', 'Lingote de Ouro', 30, () => asciiPix('ingot', { a: '#f2c62e', b: '#b08a10', c: '#fff08a' }));
mat('ori_ingot', 'Lingote de Oricalco', 45, () => asciiPix('ingot', { a: '#2fbf9f', b: '#1a7a66', c: '#a6ffe8' }));
mat('soul_gem', 'Cristal de Alma', 40, () => asciiPix('gem', { a: '#9b4fe0', b: '#5a2a8a', c: '#e6c7ff' }));
mat('leather', 'Couro', 4, () => asciiPix('leather', { a: '#8a5a32', b: '#5a3a1e', c: '#b07a4a' }));
mat('silk', 'Seda de Aranha', 3, () => linePix([[3, 3], [4, 4], [5, 4], [6, 5], [7, 6], [8, 6], [9, 7], [10, 8], [9, 9], [8, 10], [7, 10], [6, 11], [7, 12], [8, 12], [9, 13], [10, 13], [11, 12], [12, 12]], '#f0f0f0', '#d0d0d8'));
mat('fiber', 'Fibra Vegetal', 1, () => linePix([[5, 14], [5, 12], [6, 10], [6, 8], [7, 6], [8, 14], [8, 11], [8, 8], [9, 5], [10, 14], [10, 12], [11, 9], [11, 7], [12, 4]], '#7fa84a', '#5f8a30'));
mat('paper', 'Papel', 2, () => asciiPix('paper', { a: '#efe8d4', b: '#c8bea4', c: '#b8ae94' }));
mat('book', 'Livro', 8, () => asciiPix('book', { a: '#7a2a2a', b: '#4a1414', c: '#a84a3a', p: '#efe8d4' }));
mat('bone', 'Osso', 2, () => linePix([[3, 12], [4, 12], [3, 13], [4, 11], [5, 10], [6, 9], [7, 8], [8, 7], [9, 6], [10, 5], [11, 4], [12, 3], [12, 4], [11, 3]], '#efe8d6', '#ddd4bc'));
mat('dragon_bone', 'Osso de Dragão', 120, () => linePix([[2, 13], [3, 13], [2, 12], [3, 12], [4, 11], [5, 10], [6, 9], [7, 8], [8, 7], [9, 6], [10, 5], [11, 4], [12, 3], [13, 3], [12, 2], [13, 2]], '#e6dac0', '#c8b890'));
mat('dragon_scale', 'Escama de Dragão', 110, () => asciiPix('scale', { a: '#5a6a5a', b: '#2a3a2a', c: '#9ab09a' }));
mat('troll_fat', 'Gordura de Troll', 15, () => asciiPix('lump', { a: '#d8d0a8', b: '#a89e70', c: '#f2ecd0' }));
mat('venom', 'Veneno de Aranha', 10, () => asciiPix('potion', { g: '#c8e0e0', L: '#5ad04a', c: '#c8ff9a', b: '#3a8a2a', k: '#6b4a2a' }));
mat('ash_salt', 'Sal de Cinzas', 8, () => asciiPix('lump', { a: '#d8d4d0', b: '#8a8480', c: '#ffffff' }));
mat('bottle', 'Frasco Vazio', 1, () => asciiPix('bottle', { g: '#c8e0ee', c: '#ffffff', k: '#6b4a2a' }));
mat('arrow', 'Flecha', 1, () => linePix([[2, 13], [1, 13], [2, 14], [3, 12], [4, 11], [5, 10], [6, 9], [7, 8], [8, 7], [9, 6], [10, 5], [11, 4], [12, 3], [13, 2], [12, 2], [13, 3], [14, 1]], '#8a6a4a', '#9a9aa2'), { type: 'ammo' });

// ---------- comida e poções ----------
reg('apple', { name: 'Maçã', type: 'food', heal: 10, stam: 10, value: 3, pix: () => asciiPix('apple', { a: '#c8202c', b: '#8a1018', c: '#ff7070', s: '#5a3a1a', l: '#4a8a30' }) });
reg('venison', { name: 'Carne de Alce Crua', type: 'food', heal: 5, stam: 5, value: 3, pix: () => asciiPix('meat', { a: '#d05a5a', b: '#9a3030', c: '#f0a0a0', w: '#efe8d6' }) });
reg('venison_cooked', { name: 'Bife de Alce Assado', type: 'food', heal: 25, stam: 25, value: 8, pix: () => asciiPix('meat', { a: '#8a4a24', b: '#5a2c10', c: '#b06a3a', w: '#efe8d6' }) });
reg('stew', { name: 'Ensopado de Cogumelos', type: 'food', heal: 40, stam: 40, value: 15, pix: () => asciiPix('stew', { a: '#a8743a', b: '#6b4a2a', c: '#8a6040', r: '#c42020' }) });
const POTIONS = [
  ['pot_heal', 'Poção de Cura', '#d0303a', { eff: 'heal', mag: 60 }, 25],
  ['pot_magicka', 'Poção de Magia', '#3a6ad0', { eff: 'magicka', mag: 60 }, 25],
  ['pot_stamina', 'Poção de Vigor', '#3ad05a', { eff: 'stamina', mag: 60 }, 20],
  ['pot_strength', 'Poção de Força', '#e07a20', { eff: 'strength', mag: 25, dur: 120 }, 40],
  ['pot_fireres', 'Poção de Resistência ao Fogo', '#ff5a2a', { eff: 'fireres', mag: 50, dur: 180 }, 35],
  ['pot_night', 'Poção de Olhos Felinos', '#9a5ad0', { eff: 'night', mag: 1, dur: 240 }, 30],
  ['pot_swift', 'Poção de Celeridade', '#5ad0d0', { eff: 'swift', mag: 30, dur: 120 }, 30],
];
for (const [k, n, col, o, v] of POTIONS) reg(k, Object.assign({ name: n, type: 'potion', stack: 16, value: v, color: col, pix: () => asciiPix('potion', { g: '#c8e0ee', L: col, c: '#ffffff', b: '#00000055', k: '#6b4a2a' }) }, o));

// ---------- tomos de magia ----------
export const SPELLS = {
  flames: { name: 'Chamas', school: 'destruction', cost: 14, channel: true, color: '#ff7a20', desc: 'Jorro contínuo de fogo à curta distância.' },
  heal: { name: 'Cura', school: 'restoration', cost: 16, channel: true, color: '#ffe08a', desc: 'Restaura vida continuamente.' },
  firebolt: { name: 'Dardo Flamejante', school: 'destruction', cost: 26, color: '#ff5a10', desc: 'Projétil de fogo que incendeia o alvo.' },
  icespike: { name: 'Lança de Gelo', school: 'destruction', cost: 28, color: '#8ad8ff', desc: 'Projétil de gelo que causa lentidão.' },
  lightning: { name: 'Raio', school: 'destruction', cost: 34, color: '#c8d8ff', desc: 'Descarga instantânea que drena magia.' },
  fireball: { name: 'Bola de Fogo', school: 'destruction', cost: 60, color: '#ff3a00', desc: 'Explode ao impacto atingindo vários inimigos.' },
  fastheal: { name: 'Cura Rápida', school: 'restoration', cost: 45, color: '#fff2a0', desc: 'Cura instantânea de grande quantidade de vida.' },
  ward: { name: 'Égide Menor', school: 'restoration', cost: 40, color: '#a0e8ff', desc: 'Reduz o dano recebido em 40% por 20s.' },
  magelight: { name: 'Luz Mágica', school: 'alteration', cost: 20, color: '#c8f0ff', desc: 'Um orbe de luz o acompanha por 2 minutos.' },
  wolf: { name: 'Conjurar Lobo Espectral', school: 'conjuration', cost: 60, color: '#6ab0ff', desc: 'Invoca um lobo aliado por 60s.' },
};
const TOME_COL = { destruction: '#a8301a', restoration: '#c8a020', alteration: '#3a7ab0', conjuration: '#5a3a9a' };
for (const [k, s] of Object.entries(SPELLS)) {
  if (k === 'flames' || k === 'heal') continue;
  const col = TOME_COL[s.school];
  reg('tome_' + k, { name: 'Tomo: ' + s.name, type: 'tome', spell: k, stack: 1, value: 60 + s.cost * 2, pix: () => asciiPix('tome', { a: col, b: '#1c1410', c: '#e8d8a0', p: '#efe8d4' }) });
}

// ---------- equipamentos ----------
const deMat = (m) => (m === 'dragon' ? 'de Osso de Dragão' : 'de ' + MATS[m].n);
for (const cls of ['pick', 'axe', 'shovel']) for (const m of ['wood', 'stone', 'iron', 'steel', 'ori', 'dragon']) {
  const W = WCLASS[cls], M = MATS[m];
  reg(`${cls}_${m}`, { name: `${W.n} ${deMat(m)}`, type: 'tool', tool: cls, cls, mat: m, tier: M.tier, dmg: W.dmg * M.mul, spd: W.spd, dur: M.dur, stack: 1, value: 5 + M.tier * M.tier * 6, pix: () => weaponPix(cls, m) });
}
for (const cls of ['dagger', 'sword', 'greatsword', 'hammer']) for (const m of ['wood', 'stone', 'iron', 'steel', 'ori', 'dragon']) {
  if ((cls === 'greatsword' || cls === 'hammer' || cls === 'dagger') && (m === 'wood')) continue;
  const W = WCLASS[cls], M = MATS[m];
  reg(`${cls}_${m}`, { name: `${W.n} ${deMat(m)}`, type: 'weapon', cls, mat: m, tier: M.tier, dmg: W.dmg * M.mul, spd: W.spd, dur: M.dur, two: !!W.two, stack: 1, value: 8 + M.tier * M.tier * 8 * (W.cost / 2), pix: () => weaponPix(cls, m) });
}
const BOW_DMG = { wood: 10, steel: 16, ori: 22, dragon: 30 };
for (const m of Object.keys(BOW_DMG)) {
  const M = MATS[m];
  reg(`bow_${m}`, { name: m === 'wood' ? 'Arco de Caça' : `Arco ${deMat(m)}`, type: 'weapon', cls: 'bow', mat: m, tier: M.tier, dmg: BOW_DMG[m], spd: 1, dur: M.dur, stack: 1, value: 10 + M.tier * M.tier * 10, pix: () => weaponPix('bow', m) });
}
for (const [s, A] of Object.entries(ASLOT)) for (const m of ['leather', 'iron', 'steel', 'ori', 'dragon']) {
  const M = MATS[m];
  const gen = ['Couraça', 'Grevas', 'Botas'].includes(A.n) ? 'f' : 'm';
  reg(`${s}_${m}`, { name: `${A.n} ${deMat(m)}`, type: 'armor', slot: A.slot, aslot: s, mat: m, tier: M.tier, armor: Math.round(M.ar * A.w * 10) / 10 * 1, dur: M.dur * 1.2, stack: 1, value: 10 + Math.round(M.ar * A.w * 6 * (M.val || 1)), gen, pix: () => asciiPix(s, { a: M.pal[0], b: M.pal[1], c: M.pal[2] }) });
}

// ---------- API de pilhas ----------
export function def(id) { return ITEMS[id]; }
export function key2id(k) { return I[k]; }
export function isGear(id) { const d = ITEMS[id]; return d && (d.type === 'weapon' || d.type === 'tool' || d.type === 'armor'); }
export function maxStack(id) { const d = ITEMS[id]; return d ? d.stack : 64; }
export function makeStack(keyOrId, count = 1, data = null) {
  const id = typeof keyOrId === 'string' ? I[keyOrId] : keyOrId;
  if (id === undefined) { console.warn('item desconhecido', keyOrId); return null; }
  const s = { id, count };
  if (isGear(id)) s.data = data || { r: 0, q: 0, en: [], d: ITEMS[id].dur };
  return s;
}
export function canStack(a, b) { return a && b && a.id === b.id && !a.data && !b.data; }

// Rola um equipamento com raridade e encantamentos aleatórios.
export function rollGear(keyOrId, rng = Math.random, luck = 0, minR = 0) {
  const id = typeof keyOrId === 'string' ? I[keyOrId] : keyOrId; const d = ITEMS[id];
  const roll = rng() + luck;
  let r = roll > 1.25 ? 4 : roll > 1.0 ? 3 : roll > 0.8 ? 2 : roll > 0.55 ? 1 : 0;
  r = Math.max(r, minR);
  const data = { r, q: 0, en: [], d: d.dur };
  const pool = Object.entries(ENCH).filter(([, e]) => (d.type === 'armor' ? e.a : d.type === 'tool' ? (e.t || e.w) : e.w)).map(([k]) => k);
  const n = RARITY[r].aff;
  for (let i = 0; i < n && pool.length; i++) {
    const k = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    data.en.push({ t: k, v: Math.round(ENCH[k].base * (1 + r * 0.35) * (0.8 + rng() * 0.4) * (1 + d.tier * 0.12)) });
  }
  if (r === 4) data.n = LEGEND_NAMES[Math.floor(rng() * LEGEND_NAMES.length)];
  return { id, count: 1, data };
}

export function stackName(s) {
  const d = ITEMS[s.id]; if (!d) return '???';
  if (!s.data) return d.name;
  if (s.data.n) return s.data.n;
  let n = d.name;
  if (s.data.en && s.data.en.length) n += ' ' + ENCH[s.data.en[0].t].adj;
  if (s.data.q) n += ` (+${s.data.q})`;
  return n;
}
export function rarityColor(s) { return s && s.data ? RARITY[s.data.r].color : '#ffffff'; }
export function enchVal(s, t) { if (!s || !s.data || !s.data.en) return 0; let v = 0; for (const e of s.data.en) if (e.t === t) v += e.v; return v; }
export function gearDamage(s) {
  const d = ITEMS[s.id]; if (!d || !d.dmg) return 2;
  const q = s.data ? s.data.q : 0, r = s.data ? RARITY[s.data.r].mul : 1;
  return d.dmg * r * (1 + q * 0.1);
}
export function gearArmor(s) {
  const d = ITEMS[s.id]; if (!d || !d.armor) return 0;
  const q = s.data ? s.data.q : 0, r = s.data ? RARITY[s.data.r].mul : 1;
  return d.armor * r * (1 + q * 0.1);
}
export function itemValue(s) {
  const d = ITEMS[s.id]; let v = d.value || 1;
  if (s.data) v *= RARITY[s.data.r].mul * RARITY[s.data.r].mul * (1 + s.data.q * 0.15) * (1 + (s.data.en?.length || 0) * 0.4);
  return Math.max(1, Math.round(v));
}

// ---------- ícones ----------
export function itemPixels(id) {
  if (iconPix[id]) return iconPix[id];
  const d = ITEMS[id]; if (!d) return null;
  if (d.type === 'block') { const bd = BLOCKS[d.block]; if (!bd.cross) return null; iconPix[id] = crossPixels(d.block); return iconPix[id]; }
  iconPix[id] = d.pix ? d.pix() : newPix();
  return iconPix[id];
}
const iconCanvas = {}, iconURLs = {};
export function itemIconCanvas(id) {
  if (iconCanvas[id]) return iconCanvas[id];
  const d = ITEMS[id];
  let c;
  if (d.type === 'block') c = blockIcon(d.block);
  else { c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(itemPixels(id)), 16, 16), 0, 0); }
  iconCanvas[id] = c; return c;
}
export function iconURL(id) { return iconURLs[id] ||= itemIconCanvas(id).toDataURL(); }
export function randomPick(arr, rng = Math.random) { return arr[Math.floor(rng() * arr.length)]; }
export { mulberry32 };
