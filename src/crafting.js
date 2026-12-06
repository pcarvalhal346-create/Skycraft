// Receitas: grade (2x2 no inventário / 3x3 na bancada) e listas por estação (fundição, forja, alquimia, fogueira).
import { I, ITEMS, makeStack } from './items.js';

const TAGS = {
  '#planks': ['planks_oak', 'planks_pine'],
  '#log': ['log_oak', 'log_pine', 'log_birch'],
};
const expand = (k) => (TAGS[k] || k.split('|')).map((x) => I[x]);

export const GRID = [];
function shaped(pattern, key, out, n = 1) { const k = {}; for (const [c, v] of Object.entries(key)) k[c] = expand(v); GRID.push({ pattern, key: k, out: [out, n] }); }
function shapeless(ins, out, n = 1) { GRID.push({ shapeless: ins.map(expand), out: [out, n] }); }

shapeless(['log_oak'], 'planks_oak', 4); shapeless(['log_birch'], 'planks_oak', 4); shapeless(['log_pine'], 'planks_pine', 4);
shaped(['P', 'P'], { P: '#planks' }, 'stick', 4);
shaped(['PP', 'PP'], { P: '#planks' }, 'crafting_table');
shaped(['C', 'S'], { C: 'coal', S: 'stick' }, 'torch', 4);
shaped(['CCC', 'C C', 'CCC'], { C: 'cobble' }, 'smelter');
shaped(['PPP', 'P P', 'PPP'], { P: '#planks' }, 'chest');
shaped(['PPP'], { P: '#planks' }, 'slab_planks', 6);
shaped(['BBB'], { B: 'stonebrick' }, 'slab_stone', 6);
shaped(['SS', 'SS'], { S: 'stone' }, 'stonebrick', 4);
shaped(['LLL', 'PPP'], { L: 'leather', P: '#planks' }, 'bed');
shaped(['PPP', 'KKK', 'PPP'], { P: '#planks', K: 'book' }, 'bookshelf');
shaped(['RRR'], { R: 'reeds' }, 'paper', 3);
shapeless(['paper', 'paper', 'paper', 'leather'], 'book');
shaped(['FF', 'FF'], { F: 'fiber' }, 'hay');
shaped([' H ', 'SHS', ' S '], { H: 'hay', S: 'stick' }, 'dummy');
shaped([' R ', 'RHR', ' R '], { R: 'flower_red', H: 'hay' }, 'target');
shaped([' S ', 'SCS', 'LLL'], { S: 'stick', C: 'coal', L: '#log' }, 'campfire');
shaped(['G G', ' G '], { G: 'glass' }, 'bottle', 3);
shaped([' SF', 'S F', ' SF'], { S: 'stick', F: 'silk' }, 'bow_wood');
shaped(['F', 'S'], { F: 'flint', S: 'stick' }, 'arrow', 4);
shaped(['BBB', 'BCB', 'BIB'], { B: 'stonebrick', C: 'coal', I: 'iron_ingot' }, 'forge');
shaped(['III', ' I ', 'SSS'], { I: 'iron_ingot', S: 'stone' }, 'anvil');
shaped([' K ', 'GOG', 'OOO'], { K: 'book', G: 'soul_gem', O: 'obsidian' }, 'enchanter');
shaped(['BBB', 'PPP'], { B: 'bottle', P: '#planks' }, 'alchemy');
shaped(['SGS', 'SSS'], { S: 'stonebrick', G: 'gold_ingot' }, 'shrine');
for (const [m, X] of [['wood', '#planks'], ['stone', 'cobble']]) {
  shaped(['XXX', ' S ', ' S '], { X, S: 'stick' }, `pick_${m}`);
  shaped(['XX', 'XS', ' S'], { X, S: 'stick' }, `axe_${m}`);
  shaped(['X', 'S', 'S'], { X, S: 'stick' }, `shovel_${m}`);
  shaped(['X', 'X', 'S'], { X, S: 'stick' }, `sword_${m}`);
}
shaped(['X', 'S'], { X: 'cobble', S: 'stick' }, 'dagger_stone');
shaped(['LLL', 'L L'], { L: 'leather' }, 'helmet_leather');
shaped(['L L', 'LLL', 'LLL'], { L: 'leather' }, 'chest_leather');
shaped(['LLL', 'L L', 'L L'], { L: 'leather' }, 'legs_leather');
shaped(['L L', 'L L'], { L: 'leather' }, 'boots_leather');

function cellsOf(grid, w) {
  const h = grid.length / w; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grid[y * w + x]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  const rows = []; for (let y = y0; y <= y1; y++) { const r = []; for (let x = x0; x <= x1; x++) r.push(grid[y * w + x]); rows.push(r); }
  return rows;
}
export function matchGrid(grid, w) {
  const rows = cellsOf(grid, w); if (!rows) return null;
  const flat = rows.flat().filter(Boolean);
  for (const r of GRID) {
    if (r.shapeless) {
      if (flat.length !== r.shapeless.length) continue;
      const used = new Array(flat.length).fill(false); let ok = true;
      for (const opts of r.shapeless) { const j = flat.findIndex((s, i) => !used[i] && opts.includes(s.id)); if (j < 0) { ok = false; break; } used[j] = true; }
      if (ok) return r;
      continue;
    }
    const ph = r.pattern.length, pw = Math.max(...r.pattern.map((s) => s.length));
    if (ph !== rows.length || pw !== rows[0].length) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < ph && ok; y++) for (let x = 0; x < pw && ok; x++) {
        const ch = (r.pattern[y][mirror ? pw - 1 - x : x]) || ' '; const s = rows[y][x];
        if (ch === ' ') { if (s) ok = false; } else if (!s || !r.key[ch].includes(s.id)) ok = false;
      }
      if (ok) return r;
    }
  }
  return null;
}

