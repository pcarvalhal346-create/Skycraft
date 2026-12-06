// Progressão sem classes: habilidades evoluem com o uso, nível do personagem, talentos, buffs,
// "conforto do lar" (construções funcionais) e missões.
import { G, Events } from './game.js';
import { B, BLOCKS } from './blocks.js';
import { I, makeStack, rollGear, ITEMS, SPELLS } from './items.js';
import { BI } from './worldgen.js';

export const SKILLS = {
  blade: { name: 'Armas Brancas', icon: '⚔', color: '#d0a070', desc: 'Espadas, adagas, montantes e martelos.' },
  archery: { name: 'Arquearia', icon: '🏹', color: '#a0c070', desc: 'Dano e velocidade com arcos.' },
  block: { name: 'Bloqueio', icon: '🛡', color: '#a0a0c0', desc: 'Aparar golpes segurando o botão direito.' },
  armor: { name: 'Armadura', icon: '⛨', color: '#909090', desc: 'Sobe ao receber golpes usando armadura.' },
  destruction: { name: 'Destruição', icon: '🔥', color: '#ff7040', desc: 'Magias de fogo, gelo e raio.' },
  restoration: { name: 'Restauração', icon: '✚', color: '#ffe080', desc: 'Magias de cura e proteção.' },
  conjuration: { name: 'Conjuração', icon: '👻', color: '#a080ff', desc: 'Invocação de aliados espectrais.' },
  alteration: { name: 'Alteração', icon: '✦', color: '#80c0ff', desc: 'Luz mágica e manipulação do mundo.' },
  mining: { name: 'Mineração', icon: '⛏', color: '#b0b0b0', desc: 'Velocidade e rendimento ao minerar.' },
  smithing: { name: 'Ferraria', icon: '⚒', color: '#e08040', desc: 'Forjar e aprimorar equipamentos.' },
  alchemy: { name: 'Alquimia', icon: '⚗', color: '#60d080', desc: 'Poções mais fortes e duradouras.' },
  enchanting: { name: 'Encantamento', icon: '✧', color: '#c070ff', desc: 'Imbuir armas e armaduras com magia.' },
  stealth: { name: 'Furtividade', icon: '👁', color: '#6080a0', desc: 'Agachado (Shift), passar despercebido.' },
  building: { name: 'Construção', icon: '🏠', color: '#c0a060', desc: 'Sobe ao construir. Melhora o lar.' },
  survival: { name: 'Sobrevivência', icon: '🌲', color: '#70a050', desc: 'Lenhar, colher, caçar e cozinhar.' },
};
export const PERKS = {
  blade: [['blade1', 'Golpe Firme', 20, '+20% de dano corpo a corpo'], ['blade2', 'Olho do Carrasco', 40, '+10% de chance de crítico'], ['blade3', 'Fúria do Guerreiro', 70, 'Ataques poderosos custam 50% menos vigor e +25% de dano']],
  archery: [['arch1', 'Olho de Águia', 20, '+20% de dano com arco'], ['arch2', 'Tensão Rápida', 40, 'Puxa o arco 35% mais rápido'], ['arch3', 'Flecha Perfurante', 70, '+30% de chance de crítico com flechas']],
  block: [['block1', 'Muralha', 20, 'Bloqueio absorve 75% do dano'], ['block2', 'Contragolpe', 40, 'Bloquear empurra o atacante'], ['block3', 'Égide Arcana', 70, 'Bloqueio também reduz dano mágico e de projéteis']],
  armor: [['armor1', 'Couro Curtido', 20, '+20% de proteção da armadura'], ['armor2', 'Juggernaut', 40, '+30% de proteção da armadura'], ['armor3', 'Inabalável', 70, '-50% de empurrão e -10% de dano recebido']],
  destruction: [['dest1', 'Chamas Intensas', 20, '+25% de dano de magias'], ['dest2', 'Eficiência Arcana', 40, 'Magias de Destruição custam 25% menos'], ['dest3', 'Impacto', 70, 'Projéteis mágicos explodem em área']],
  restoration: [['rest1', 'Curandeiro', 20, '+30% de cura'], ['rest2', 'Respiração Arcana', 40, '+50% de regeneração de magia'], ['rest3', 'Égide da Vida', 70, 'Ao cair abaixo de 10% de vida, cura 50% (1x a cada 2 min)']],
  conjuration: [['conj1', 'Elo Espiritual', 20, 'Invocações duram o dobro'], ['conj2', 'Lobo Alfa', 40, 'Invocações são 50% mais fortes'], ['conj3', 'Matilha', 70, 'Invoca dois lobos de uma vez']],
  alteration: [['alt1', 'Lâmpada Eterna', 20, 'Luz Mágica dura 3x mais'], ['alt2', 'Pele de Pedra', 40, '+40 de proteção permanente'], ['alt3', 'Mente Expandida', 70, '+50 de Magia máxima']],
  mining: [['mine1', 'Prospector', 20, '25% de chance de minério duplo'], ['mine2', 'Braço Forte', 40, '+30% de velocidade de mineração'], ['mine3', 'Veio Oculto', 70, '3% de chance de achar Cristal de Alma em pedra']],
  smithing: [['smith1', 'Forja de Aço', 20, 'Permite forjar equipamentos de Aço'], ['smith2', 'Forja de Oricalco', 45, 'Permite forjar equipamentos de Oricalco'], ['smith3', 'Forja Dracônica', 75, 'Permite forjar equipamentos de Osso de Dragão']],
  alchemy: [['alch1', 'Herbalista', 20, 'Poções 25% mais fortes'], ['alch2', 'Concentração', 40, 'Efeitos de poção duram +50%'], ['alch3', 'Mestre Alquimista', 70, '30% de chance de poção extra']],
  enchanting: [['ench1', 'Mente Arcana', 20, 'Encantamentos 25% mais fortes'], ['ench2', 'Alma Faminta', 40, 'Inimigos deixam cristais de alma com mais frequência'], ['ench3', 'Duplo Encanto', 60, 'Permite até 2 encantamentos extras por item']],
  stealth: [['stealth1', 'Passos Leves', 20, 'Detecção 25% menor'], ['stealth2', 'Ataque Furtivo', 40, 'Ataques furtivos causam x3 (em vez de x2)'], ['stealth3', 'Sombra', 70, 'Detecção 50% menor']],
  building: [['build1', 'Arquiteto', 20, '+1 de alcance para colocar/quebrar blocos'], ['build2', 'Lar Doce Lar', 40, 'Bônus de conforto do lar 50% maiores'], ['build3', 'Mestre de Obras', 70, '20% de chance de não gastar o bloco ao construir']],
  survival: [['surv1', 'Lenhador', 20, 'Corta madeira 40% mais rápido'], ['surv2', 'Caçador', 40, 'Caça rende o dobro de couro e carne'], ['surv3', 'Cozinheiro', 70, 'Comida cura o dobro']],
};
export const PERK_INFO = {};
for (const [sk, list] of Object.entries(PERKS)) for (const [id, name, req, desc] of list) PERK_INFO[id] = { id, name, req, desc, skill: sk };

// Fórmulas inspiradas na referência (UESP): XP de habilidade = mult * nível^1.95 + offset;
// XP do personagem ganho = novo nível da habilidade; custo do nível = (nível + 3) * 25.
export const skillNeed = (L) => 0.12 * Math.pow(L, 1.95) + 8;
export const charNeed = (L) => (L + 3) * 25;

export function newRPG() {
  const skills = {}; for (const k of Object.keys(SKILLS)) skills[k] = { lvl: 15, xp: 0 };
  return { level: 1, xp: 0, skills, perks: [], perkPoints: 0, pending: 0, attr: { hp: 0, mp: 0, sp: 0 }, spells: ['flames', 'heal'], spellIdx: 0, powers: [], roarLvl: 0 };
}

export function hasPerk(p, id) { return p.rpg.perks.includes(id); }
export function skillLvl(p, s) { return p.rpg.skills[s].lvl; }

export function addXP(p, skill, amount) {
  if (!amount || amount <= 0) return;
  const S = p.rpg.skills[skill]; if (!S || S.lvl >= 100) return;
  let mult = 1 + buffSum(p, 'xp');
  amount *= mult;
  S.xp += amount;
  while (S.xp >= skillNeed(S.lvl) && S.lvl < 100) {
    S.xp -= skillNeed(S.lvl); S.lvl++;
    G.ui?.skillUp(skill, S.lvl);
    G.audio?.play('skill');
    p.rpg.xp += S.lvl;
    Events.emit('skillUp', skill, S.lvl);
    while (p.rpg.xp >= charNeed(p.rpg.level)) {
      p.rpg.xp -= charNeed(p.rpg.level); p.rpg.level++; p.rpg.pending++; p.rpg.perkPoints++;
      G.ui?.levelUp(p.rpg.level); G.audio?.play('levelup');
      Events.emit('levelUp', p.rpg.level);
    }
  }
}
export function buyPerk(p, id) {
  const info = PERK_INFO[id]; if (!info || hasPerk(p, id) || p.rpg.perkPoints <= 0) return false;
  if (p.rpg.skills[info.skill].lvl < info.req) return false;
  const list = PERKS[info.skill]; const i = list.findIndex((x) => x[0] === id);
  if (i > 0 && !hasPerk(p, list[i - 1][0])) return false;
  p.rpg.perks.push(id); p.rpg.perkPoints--; G.audio?.play('perk');
  return true;
}
export function chooseAttribute(p, a) { if (p.rpg.pending <= 0) return; p.rpg.attr[a] += 10; p.rpg.pending--; if (a === 'hp') p.hp += 10; if (a === 'mp') p.mp += 10; if (a === 'sp') p.sp += 10; }