// ---------- receitas por estação ----------
export const STATION_NAMES = { smelter: 'Fundição', forge: 'Forja', alchemy: 'Laboratório Alquímico', campfire: 'Fogueira' };
export const STATION = { smelter: [], forge: [], alchemy: [], campfire: [] };
function st(station, out, n, ins, o = {}) { STATION[station].push(Object.assign({ out, n, ins: ins.map(([k, c]) => [k, c]) }, o)); }

st('smelter', 'iron_ingot', 1, [['iron_ore', 1], ['coal', 1]], { skill: 'smithing', xp: 2 });
st('smelter', 'steel_ingot', 1, [['iron_ingot', 1], ['coal', 2]], { skill: 'smithing', xp: 3 });
st('smelter', 'silver_ingot', 1, [['silver_ore', 1], ['coal', 1]], { skill: 'smithing', xp: 3 });
st('smelter', 'gold_ingot', 1, [['gold_ore', 1], ['coal', 1]], { skill: 'smithing', xp: 3 });
st('smelter', 'ori_ingot', 1, [['ori_ore', 1], ['coal', 2]], { skill: 'smithing', xp: 5 });
st('smelter', 'glass', 1, [['sand', 1]], { skill: 'smithing', xp: 0.3 });
st('smelter', 'stone', 1, [['cobble', 1]], { skill: 'smithing', xp: 0.1 });
st('smelter', 'coal', 1, [['#log', 1]], { skill: 'survival', xp: 0.5, label: 'Carvão Vegetal' });
st('smelter', 'venison_cooked', 1, [['venison', 1], ['coal', 1]], { skill: 'survival', xp: 1 });
st('campfire', 'venison_cooked', 1, [['venison', 1]], { skill: 'survival', xp: 1.5 });
st('campfire', 'stew', 1, [['mush_red', 1], ['mush_brown', 1], ['venison', 1]], { skill: 'survival', xp: 3 });
st('campfire', 'coal', 1, [['#log', 2]], { skill: 'survival', xp: 0.5, label: 'Carvão Vegetal' });

const ALCH = [
  ['pot_heal', [['flower_red', 1], ['mush_brown', 1]]],
  ['pot_magicka', [['flower_blue', 1], ['mush_red', 1]]],
  ['pot_stamina', [['flower_yellow', 1], ['venison', 1]]],
  ['pot_strength', [['troll_fat', 1], ['flower_red', 1]]],
  ['pot_fireres', [['ash_salt', 1], ['flower_blue', 1]]],
  ['pot_night', [['mush_brown', 1], ['flower_yellow', 1]]],
  ['pot_swift', [['venom', 1], ['flower_yellow', 1]]],
];
for (const [k, ins] of ALCH) st('alchemy', k, 1, [...ins, ['bottle', 1]], { skill: 'alchemy', xp: 5 });

const FORGE_MATS = [['iron', 'iron_ingot', 'leather', null], ['steel', 'steel_ingot', 'leather', 'smith1'], ['ori', 'ori_ingot', 'leather', 'smith2'], ['dragon', 'dragon_bone', 'dragon_scale', 'smith3']];
const COST = { dagger: 1, sword: 2, greatsword: 4, hammer: 5, pick: 3, axe: 3, shovel: 1, helmet: 3, chest: 5, legs: 4, boots: 2, bow: 3 };
for (const [m, ing, ing2, perk] of FORGE_MATS) {
  for (const c of ['dagger', 'sword', 'greatsword', 'hammer', 'pick', 'axe', 'shovel', 'bow', 'helmet', 'chest', 'legs', 'boots']) {
    const key = `${c}_${m}`; if (I[key] === undefined) continue;
    const armor = ['helmet', 'chest', 'legs', 'boots'].includes(c);
    const main = m === 'dragon' && armor ? 'dragon_scale' : ing;
    const ins = [[main, COST[c]]];
    if (armor) ins.push(['leather', 1 + (c === 'chest' ? 1 : 0)]);
    else if (c === 'bow') ins.push(['silk', 2], ['#planks', 2]);
    else ins.push(['stick', c === 'dagger' || c === 'sword' ? 1 : 2]);
    if (m === 'dragon' && !armor) ins.push(['ori_ingot', 1]);
    st('forge', key, 1, ins, { skill: 'smithing', xp: 4 + COST[c] * 1.5 * (['iron', 'steel', 'ori', 'dragon'].indexOf(m) + 1), perk, gear: true });
  }
}
st('forge', 'arrow', 16, [['iron_ingot', 1], ['stick', 4]], { skill: 'smithing', xp: 1 });

export function ingredientIds(k) { return TAGS[k] ? TAGS[k].map((x) => I[x]) : [I[k]]; }
export function ingredientName(k) { if (k === '#planks') return 'Tábuas'; if (k === '#log') return 'Troncos'; return ITEMS[I[k]].name; }
export { makeStack };