// ---------- buffs ----------
export function addBuff(p, b) {
  const old = p.buffs.find((x) => x.id === b.id);
  if (old) Object.assign(old, b); else p.buffs.push(Object.assign({}, b));
}
export function removeBuff(p, id) { p.buffs = p.buffs.filter((b) => b.id !== id); }
export function hasBuff(p, id) { return p.buffs.some((b) => b.id === id); }
export function buffSum(p, key) { let s = 0; for (const b of p.buffs) if (b.mods && b.mods[key]) s += b.mods[key]; return s; }
export function tickBuffs(p, dt) {
  for (const b of p.buffs) if (b.t !== undefined && b.t !== Infinity) b.t -= dt;
  const before = p.buffs.length; p.buffs = p.buffs.filter((b) => b.t === undefined || b.t > 0);
  if (before !== p.buffs.length) G.ui?.refreshBuffs();
}

// ---------- Lar: construções funcionais ----------
export const FUNC_BLOCKS = ['crafting_table', 'smelter', 'forge', 'anvil', 'enchanter', 'alchemy', 'bed', 'chest', 'shrine', 'dummy', 'target', 'campfire', 'bookshelf'];
export function scanHome(world, px, py, pz, radius = 7) {
  const counts = {}; let total = 0;
  const fx = Math.floor(px), fy = Math.floor(py), fz = Math.floor(pz);
  for (let x = fx - radius; x <= fx + radius; x++) for (let z = fz - radius; z <= fz + radius; z++) for (let y = fy - 3; y <= fy + 5; y++) {
    const id = world.getBlock(x, y, z); if (id <= 0) continue; const d = BLOCKS[id];
    if (!d.func) continue;
    if (!world.isPlayerPlaced(x, y, z)) continue;
    counts[d.key] = (counts[d.key] || 0) + 1; total++;
  }
  let distinct = 0; for (const k of FUNC_BLOCKS) if (k !== 'bookshelf' && counts[k]) distinct++;
  const shelves = counts.bookshelf || 0;
  const indoors = isIndoors(world, px, py, pz);
  const comfort = total ? distinct + Math.min(3, Math.floor(shelves / 3)) + (indoors ? 2 : 0) : 0;
  return { comfort, counts, indoors, shelves };
}
export function isIndoors(world, px, py, pz) {
  const x = Math.floor(px), y = Math.floor(py + 1), z = Math.floor(pz);
  let roof = false; for (let k = 1; k < 10; k++) { const b = world.getBlock(x, y + k, z); if (b > 0 && BLOCKS[b].solid) { roof = true; break; } }
  if (!roof) return false;
  let walls = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 1; k < 8; k++) { const b = world.getBlock(x + dx * k, y, z + dz * k); if (b > 0 && BLOCKS[b].solid) { walls++; break; } }
  return walls >= 3;
}
export function countNear(world, px, py, pz, key, r = 6) {
  const id = B[key]; let n = 0;
  for (let x = Math.floor(px) - r; x <= px + r; x++) for (let z = Math.floor(pz) - r; z <= pz + r; z++) for (let y = Math.floor(py) - 2; y <= py + 3; y++) if (world.getBlock(x, y, z) === id) n++;
  return n;
}

// ---------- Missões ----------
const LOGS = ['log_oak', 'log_pine', 'log_birch'];
const IRON_GEAR = ['sword_iron', 'dagger_iron', 'greatsword_iron', 'hammer_iron', 'pick_iron', 'axe_iron', 'helmet_iron', 'chest_iron', 'legs_iron', 'boots_iron'];
export const QUESTS = {
  mq1: { title: 'Primeiros Passos', giver: 'elder', desc: 'O Ancião Hrodmar pediu que você prove seu valor reunindo madeira e construindo uma bancada de trabalho.', obj: [{ t: 'have', k: LOGS, n: 6, text: 'Obter troncos' }, { t: 'craft', k: ['crafting_table'], n: 1, text: 'Fabricar uma Bancada de Trabalho' }], reward: { gold: 25, items: [['torch', 8], ['apple', 4]] }, next: 'mq2' },
  mq2: { title: 'Ferramentas do Ofício', giver: 'elder', desc: 'Toda jornada começa com boas ferramentas. Faça uma picareta de pedra e traga minério de ferro das profundezas.', obj: [{ t: 'craft', k: ['pick_stone'], n: 1, text: 'Fabricar uma Picareta de Pedra' }, { t: 'mine', k: ['iron_ore'], n: 4, text: 'Minerar Minério de Ferro' }], reward: { gold: 40, gear: ['sword_iron', 0.6] }, next: 'mq3' },
  mq3: { title: 'Lar, Doce Lar', giver: 'elder', desc: 'Um aventureiro precisa de um refúgio. Construa um lar com cama, bancada, fundição e baú. Quanto mais funções, maior o conforto (veja no canto da tela).', obj: [{ t: 'comfort', n: 5, text: 'Conforto do lar' }], reward: { gold: 60, items: [['pot_heal', 2], ['tome_magelight', 1]] }, next: 'mq4' },
  mq4: { title: 'Fogo e Aço', giver: 'smith', desc: 'A ferreira Sigrun quer ver se você tem mãos de artesão. Construa uma forja e forje algo de ferro nela.', obj: [{ t: 'craft', k: ['forge'], n: 1, text: 'Construir uma Forja' }, { t: 'craft', k: IRON_GEAR, n: 1, text: 'Forjar equipamento de ferro' }], reward: { gold: 80, items: [['tome_firebolt', 1], ['iron_ingot', 4]] }, next: 'mq5' },
  mq5: { title: 'Uivos na Escuridão', giver: 'elder', desc: 'Lobos atacam os rebanhos à noite. Cace-os.', obj: [{ t: 'kill', k: ['wolf'], n: 5, text: 'Matar lobos' }], reward: { gold: 90, items: [['bow_wood', 1], ['arrow', 24]] }, next: 'mq6' },
  mq6: { title: 'O Túmulo Esquecido', giver: 'elder', desc: 'Os mortos se agitam num túmulo ancestral. Desça até o fundo e derrote o Senhor dos Draugr. Dizem que um Monólito Rúnico guarda uma Palavra de Poder.', obj: [{ t: 'clear', n: 1, text: 'Derrotar o Senhor dos Draugr' }], reward: { gold: 200, items: [['tome_icespike', 1]], gear: ['greatsword_steel', 0.9] }, next: 'mq7' },
  mq7: { title: 'O Gigante das Neves', giver: 'elder', desc: 'Um Troll Ancestral aterroriza as terras geladas. Encontre-o (marcado na bússola) e acabe com ele.', obj: [{ t: 'boss', k: ['troll_king'], n: 1, text: 'Derrotar o Troll Ancestral' }], reward: { gold: 260, gear: ['chest_steel', 1.05], items: [['tome_wolf', 1]] }, next: 'mq8' },
  mq8: { title: 'Asas de Cinza', giver: 'elder', desc: 'Um dragão foi visto cruzando os céus. Esteja ao ar livre e prepare-se: ele virá até você.', obj: [{ t: 'boss', k: ['dragon'], n: 1, text: 'Abater o Dragão' }], reward: { gold: 500, items: [['tome_fireball', 1], ['dragon_bone', 2]], gear: ['sword_steel', 1.4] }, next: null },
  sq_herbs: { title: 'Ervas do Campo', giver: 'alchemist', desc: 'A alquimista Ylva precisa de ingredientes frescos.', obj: [{ t: 'have', k: ['flower_red'], n: 4, take: true, text: 'Rosa-de-Sangue' }, { t: 'have', k: ['mush_brown'], n: 3, take: true, text: 'Cogumelo Pardo' }], reward: { gold: 40, items: [['pot_heal', 2], ['tome_fastheal', 1], ['bottle', 4]] } },
  sq_venom: { title: 'Presas Venenosas', giver: 'alchemist', desc: 'Aranhas gigantes infestam cavernas e pântanos. Traga o veneno delas.', obj: [{ t: 'kill', k: ['spider'], n: 4, text: 'Matar aranhas gigantes' }, { t: 'have', k: ['venom'], n: 2, take: true, text: 'Veneno de Aranha' }], reward: { gold: 120, items: [['tome_ward', 1], ['pot_magicka', 2]] } },
  sq_ore: { title: 'Minério para a Forja', giver: 'smith', desc: 'Sigrun está sem estoque. Traga lingotes de ferro.', obj: [{ t: 'have', k: ['iron_ingot'], n: 5, take: true, text: 'Lingotes de Ferro' }], reward: { gold: 70, items: [['anvil', 1], ['steel_ingot', 2]] } },
  sq_bandits: { title: 'Estrada Perigosa', giver: 'smith', desc: 'Bandidos atacam viajantes nas planícies e tundras.', obj: [{ t: 'kill', k: ['bandit', 'bandit_mage'], n: 4, text: 'Derrotar bandidos' }], reward: { gold: 150, gear: ['sword_steel', 0.85] } },
};
export const GIVERS = {
  elder: { name: 'Ancião Hrodmar', quests: ['mq1', 'mq2', 'mq3', 'mq5', 'mq6', 'mq7', 'mq8'], hello: 'Bem-vindo a Hearthvale, viajante. Os ventos do norte trazem presságios sombrios...' },
  smith: { name: 'Ferreira Sigrun', quests: ['mq4', 'sq_ore', 'sq_bandits'], hello: 'Precisa de aço? Ou veio suar na forja comigo?', shop: true },
  alchemist: { name: 'Alquimista Ylva', quests: ['sq_herbs', 'sq_venom'], hello: 'As ervas sussurram segredos a quem sabe ouvir.', shop: true },
};

export class QuestLog {
  constructor(data) {
    this.active = data?.active || [];
    this.done = new Set(data?.done || []);
    this.tracked = data?.tracked || null;
    this.bounty = data?.bounty || 0;
    if (!data) this.start('mq1', true);
  }
  serialize() { return { active: this.active, done: [...this.done], tracked: this.tracked, bounty: this.bounty }; }
  def(id) { return QUESTS[id] || (this.active.find((q) => q.id === id) || {}).def; }
  isActive(id) { return this.active.some((q) => q.id === id); }
  available(role) {
    const g = GIVERS[role]; if (!g) return [];
    return g.quests.filter((id) => !this.done.has(id) && !this.isActive(id) && this.prereqOK(id));
  }
  prereqOK(id) {
    const chain = ['mq1', 'mq2', 'mq3', 'mq4', 'mq5', 'mq6', 'mq7', 'mq8'];
    const i = chain.indexOf(id); if (i > 0) return this.done.has(chain[i - 1]);
    if (id === 'sq_venom') return this.done.has('sq_herbs');
    if (id === 'sq_bandits') return this.done.has('sq_ore');
    return true;
  }
  start(id, silent) {
    const d = QUESTS[id]; if (!d || this.isActive(id)) return;
    const q = { id, prog: d.obj.map(() => 0), target: null, spawned: false };
    this.active.push(q); this.tracked = id;
    if (d.obj.some((o) => o.t === 'clear')) {
      const p = G.player.pos; let best = null, bd = 1e9;
      for (const dg of G.world.gen.dungeonsAround(p.x, p.z, 3)) { if (G.state.cleared.includes(dg.id)) continue; const dd = Math.hypot(dg.entrance.x - p.x, dg.entrance.z - p.z); if (dd < bd) { bd = dd; best = dg; } }
      if (best) q.target = { x: best.entrance.x, y: best.entrance.y, z: best.entrance.z, label: best.name, dungeon: best.id };
    }
    if (d.obj.some((o) => o.t === 'boss' && o.k.includes('troll_king'))) q.target = this.findBiome([BI.PEAKS, BI.TUNDRA], 'Covil do Troll Ancestral');
    if (!silent) { G.ui?.banner('Missão iniciada', d.title); G.audio?.play('quest'); }
    this.check();
  }
  findBiome(list, label) {
    const p = G.player.pos; const gen = G.world.gen;
    for (let r = 120; r < 1600; r += 48) for (let a = 0; a < Math.PI * 2; a += 0.25) {
      const x = Math.round(p.x + Math.cos(a) * r), z = Math.round(p.z + Math.sin(a) * r);
      const s = gen.surface(x, z); if (list.includes(s.biome) && s.h > 50) return { x, y: s.h + 1, z, label };
    }
    return { x: Math.round(p.x + 300), y: 80, z: Math.round(p.z), label };
  }
  event(type, key, n = 1) {
    let changed = false;
    for (const q of this.active) {
      const d = this.def(q.id);
      d.obj.forEach((o, i) => {
        if (o.t !== type) return;
        if (o.k && !o.k.includes(key)) return;
        if (type === 'clear' && q.target && q.target.dungeon && q.target.dungeon !== key) return;
        if (q.prog[i] < o.n) { q.prog[i] = Math.min(o.n, q.prog[i] + n); changed = true; }
      });
    }
    if (changed) { this.check(); G.ui?.refreshQuests(); }
  }
  check() {
    const p = G.player; if (!p) return;
    for (const q of this.active) {
      const d = this.def(q.id);
      d.obj.forEach((o, i) => {
        if (o.t === 'have') { let c = 0; for (const k of o.k) c += p.countItem(I[k]); q.prog[i] = Math.min(o.n, c); }
        if (o.t === 'comfort') q.prog[i] = Math.max(q.prog[i], Math.min(o.n, p.home ? p.home.comfort : 0));
      });
      const ready = d.obj.every((o, i) => q.prog[i] >= o.n);
      if (ready && !q.ready) { q.ready = true; G.ui?.banner('Objetivos concluídos', `${d.title} — fale com ${GIVERS[d.giver]?.name || 'o contratante'}`); G.audio?.play('quest'); }
      if (!ready) q.ready = false;
    }
  }
  turnIn(id) {
    const q = this.active.find((x) => x.id === id); if (!q || !q.ready) return false;
    const d = this.def(id); const p = G.player;
    d.obj.forEach((o) => { if (o.t === 'have' && o.take) { let left = o.n; for (const k of o.k) left -= p.removeItem(I[k], left); } });
    const r = d.reward; p.gold += r.gold || 0;
    for (const [k, n] of r.items || []) p.giveItem(makeStack(k, n));
    if (r.gear) p.giveItem(rollGear(r.gear[0], Math.random, r.gear[1], r.gear[1] > 1 ? 3 : 1));
    this.active = this.active.filter((x) => x !== q); this.done.add(id);
    if (d.bounty) this.bounty++;
    G.ui?.banner('Missão concluída', `${d.title}  +${r.gold || 0} ouro`); G.audio?.play('questdone');
    if (this.tracked === id) this.tracked = this.active[0]?.id || null;
    Events.emit('questDone', id);
    return true;
  }
  // Contratos repetíveis (radiantes)
  makeBounty() {
    const lvl = G.player.rpg.level; const r = Math.random();
    const id = 'bounty_' + Date.now();
    let obj, title, desc;
    if (r < 0.35) { const kinds = [['wolf', 'lobos'], ['draugr', 'draugr'], ['spider', 'aranhas gigantes'], ['bandit', 'bandidos'], ['skeleton', 'esqueletos'], ['troll', 'trolls']]; const [k, n] = kinds[Math.floor(Math.random() * kinds.length)]; const c = 3 + Math.floor(Math.random() * 4); obj = [{ t: 'kill', k: [k], n: c, text: `Matar ${n}` }]; title = `Contrato: caça a ${n}`; desc = `A vila paga bem por quem elimina ${n}.`; }
    else if (r < 0.65) { const items = [['iron_ingot', 'Lingotes de Ferro', 6], ['leather', 'Couro', 6], ['coal', 'Carvão', 16], ['silver_ingot', 'Lingotes de Prata', 3], ['venison_cooked', 'Bifes de Alce', 5], ['soul_gem', 'Cristais de Alma', 2]]; const [k, n, c] = items[Math.floor(Math.random() * items.length)]; obj = [{ t: 'have', k: [k], n: c, take: true, text: n }]; title = `Contrato: suprimentos`; desc = `Hearthvale precisa de ${n}.`; }
    else { obj = [{ t: 'clear', n: 1, text: 'Limpar um túmulo' }]; title = 'Contrato: o túmulo inquieto'; desc = 'Outro túmulo despertou. Derrote seu senhor.'; }
    const def = { title, giver: 'elder', desc, obj, reward: { gold: 60 + lvl * 15, gear: [['sword_steel', 'chest_iron', 'bow_steel', 'helmet_steel', 'hammer_iron', 'dagger_steel'][Math.floor(Math.random() * 6)], 0.4 + lvl * 0.04] }, bounty: true };
    QUESTS[id] = def; this.start(id);
    const q = this.active.find((x) => x.id === id); q.def = def;
    return id;
  }
  trackedTarget() {
    const q = this.active.find((x) => x.id === this.tracked); if (!q) return null;
    if (q.ready) { const d = this.def(q.id); const npc = G.entities?.npcPos(d.giver); if (npc) return { x: npc.x, y: npc.y, z: npc.z, label: GIVERS[d.giver].name }; }
    return q.target;
  }
}
export { SPELLS, ITEMS };
