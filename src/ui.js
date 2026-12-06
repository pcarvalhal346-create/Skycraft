// Interface: HUD, inventário (estilo sandbox), estações de trabalho, habilidades, diário, mapa, diálogos e menus.
import { G, Events } from './game.js';
import { ITEMS, I, RARITY, ENCH, SPELLS, MATS, makeStack, canStack, maxStack, stackName, rarityColor, iconURL, gearDamage, gearArmor, rollGear, itemValue, isGear } from './items.js';
import { BLOCKS } from './blocks.js';
import { matchGrid, STATION, STATION_NAMES, ingredientIds, ingredientName } from './crafting.js';
import { SKILLS, PERKS, PERK_INFO, skillNeed, charNeed, addXP, buyPerk, chooseAttribute, hasPerk, skillLvl, QUESTS, GIVERS, buffSum } from './rpg.js';
import { BIOMES } from './worldgen.js';
import { MOBS } from './entities.js';
import { mulberry32, hashInt, clamp } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fmt = (n) => (Math.round(n * 10) / 10).toString();

export class UI {
  constructor() {
    this.root = $('#ui'); this.cursor = null; this.screen = null; this.craftGrid = null; this.gridW = 2; this.chestKey = null; this.target = null; this.targetT = 0;
    this.notifs = $('#notifs'); this.bannerQ = []; this.bannerT = 0; this.mapZoom = 2;
    this.buildHUD();
    document.addEventListener('mousemove', (e) => { const c = $('#cursorItem'); c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; const t = $('#tooltip'); t.style.left = Math.min(e.clientX + 16, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.min(e.clientY + 12, innerHeight - t.offsetHeight - 8) + 'px'; });
    Events.on('mapChanged', () => { if (this.screen === 'map') this.drawMap(); });
  }
  // ================= HUD =================
  buildHUD() {
    const h = $('#hud');
    h.innerHTML = `
      <div id="compass"><div id="compassStrip"></div><div id="compassMarks"></div><div class="compassTick"></div></div>
      <div id="targetBar" class="hidden"><div class="tname"></div><div class="bar"><div class="fill"></div></div></div>
      <div id="crosshair">+</div>
      <div id="breakBar" class="hidden"><div></div></div>
      <div id="hotbarWrap">
        <div id="levelLine"><span id="lvlNum">1</span><div id="xpBar"><div></div></div></div>
        <div id="hotbar"></div>
        <div id="bars"><div class="bar mp"><div></div><span></span></div><div class="bar hp"><div></div><span></span></div><div class="bar sp"><div></div><span></span></div></div>
        <div id="air"></div>
      </div>
      <div id="spellBox"><div class="sicon"></div><div class="sname"></div><div class="power"></div></div>
      <div id="infoBox"><div id="timeTxt"></div><div id="biomeTxt"></div><div id="goldTxt"></div><div id="homeTxt"></div></div>
      <div id="buffs"></div>
      <div id="questTrack"></div>
      <div id="levelHint" class="hidden">★ Pontos disponíveis — pressione K</div>
      <div id="debug" class="hidden"></div>`;
    const hb = $('#hotbar'); for (let i = 0; i < 9; i++) { const s = el('div', 'slot'); s.dataset.i = i; hb.appendChild(s); }
    const strip = $('#compassStrip'); const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
    this.compassLetters = dirs.map((d, i) => { const e = el('span', 'cdir' + (d.length === 1 ? ' main' : ''), d); e.dataset.a = (i * Math.PI) / 4; strip.appendChild(e); return e; });
    this.compassMarks = $('#compassMarks');
  }
  refreshHotbar() {
    const p = G.player; const slots = document.querySelectorAll('#hotbar .slot');
    slots.forEach((s, i) => { this.renderSlot(s, p.inv[i]); s.classList.toggle('sel', i === p.sel); });
    const h = p.held(); const n = $('#heldName'); if (h) { n.textContent = stackName(h); n.style.color = rarityColor(h); n.classList.remove('fade'); void n.offsetWidth; n.classList.add('fade'); }
  }
  refreshInv() { this.refreshHotbar(); if (this.screen && this.renderScreen) this.renderScreen(); }
  renderSlot(s, st, opts = {}) {
    if (!st) { s.innerHTML = opts.ph ? `<div class="ph">${opts.ph}</div>` : ''; s.style.borderColor = ''; return; }
    const d = ITEMS[st.id];
    let html = `<img src="${iconURL(st.id)}" draggable="false">`;
    if (st.count > 1) html += `<b>${st.count}</b>`;
    if (st.data && st.data.d !== undefined && st.data.d < d.dur) html += `<i class="dur"><i style="width:${clamp(st.data.d / d.dur, 0, 1) * 100}%;background:hsl(${clamp(st.data.d / d.dur, 0, 1) * 120},80%,45%)"></i></i>`;
    s.innerHTML = html; s.style.borderColor = st.data && st.data.r ? RARITY[st.data.r].color : '';
  }
  refreshSpell() {
    const p = G.player; const S = SPELLS[p.rpg.spells[p.rpg.spellIdx]];
    $('#spellBox .sicon').style.background = S.color; $('#spellBox .sname').textContent = `${S.name} (F) · R troca`;
    $('#spellBox .power').textContent = p.rpg.powers.includes('roar') ? `Rugido Ancestral ${p.rpg.roarLvl} (G)${p.roarCD > 0 ? ' — ' + Math.ceil(p.roarCD) + 's' : ''}` : '';
  }
  refreshBuffs() {
    const b = $('#buffs'); b.innerHTML = '';
    for (const x of G.player.buffs) { const e = el('div', 'buff', `${x.name}${x.t !== undefined && x.t !== Infinity ? ` <small>${Math.ceil(x.t / 60)}m</small>` : ''}`); e.style.borderColor = x.color || '#aaa'; b.appendChild(e); }
  }
  setBiome(b) { $('#biomeTxt').textContent = BIOMES[b]?.name || ''; }
  refreshQuests() {
    const q = G.quests; const qt = $('#questTrack'); const a = q.active.find((x) => x.id === q.tracked);
    if (!a) { qt.innerHTML = ''; return; }
    const d = q.def(a.id);
    qt.innerHTML = `<div class="qtitle">◆ ${d.title}</div>` + (a.ready ? `<div class="qobj done">Retorne a ${GIVERS[d.giver]?.name}</div>` : d.obj.map((o, i) => `<div class="qobj ${a.prog[i] >= o.n ? 'done' : ''}">${o.text}${o.n > 1 ? ` ${a.prog[i]}/${o.n}` : ''}</div>`).join(''));
  }
  updateHUD(dt) {
    const p = G.player;
    const bar = (sel, v, m) => { const b = $(sel); b.firstElementChild.style.width = clamp(v / m, 0, 1) * 100 + '%'; b.lastElementChild.textContent = `${Math.ceil(v)}/${Math.round(m)}`; };
    bar('#bars .hp', p.hp, p.maxHp); bar('#bars .mp', p.mp, p.maxMp); bar('#bars .sp', p.sp, p.maxSp);
    $('#lvlNum').textContent = p.rpg.level; $('#xpBar div').style.width = (p.rpg.xp / charNeed(p.rpg.level)) * 100 + '%';
    $('#levelHint').classList.toggle('hidden', !(p.rpg.pending > 0 || p.rpg.perkPoints > 0));
    $('#air').innerHTML = p.underwater || p.air < 15 ? '◯'.repeat(Math.max(0, Math.ceil(p.air / 1.5))) : '';
    const hrs = ((G.time * 24 + 6) % 24); $('#timeTxt').textContent = `Dia ${G.day} — ${String(Math.floor(hrs)).padStart(2, '0')}:${String(Math.floor((hrs % 1) * 60)).padStart(2, '0')}`;
    $('#goldTxt').textContent = `⛁ ${p.gold} ouro`;
    $('#homeTxt').textContent = p.home && p.home.comfort ? `🏠 Conforto do lar: ${p.home.comfort}${p.home.indoors ? ' (abrigado)' : ''}` : '';
    // bússola
    const head = -p.yaw; const W = 640;
    const pos = (a) => { let r = a - head; while (r > Math.PI) r -= Math.PI * 2; while (r < -Math.PI) r += Math.PI * 2; return r; };
    for (const e of this.compassLetters) { const r = pos(+e.dataset.a); e.style.display = Math.abs(r) < Math.PI / 2 ? '' : 'none'; e.style.left = W / 2 + (r / (Math.PI / 2)) * (W / 2) + 'px'; }
    const marks = [];
    const addMark = (x, z, cls, title) => { const a = Math.atan2(x - p.pos.x, -(z - p.pos.z)); const r = pos(a); if (Math.abs(r) < Math.PI / 2) marks.push(`<span class="cm ${cls}" style="left:${W / 2 + (r / (Math.PI / 2)) * (W / 2)}px" title="${title}"></span>`); };
    const t = G.quests.trackedTarget(); if (t) addMark(t.x, t.z, 'quest', t.label);
    for (const id of G.state.discovered) { const [rx, rz] = id.split(',').map(Number); const d = G.world.gen.dungeonAt(rx, rz); if (d && Math.hypot(d.entrance.x - p.pos.x, d.entrance.z - p.pos.z) < 400) addMark(d.entrance.x, d.entrance.z, G.state.cleared.includes(id) ? 'dung cleared' : 'dung', d.name); }
    if (Math.hypot(p.pos.x, p.pos.z) > 30) addMark(0, 0, 'town', 'Hearthvale');
    for (const m of G.entities.mobs) if (m.alive && m.def.hostile && m.aware && !m.sleeping && m.pos.distanceTo(p.pos) < 40) addMark(m.pos.x, m.pos.z, 'enemy', m.def.name);
    this.compassMarks.innerHTML = marks.join('');
    // barra de alvo
    this.targetT -= dt;
    const boss = G.entities.mobs.find((m) => m.def.boss && m.alive && !m.sleeping && m.aware && m.pos.distanceTo(p.pos) < 50);
    const tg = boss || (this.targetT > 0 && this.target && this.target.alive ? this.target : null);
    const tb = $('#targetBar');
    if (tg) { tb.classList.remove('hidden'); tb.classList.toggle('boss', !!tg.def.boss); tb.querySelector('.tname').textContent = `${tg.def.name}${tg.def.boss ? '' : ' · Nv ' + tg.level}`; tb.querySelector('.fill').style.width = clamp(tg.hp / tg.maxHp, 0, 1) * 100 + '%'; }
    else tb.classList.add('hidden');
    // progresso de quebra
    const bb = $('#breakBar'); if (p.mining && p.mining.t > 0.15 && isFinite(p.mining.t)) { bb.classList.remove('hidden'); bb.firstElementChild.style.width = clamp(p.mining.p, 0, 1) * 100 + '%'; } else bb.classList.add('hidden');
    // banners
    this.bannerT -= dt;
    if (this.bannerT <= 0 && this.bannerQ.length) { const [a, b] = this.bannerQ.shift(); const e = $('#banner'); e.innerHTML = `<div class="b1">${a}</div><div class="b2">${b}</div>`; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); this.bannerT = 3.2; }
    if (Math.random() < dt * 2) { this.refreshSpell(); this.refreshBuffs(); }
    if (!$('#debug').classList.contains('hidden')) { const ri = G.renderer.info.render, rm = G.renderer.info.memory; $('#debug').textContent = `XYZ ${p.pos.x.toFixed(1)} ${p.pos.y.toFixed(1)} ${p.pos.z.toFixed(1)}  mobs ${G.entities.mobs.length}  fps ${G.fps | 0}  seed ${G.world.seed}\n${G.world.debugInfo()}\ndraw calls ${ri.calls}  triângulos ${ri.triangles}  geometrias GPU ${rm.geometries}  texturas ${rm.textures}`; }
  }
  showTarget(m) { this.target = m; this.targetT = m ? 5 : 0; }
  notify(text, color = '#e8e0d0') {
    const n = el('div', 'notif', text); n.style.color = color; this.notifs.prepend(n);
    setTimeout(() => n.classList.add('out'), 3800); setTimeout(() => n.remove(), 4500);
    while (this.notifs.children.length > 7) this.notifs.lastChild.remove();
  }
  banner(a, b = '') { this.bannerQ.push([a, b]); }
  skillUp(skill, lvl) { this.notify(`${SKILLS[skill].icon} ${SKILLS[skill].name} aumentou para ${lvl}`, SKILLS[skill].color); }
  levelUp(lvl) { this.banner(`NÍVEL ${lvl}`, 'Pressione K para escolher atributo e talento'); }
  hurtFlash(k) { const f = $('#hurt'); f.style.opacity = 0.25 + k * 0.5; setTimeout(() => (f.style.opacity = 0), 120); }
  showLore(t) { const e = $('#lore'); e.textContent = t; e.classList.add('show'); clearTimeout(this.loreT); this.loreT = setTimeout(() => e.classList.remove('show'), 6000); }
  fadeSleep(cb) { const f = $('#fade'); f.classList.add('on'); G.paused = true; setTimeout(() => { cb(); G.paused = false; f.classList.remove('on'); }, 1600); }
  showDeath(type, lost) {
    G.ui.openScreen('death');
    const msg = { fall: 'Você caiu de muito alto.', fire: 'Você foi consumido pelas chamas.', drown: 'Você se afogou.', poison: 'O veneno foi fatal.', void: 'Você caiu no abismo.' }[type] || 'Você foi derrotado em combate.';
    $('#panel').innerHTML = `<div class="death"><h1>VOCÊ MORREU</h1><p>${msg}</p><p class="dim">Perdeu ${lost} de ouro.</p><button id="respawnBtn">Renascer</button></div>`;
    $('#respawnBtn').onclick = () => { G.player.respawn(); this.closeScreen(); };
  }

  // ================= telas =================
  openScreen(name) {
    this.screen = name; G.paused = name !== 'death' ? true : true;
    $('#panel').innerHTML = ''; $('#panel').className = 'panel ' + name; $('#overlay').classList.remove('hidden');
    document.exitPointerLock?.();
  }
  closeScreen() {
    if (!this.screen) return;
    if (this.screen === 'death' && G.player.dead) return;
    // devolve itens da grade e do cursor
    if (this.craftGrid) { for (const s of this.craftGrid) if (s) this.returnToInv(s); this.craftGrid = null; }
    if (this.cursor) { this.returnToInv(this.cursor); this.cursor = null; this.updateCursor(); }
    if (this.chestKey) { G.audio.play('chest'); this.chestKey = null; }
    this.screen = null; this.renderScreen = null; $('#overlay').classList.add('hidden'); $('#tooltip').classList.add('hidden');
    G.paused = false; G.requestLock();
    this.refreshHotbar();
  }
  returnToInv(s) { if (!G.player.giveItem(s, true)) G.entities.addDrop(s, G.player.pos.x, G.player.pos.y + 1, G.player.pos.z); }
  updateCursor() { const c = $('#cursorItem'); if (this.cursor) { this.renderSlot(c, this.cursor); c.classList.remove('hidden'); } else { c.innerHTML = ''; c.classList.add('hidden'); } }

  // ---------- slots interativos ----------
  slot(arr, idx, opts = {}) {
    const s = el('div', 'slot' + (opts.cls ? ' ' + opts.cls : ''));
    this.renderSlot(s, arr[idx], opts);
    s.onmousedown = (e) => { e.preventDefault(); this.clickSlot(arr, idx, e.button, e.shiftKey, opts); };
    s.oncontextmenu = (e) => e.preventDefault();
    s.onmouseenter = () => this.showTip(arr[idx]); s.onmouseleave = () => $('#tooltip').classList.add('hidden');
    return s;
  }
  accepts(opts, st) { if (!st) return true; if (opts.armor !== undefined) { const d = ITEMS[st.id]; return d.type === 'armor' && d.slot === opts.armor; } return !opts.output; }
  clickSlot(arr, idx, button, shift, opts) {
    const p = G.player; let cur = arr[idx];
    G.audio.play('click');
    if (opts.output) { this.takeOutput(shift); return; }
    if (shift && cur) { this.quickMove(arr, idx, opts); this.afterChange(); return; }
    if (button === 0) {
      if (!this.cursor) { arr[idx] = null; this.cursor = cur; }
      else if (!cur) { if (this.accepts(opts, this.cursor)) { arr[idx] = this.cursor; this.cursor = null; } }
      else if (canStack(cur, this.cursor)) { const ms = maxStack(cur.id); const n = Math.min(ms - cur.count, this.cursor.count); cur.count += n; this.cursor.count -= n; if (this.cursor.count <= 0) this.cursor = null; }
      else if (this.accepts(opts, this.cursor)) { arr[idx] = this.cursor; this.cursor = cur; }
    } else if (button === 2) {
      if (!this.cursor && cur) { const n = Math.ceil(cur.count / 2); this.cursor = { id: cur.id, count: n, data: cur.data }; cur.count -= n; if (cur.count <= 0) arr[idx] = null; }
      else if (this.cursor && this.accepts(opts, this.cursor)) {
        if (!cur) { arr[idx] = { id: this.cursor.id, count: 1, data: this.cursor.data }; this.cursor.count--; }
        else if (canStack(cur, this.cursor) && cur.count < maxStack(cur.id)) { cur.count++; this.cursor.count--; }
        if (this.cursor.count <= 0) this.cursor = null;
      }
    }
    if (this.cursor && !this.cursor.data) delete this.cursor.data;
    this.afterChange();
  }
  quickMove(arr, idx, opts) {
    const p = G.player; const st = arr[idx]; const d = ITEMS[st.id];
    const moveInto = (target, from, to, filter) => {
      for (const pass of [0, 1]) for (let i = from; i < to && st.count > 0; i++) {
        const t = target[i];
        if (pass === 0 && t && canStack(t, st)) { const n = Math.min(maxStack(t.id) - t.count, st.count); t.count += n; st.count -= n; }
        if (pass === 1 && !t && (!filter || filter(i))) { target[i] = { id: st.id, count: st.count, data: st.data }; if (!st.data) delete target[i].data; st.count = 0; }
      }
    };
    if (arr === p.inv) {
      if (this.chestKey) moveInto(this.chestArr, 0, 27);
      else if (d.type === 'armor' && !p.armor[d.slot]) { p.armor[d.slot] = st; arr[idx] = null; return; }
      else if (idx < 9) moveInto(p.inv, 9, 36); else moveInto(p.inv, 0, 9);
    } else moveInto(p.inv, 0, 36);
    if (st.count <= 0) arr[idx] = null;
  }
  afterChange() { this.updateCursor(); if (this.renderScreen) this.renderScreen(); this.refreshHotbar(); G.quests.check(); }
  showTip(st) {
    const t = $('#tooltip'); if (!st) { t.classList.add('hidden'); return; }
    const d = ITEMS[st.id]; const col = rarityColor(st);
    let h = `<div class="tt-name" style="color:${col}">${stackName(st)}</div>`;
    if (st.data) h += `<div class="tt-rar" style="color:${col}">${RARITY[st.data.r].name}${st.data.q ? ` · Aprimorado +${st.data.q}` : ''}</div>`;
    if (d.type === 'weapon' || d.type === 'tool') h += `<div>${d.cls === 'bow' ? 'Dano (puxado)' : 'Dano'}: <b>${fmt(gearDamage(st))}</b> · Velocidade ${d.spd}</div>`;
    if (d.type === 'tool') h += `<div class="dim">Ferramenta nível ${d.tier} — ${MATS[d.mat].n}</div>`;
    if (d.type === 'armor') h += `<div>Proteção: <b>${fmt(gearArmor(st))}</b></div>`;
    if (st.data && st.data.en) for (const e of st.data.en) h += `<div class="tt-ench">✧ ${ENCH[e.t].fmt(e.v)}</div>`;
    if (st.data && st.data.d !== undefined) h += `<div class="dim">Durabilidade ${Math.max(0, Math.round(st.data.d))}/${Math.round(d.dur)}</div>`;
    if (d.type === 'food') h += `<div>Restaura ${d.heal} de vida e ${d.stam} de vigor <span class="dim">(botão direito)</span></div>`;
    if (d.type === 'potion') h += `<div>Efeito: ${d.name.replace('Poção de ', '')} ${d.dur ? `(${d.dur}s)` : ''} <span class="dim">(botão direito)</span></div>`;
    if (d.type === 'tome') h += `<div>${SPELLS[d.spell].desc}</div><div class="dim">Escola: ${SKILLS[SPELLS[d.spell].school]?.name} · Custo ${SPELLS[d.spell].cost}. Botão direito para aprender.</div>`;
    if (d.type === 'block' && BLOCKS[d.block].func) h += `<div class="tt-ench">Construção funcional — melhora o conforto do lar</div>`;
    h += `<div class="dim">Valor: ${itemValue(st)} ouro</div>`;
    t.innerHTML = h; t.classList.remove('hidden');
  }
  invGrid(container) {
    const p = G.player;
    const main = el('div', 'grid9'); for (let i = 9; i < 36; i++) main.appendChild(this.slot(p.inv, i));
    const hot = el('div', 'grid9 hot'); for (let i = 0; i < 9; i++) hot.appendChild(this.slot(p.inv, i));
    container.appendChild(el('div', 'label', 'Inventário')); container.appendChild(main); container.appendChild(hot);
  }

  // ---------- inventário / fabricação ----------
  openInventory() { this.openCrafting(2); }
  openCrafting(w) {
    this.openScreen('inventory'); this.gridW = w; this.craftGrid = new Array(w * w).fill(null);
    this.renderScreen = () => {
      const p = G.player; const P = $('#panel'); P.innerHTML = '';
      const top = el('div', 'invTop');
      const left = el('div', 'charBox');
      if (w === 2) {
        const armor = el('div', 'armorCol'); ['Elmo', 'Couraça', 'Grevas', 'Botas'].forEach((n, i) => armor.appendChild(this.slot(p.armor, i, { armor: i, ph: ['⛑', '👕', '👖', '👢'][i] })));
        left.appendChild(armor);
        const st = el('div', 'stats');
        const hd = p.held();
        st.innerHTML = `<h3>Nível ${p.rpg.level}</h3><div>❤ Vida ${Math.round(p.hp)}/${Math.round(p.maxHp)}</div><div>✦ Magia ${Math.round(p.mp)}/${Math.round(p.maxMp)}</div><div>⚡ Vigor ${Math.round(p.sp)}/${Math.round(p.maxSp)}</div><div>⛨ Proteção ${fmt(p.armorRating())} <span class="dim">(-${Math.round(Math.min(0.8, p.armorRating() / (p.armorRating() + 120)) * 100)}% dano)</span></div><div>⚔ Dano ${fmt(p.meleeDamage())}</div><div>⛁ ${p.gold} ouro</div>`;
        left.appendChild(st);
      } else left.appendChild(el('div', 'stats', '<h3>Bancada de Trabalho</h3><div class="dim">Organize os materiais na grade 3x3.<br>Shift+clique no resultado fabrica tudo.</div>'));
      top.appendChild(left);
      const craft = el('div', 'craftBox'); craft.appendChild(el('div', 'label', 'Fabricação'));
      const g = el('div', 'cgrid'); g.style.gridTemplateColumns = `repeat(${w}, 44px)`;
      for (let i = 0; i < w * w; i++) g.appendChild(this.slot(this.craftGrid, i));
      const r = matchGrid(this.craftGrid, w); this.craftResult = r ? makeStack(r.out[0], r.out[1]) : null;
      const out = this.slot([this.craftResult], 0, { output: true, cls: 'out' });
      const row = el('div', 'crow'); row.appendChild(g); row.appendChild(el('div', 'arrow', '➜')); row.appendChild(out);
      craft.appendChild(row);
      craft.appendChild(this.recipeHints(w));
      top.appendChild(craft); P.appendChild(top);
      this.invGrid(P);
    };
    this.renderScreen();
  }
  recipeHints(w) {
    const box = el('div', 'hints');
    box.innerHTML = '<div class="dim small">Dicas: tronco→tábuas · 2 tábuas (vertical)→gravetos · 2x2 tábuas→bancada · carvão+graveto→tochas' + (w === 3 ? ' · picareta: 3 em cima + 2 gravetos no meio · 8 pedregulhos em anel→fundição · 3 couros+3 tábuas→cama · baú: 8 tábuas em anel · forja: tijolos+carvão+ferro' : '') + '</div>';
    return box;
  }
  takeOutput(shift) {
    const r = matchGrid(this.craftGrid, this.gridW); if (!r) return;
    const doOne = () => {
      const out = makeStack(r.out[0], r.out[1]);
      if (shift) { if (!G.player.giveItem(out, true)) { this.returnToInv(out); return false; } }
      else if (!this.cursor) this.cursor = out;
      else if (canStack(this.cursor, out) && this.cursor.count + out.count <= maxStack(out.id)) this.cursor.count += out.count;
      else return false;
      for (let i = 0; i < this.craftGrid.length; i++) { const s = this.craftGrid[i]; if (s) { s.count--; if (s.count <= 0) this.craftGrid[i] = null; } }
      G.quests.event('craft', ITEMS[out.id].key, 1);
      addXP(G.player, ITEMS[out.id].type === 'block' ? 'building' : 'smithing', ITEMS[out.id].type === 'block' && BLOCKS[ITEMS[out.id].block].func ? 3 : 0.4);
      return true;
    };
    if (shift) { let n = 0; while (n < 64 && matchGrid(this.craftGrid, this.gridW) === r && doOne()) n++; } else doOne();
    G.audio.play('craft'); this.afterChange();
  }

  // ---------- baú ----------
  generateLoot(tier, key) {
    const rng = mulberry32(hashInt(...key.split(',').map(Number), G.world.seed));
    const out = []; const add = (k, a, b) => { const n = a + Math.floor(rng() * (b - a + 1)); if (n > 0) out.push(makeStack(k, n)); };
    const lvl = G.player.rpg.level;
    if (tier === 0) { add('apple', 1, 3); add('torch', 2, 6); if (rng() < 0.5) add('coal', 2, 5); if (rng() < 0.4) add('bread' in I ? 'bread' : 'venison_cooked', 1, 2); if (rng() < 0.3) add('pot_heal', 1, 1); if (rng() < 0.3) add('book', 1, 1); }
    else {
      const pool = [['arrow', 4, 12], ['pot_heal', 1, 2], ['pot_magicka', 1, 2], ['pot_stamina', 1, 1], ['iron_ingot', 1, 3], ['silver_ingot', 1, 2], ['gold_ingot', 1, 1], ['soul_gem', 1, 1], ['bone', 1, 3], ['venison_cooked', 1, 2], ['leather', 1, 3]];
      const n = 2 + Math.floor(rng() * (tier + 2));
      for (let i = 0; i < n; i++) { const [k, a, b] = pool[Math.floor(rng() * pool.length)]; add(k, a, b); }
      if (rng() < [0, 0.35, 0.75, 1][tier]) {
        const mats = ['iron', 'steel', 'ori', 'dragon']; const m = mats[clamp(Math.floor(lvl / 6) + (tier === 3 ? 1 : 0) - (rng() < 0.4 ? 1 : 0), 0, 3)];
        const cls = ['sword', 'dagger', 'greatsword', 'hammer', 'helmet', 'chest', 'legs', 'boots', 'bow', 'pick'][Math.floor(rng() * 10)];
        const k = I[`${cls}_${m}`] !== undefined ? `${cls}_${m}` : `sword_${m}`;
        out.push(rollGear(k, rng, [0, 0.2, 0.45, 0.95][tier], tier === 3 ? 3 : 0));
      }
      if (rng() < [0, 0.08, 0.2, 0.5][tier]) { const t = ['tome_firebolt', 'tome_icespike', 'tome_lightning', 'tome_fastheal', 'tome_ward', 'tome_magelight', 'tome_wolf', 'tome_fireball'][Math.floor(rng() * (tier === 3 ? 8 : 6))]; out.push(makeStack(t, 1)); }
      const gold = Math.floor([0, 10, 30, 100][tier] * (1 + rng()) * (1 + lvl * 0.1)); G.player.gold += gold; this.notify(`+${gold} ouro`, '#f2c62e');
    }
    return out;
  }
  openChest(key) {
    const W = G.world;
    if (!W.chests.has(key)) {
      const arr = new Array(27).fill(null);
      if (W.loot.has(key) && W.loot.get(key) >= 0) { const items = this.generateLoot(W.loot.get(key), key); const rng = mulberry32(hashInt(key.length, 7)); items.forEach((s, i) => { let j = Math.floor(rng() * 27); while (arr[j]) j = (j + 1) % 27; arr[j] = s; }); W.loot.set(key, -1); }
      W.chests.set(key, arr);
    }
    this.chestArr = W.chests.get(key);
    this.openScreen('chest'); this.chestKey = key;
    this.renderScreen = () => {
      const P = $('#panel'); P.innerHTML = '';
      P.appendChild(el('div', 'label', 'Baú'));
      const g = el('div', 'grid9'); for (let i = 0; i < 27; i++) g.appendChild(this.slot(this.chestArr, i)); P.appendChild(g);
      const btn = el('button', 'small', 'Pegar tudo'); btn.onclick = () => { for (let i = 0; i < 27; i++) { const s = this.chestArr[i]; if (s && G.player.giveItem(s, true)) this.chestArr[i] = null; else if (s && s.count <= 0) this.chestArr[i] = null; } this.afterChange(); }; P.appendChild(btn);
      this.invGrid(P);
    };
    this.renderScreen();
  }

  // ---------- estações (lista de receitas) ----------
  have(k) { return ingredientIds(k).reduce((a, id) => a + G.player.countItem(id), 0); }
  takeIng(k, n) { for (const id of ingredientIds(k)) { n -= G.player.removeItem(id, n); if (n <= 0) break; } }
  openStation(name) {
    this.openScreen('station'); this.stationSel = 0;
    this.renderScreen = () => {
      const p = G.player; const P = $('#panel'); P.innerHTML = '';
      P.appendChild(el('h2', '', STATION_NAMES[name]));
      const wrap = el('div', 'stationWrap'); const list = el('div', 'rlist'); const det = el('div', 'rdet');
      const recs = STATION[name];
      recs.forEach((r, i) => {
        const locked = r.perk && !hasPerk(p, r.perk); const can = !locked && r.ins.every(([k, n]) => this.have(k) >= n);
        const row = el('div', 'rrow' + (i === this.stationSel ? ' sel' : '') + (can ? ' can' : '') + (locked ? ' locked' : ''));
        row.innerHTML = `<img src="${iconURL(I[r.out])}"><span>${r.label || ITEMS[I[r.out]].name}${r.n > 1 ? ' x' + r.n : ''}</span>`;
        row.onclick = () => { this.stationSel = i; this.renderScreen(); }; list.appendChild(row);
      });
      const r = recs[this.stationSel];
      if (r) {
        const locked = r.perk && !hasPerk(p, r.perk); const can = !locked && r.ins.every(([k, n]) => this.have(k) >= n);
        const out = makeStack(r.out, r.n); const d = ITEMS[out.id];
        let h = `<div class="rhead"><img src="${iconURL(out.id)}"><div><h3>${r.label || d.name}${r.n > 1 ? ' x' + r.n : ''}</h3>`;
        if (d.type === 'weapon' || d.type === 'tool') h += `<div>Dano base ${fmt(d.dmg)}</div>`;
        if (d.type === 'armor') h += `<div>Proteção base ${fmt(d.armor)}</div>`;
        h += '</div></div><div class="label">Ingredientes</div>';
        for (const [k, n] of r.ins) { const hv = this.have(k); h += `<div class="ing ${hv >= n ? 'ok' : 'no'}">${ingredientName(k)} — ${hv}/${n}</div>`; }
        if (r.perk) h += `<div class="ing ${locked ? 'no' : 'ok'}">Requer talento: ${PERK_INFO[r.perk].name} (Ferraria ${PERK_INFO[r.perk].req})</div>`;
        if (r.gear) h += `<div class="dim small">Chance de qualidade superior aumenta com Ferraria e com o conforto do lar.</div>`;
        det.innerHTML = h;
        const b1 = el('button', '', 'Fabricar'); b1.disabled = !can; b1.onclick = () => this.craftStation(r, 1);
        const b5 = el('button', '', 'x5'); b5.disabled = !can || d.stack === 1; b5.onclick = () => this.craftStation(r, 5);
        const bb = el('div', 'btnrow'); bb.appendChild(b1); bb.appendChild(b5); det.appendChild(bb);
      }
      wrap.appendChild(list); wrap.appendChild(det); P.appendChild(wrap);
      this.invGrid(P);
    };
    this.renderScreen();
  }
  craftStation(r, times) {
    const p = G.player;
    for (let t = 0; t < times; t++) {
      if (r.perk && !hasPerk(p, r.perk)) break;
      if (!r.ins.every(([k, n]) => this.have(k) >= n)) break;
      for (const [k, n] of r.ins) this.takeIng(k, n);
      const comfortMul = 1 + (p.home?.comfort || 0) * 0.05;
      let out;
      if (r.gear) { const luck = skillLvl(p, 'smithing') / 220 + (p.home?.comfort || 0) * 0.012; out = rollGear(r.out, Math.random, luck - 0.25); }
      else out = makeStack(r.out, r.n);
      if (r.skill === 'alchemy' && hasPerk(p, 'alch3') && Math.random() < 0.3) out.count++;
      if (r.skill) addXP(p, r.skill, r.xp * comfortMul);
      if (out.data && out.data.r > 0) this.notify(`Obra-prima! ${stackName(out)} (${RARITY[out.data.r].name})`, RARITY[out.data.r].color);
      G.quests.event('craft', r.out, 1);
      if (!p.giveItem(out, true)) this.returnToInv(out);
    }
    G.audio.play(r.skill === 'smithing' ? 'anvil' : 'craft');
    this.afterChange();
  }

  // ---------- bigorna ----------
  gearList(filter) {
    const p = G.player; const list = [];
    p.inv.forEach((s, i) => { if (s && isGear(s.id) && (!filter || filter(s))) list.push([p.inv, i]); });
    p.armor.forEach((s, i) => { if (s && (!filter || filter(s))) list.push([p.armor, i]); });
    return list;
  }
  temperCost(s) { const m = ITEMS[s.id].mat; return { wood: 'planks_oak', stone: 'cobble', iron: 'iron_ingot', steel: 'steel_ingot', ori: 'ori_ingot', dragon: ITEMS[s.id].type === 'armor' ? 'dragon_scale' : 'dragon_bone', leather: 'leather' }[m]; }
  openAnvil() {
    this.openScreen('station');
    this.renderScreen = () => {
      const p = G.player; const P = $('#panel'); P.innerHTML = '<h2>Bigorna — Aprimoramento</h2>';
      const maxQ = 1 + Math.floor(skillLvl(p, 'smithing') / 20) + ((p.home?.comfort || 0) >= 6 ? 1 : 0);
      P.appendChild(el('div', 'dim', `Qualidade máxima: +${maxQ} (Ferraria/20 + 1${(p.home?.comfort || 0) >= 6 ? ', +1 pelo lar confortável' : ''}). Cada nível dá +10% de dano/proteção e restaura a durabilidade.`));
      const list = el('div', 'glist');
      for (const [arr, i] of this.gearList()) {
        const s = arr[i]; const ck = this.temperCost(s); const can = s.data.q < maxQ && G.player.countItem(I[ck]) >= 1;
        const row = el('div', 'grow'); row.innerHTML = `<img src="${iconURL(s.id)}"><span style="color:${rarityColor(s)}">${stackName(s)}</span><span class="dim">+${s.data.q}/${maxQ} · custa 1 ${ITEMS[I[ck]].name} (${G.player.countItem(I[ck])})</span>`;
        const b = el('button', 'small', 'Aprimorar'); b.disabled = !can;
        b.onclick = () => { G.player.removeItem(I[ck], 1); s.data.q++; s.data.d = ITEMS[s.id].dur; addXP(G.player, 'smithing', 3 + ITEMS[s.id].tier * 1.5); G.audio.play('anvil'); this.renderScreen(); };
        row.appendChild(b); list.appendChild(row);
      }
      if (!list.children.length) list.innerHTML = '<div class="dim">Nenhum equipamento no inventário.</div>';
      P.appendChild(list);
    };
    this.renderScreen();
  }
  // ---------- altar arcano ----------
  openEnchanter(shelves) {
    this.openScreen('station'); this.enSel = null;
    this.renderScreen = () => {
      const p = G.player; const P = $('#panel'); P.innerHTML = '<h2>Altar Arcano — Encantamento</h2>';
      const power = (1 + skillLvl(p, 'enchanting') * 0.012) * (1 + shelves * 0.05) * (hasPerk(p, 'ench1') ? 1.25 : 1);
      P.appendChild(el('div', 'dim', `Estantes próximas: ${shelves}/15 (+${shelves * 5}%) · Poder: x${power.toFixed(2)} · Custo: 1 Cristal de Alma (você tem ${p.countItem(I.soul_gem)})`));
      const wrap = el('div', 'stationWrap'); const list = el('div', 'rlist');
      const gl = this.gearList();
      gl.forEach(([arr, i], k) => { const s = arr[i]; const row = el('div', 'rrow' + (this.enSel === k ? ' sel' : '')); row.innerHTML = `<img src="${iconURL(s.id)}"><span style="color:${rarityColor(s)}">${stackName(s)}</span>`; row.onclick = () => { this.enSel = k; this.renderScreen(); }; list.appendChild(row); });
      const det = el('div', 'rdet');
      if (this.enSel !== null && gl[this.enSel]) {
        const [arr, i] = gl[this.enSel]; const s = arr[i]; const d = ITEMS[s.id];
        const maxE = RARITY[s.data.r].aff + 1 + (hasPerk(p, 'ench3') ? 2 : 0);
        det.innerHTML = `<h3 style="color:${rarityColor(s)}">${stackName(s)}</h3><div class="dim">Encantamentos: ${s.data.en.length}/${maxE}</div>`;
        for (const [k, e] of Object.entries(ENCH)) {
          if (!(d.type === 'armor' ? e.a : d.type === 'tool' ? e.t || e.w : e.w)) continue;
          const v = Math.round(e.base * power * (1 + d.tier * 0.1));
          const row = el('div', 'erow'); row.innerHTML = `<span>${e.name}</span><span class="dim">${e.fmt(v)}</span>`;
          const b = el('button', 'small', 'Encantar'); b.disabled = s.data.en.length >= maxE || p.countItem(I.soul_gem) < 1 || s.data.en.some((x) => x.t === k);
          b.onclick = () => { p.removeItem(I.soul_gem, 1); s.data.en.push({ t: k, v }); addXP(p, 'enchanting', 12 + d.tier * 2); G.audio.play('perk'); G.entities.particles.burst(G.player.eye().add(G.player.dir().multiplyScalar(1.5)), '#c86bff', 30, 2, 0.08, 1, -1); this.renderScreen(); };
          row.appendChild(b); det.appendChild(row);
        }
      } else det.innerHTML = '<div class="dim">Selecione um equipamento.</div>';
      wrap.appendChild(list); wrap.appendChild(det); P.appendChild(wrap);
    };
    this.renderScreen();
  }

  // ---------- habilidades ----------
  openSkills() {
    this.openScreen('skills');
    this.renderScreen = () => {
      const p = G.player; const R = p.rpg; const P = $('#panel'); P.innerHTML = '';
      const head = el('div', 'skHead');
      head.innerHTML = `<h2>Nível ${R.level}</h2><div class="xpline"><div style="width:${(R.xp / charNeed(R.level)) * 100}%"></div></div><div class="dim">${Math.floor(R.xp)}/${charNeed(R.level)} XP · Pontos de talento: <b>${R.perkPoints}</b></div>`;
      if (R.pending > 0) {
        const box = el('div', 'attrChoice', `<div>Subiu de nível! Escolha um atributo (+10) — ${R.pending} pendente(s):</div>`);
        for (const [a, n, c] of [['mp', 'Magia', '#4a7ae0'], ['hp', 'Vida', '#d03030'], ['sp', 'Vigor', '#3aa050']]) { const b = el('button', 'attr', n); b.style.borderColor = c; b.onclick = () => { chooseAttribute(p, a); G.audio.play('perk'); this.renderScreen(); }; box.appendChild(b); }
        head.appendChild(box);
      }
      P.appendChild(head);
      P.appendChild(el('div', 'dim small', 'Sem classes: cada habilidade evolui ao ser usada. Ao subir habilidades, seu personagem ganha XP. Talentos exigem nível mínimo na habilidade.'));
      const grid = el('div', 'skGrid');
      for (const [k, S] of Object.entries(SKILLS)) {
        const s = R.skills[k]; const card = el('div', 'skCard');
        card.innerHTML = `<div class="skTop"><span class="ic" style="color:${S.color}">${S.icon}</span><b>${S.name}</b><span class="lv">${s.lvl}</span></div><div class="skBar"><div style="width:${(s.xp / skillNeed(s.lvl)) * 100}%;background:${S.color}"></div></div><div class="dim small">${S.desc}</div>`;
        const perks = el('div', 'perks');
        for (const [id, name, req, desc] of PERKS[k]) {
          const owned = hasPerk(p, id); const prevOk = PERKS[k].findIndex((x) => x[0] === id) === 0 || hasPerk(p, PERKS[k][PERKS[k].findIndex((x) => x[0] === id) - 1][0]);
          const can = !owned && s.lvl >= req && R.perkPoints > 0 && prevOk;
          const b = el('div', 'perk' + (owned ? ' owned' : can ? ' can' : ''), `${name}<small>${req}</small>`);
          b.title = `${desc} — requer ${S.name} ${req}`;
          b.onclick = () => { if (can && buyPerk(p, id)) { this.notify(`Talento adquirido: ${name}`, '#ffd070'); this.renderScreen(); } };
          perks.appendChild(b);
        }
        card.appendChild(perks); grid.appendChild(card);
      }
      P.appendChild(grid);
      const sp = el('div', 'spells', '<div class="label">Magias conhecidas</div>' + R.spells.map((k) => `<span class="spell" style="border-color:${SPELLS[k].color}">${SPELLS[k].name} <small>${SPELLS[k].cost}</small></span>`).join('') + (R.powers.length ? `<span class="spell" style="border-color:#ffb040">Rugido Ancestral ${R.roarLvl}</span>` : ''));
      P.appendChild(sp);
    };
    this.renderScreen();
  }

  // ---------- diário ----------
  openJournal() {
    this.openScreen('journal');
    this.renderScreen = () => {
      const Q = G.quests; const P = $('#panel'); P.innerHTML = '<h2>Diário de Missões</h2>';
      const wrap = el('div', 'stationWrap'); const list = el('div', 'rlist'); const det = el('div', 'rdet');
      if (!this.jSel || !Q.active.some((q) => q.id === this.jSel)) this.jSel = Q.tracked || Q.active[0]?.id;
      for (const q of Q.active) { const d = Q.def(q.id); const r = el('div', 'rrow' + (q.id === this.jSel ? ' sel' : '') + (q.ready ? ' can' : ''), `${q.id === Q.tracked ? '◆ ' : ''}${d.title}`); r.onclick = () => { this.jSel = q.id; this.renderScreen(); }; list.appendChild(r); }
      if (Q.done.size) list.appendChild(el('div', 'label', 'Concluídas'));
      for (const id of Q.done) if (QUESTS[id]) list.appendChild(el('div', 'rrow done', '✓ ' + QUESTS[id].title));
      const q = Q.active.find((x) => x.id === this.jSel);
      if (q) {
        const d = Q.def(q.id);
        det.innerHTML = `<h3>${d.title}</h3><p>${d.desc}</p><div class="dim">Contratante: ${GIVERS[d.giver]?.name || '—'}</div><div class="label">Objetivos</div>` + d.obj.map((o, i) => `<div class="ing ${q.prog[i] >= o.n ? 'ok' : ''}">${q.prog[i] >= o.n ? '✓' : '○'} ${o.text} ${o.n > 1 ? `(${q.prog[i]}/${o.n})` : ''}</div>`).join('') + (q.ready ? `<div class="ing ok">➜ Retorne a ${GIVERS[d.giver]?.name} para receber a recompensa</div>` : '') + (q.target ? `<div class="dim">Local: ${q.target.label} (marcado na bússola)</div>` : '') + `<div class="label">Recompensa</div><div>${d.reward.gold || 0} ouro${(d.reward.items || []).map(([k, n]) => `, ${ITEMS[I[k]].name}${n > 1 ? ' x' + n : ''}`).join('')}${d.reward.gear ? ', equipamento especial' : ''}</div>`;
        const b = el('button', '', q.id === Q.tracked ? 'Rastreando' : 'Rastrear'); b.onclick = () => { Q.tracked = q.id; this.refreshQuests(); this.renderScreen(); }; det.appendChild(b);
      } else det.innerHTML = '<div class="dim">Nenhuma missão ativa. Fale com os moradores de Hearthvale.</div>';
      wrap.appendChild(list); wrap.appendChild(det); P.appendChild(wrap);
    };
    this.renderScreen();
  }

  // ---------- mapa ----------
  openMap() {
    this.openScreen('map');
    const P = $('#panel'); P.innerHTML = '<h2>Mapa do Mundo</h2><canvas id="mapCanvas" width="720" height="520"></canvas><div class="dim small">Roda do mouse: zoom · ◆ missão · ☠ túmulos · ⌂ Hearthvale · ▲ você · ✚ cama</div>';
    $('#mapCanvas').onwheel = (e) => { this.mapZoom = clamp(this.mapZoom * (e.deltaY < 0 ? 1.25 : 0.8), 0.5, 6); this.drawMap(); };
    this.renderScreen = () => this.drawMap();
    this.drawMap();
  }
  drawMap() {
    const c = $('#mapCanvas'); if (!c) return; const ctx = c.getContext('2d'); const p = G.player; const z = this.mapZoom;
    ctx.fillStyle = '#14110d'; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingEnabled = false;
    const cx = c.width / 2, cy = c.height / 2; const tmp = this.mapTmp || (this.mapTmp = document.createElement('canvas')); const tctx = tmp.getContext('2d');
    for (const e of G.world.explored.values()) {
      const n = e.size; if (tmp.width !== n) tmp.width = tmp.height = n;
      const sx = cx + (e.cx * n - p.pos.x) * z, sy = cy + (e.cz * n - p.pos.z) * z;
      if (sx < -n * z || sy < -n * z || sx > c.width || sy > c.height) continue;
      tctx.putImageData(e.img, 0, 0); ctx.drawImage(tmp, Math.floor(sx), Math.floor(sy), Math.ceil(n * z), Math.ceil(n * z));
    }
    const mark = (x, y, txt, col, label) => { const sx = cx + (x - p.pos.x) * z, sy = cy + (y - p.pos.z) * z; ctx.fillStyle = col; ctx.font = 'bold 16px Georgia'; ctx.textAlign = 'center'; ctx.fillText(txt, sx, sy + 5); if (label) { ctx.font = '11px Georgia'; ctx.fillStyle = '#f0e6d0'; ctx.fillText(label, sx, sy + 18); } };
    mark(0, 0, '⌂', '#ffe0a0', 'Hearthvale');
    for (const id of G.state.discovered) { const [rx, rz] = id.split(',').map(Number); const d = G.world.gen.dungeonAt(rx, rz); if (d) mark(d.entrance.x, d.entrance.z, '☠', G.state.cleared.includes(id) ? '#8a8a8a' : '#ff8a6a', d.name); }
    const t = G.quests.trackedTarget(); if (t) mark(t.x, t.z, '◆', '#ffd040', t.label);
    if (p.spawn) mark(p.spawn[0], p.spawn[2], '✚', '#ff8080');
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-p.yaw); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // ---------- diálogo e loja ----------
  openDialog(role) {
    const g = GIVERS[role]; if (!g) return;
    this.openScreen('dialog');
    this.renderScreen = () => {
      const Q = G.quests; const P = $('#panel'); P.innerHTML = `<h2>${g.name}</h2><p class="speech">"${g.hello}"</p>`;
      const opts = el('div', 'opts');
      for (const q of Q.active) { const d = Q.def(q.id); if (d.giver === role && q.ready) { const b = el('button', 'opt ready', `✔ Entregar: ${d.title}`); b.onclick = () => { Q.turnIn(q.id); this.refreshQuests(); this.renderScreen(); }; opts.appendChild(b); } }
      for (const id of Q.available(role)) { const d = QUESTS[id]; const b = el('button', 'opt', `◆ ${d.title}`); b.onclick = () => { P.querySelector('.speech').textContent = d.desc; const acc = el('button', 'opt ready', 'Aceitar missão'); acc.onclick = () => { Q.start(id); this.refreshQuests(); this.renderScreen(); }; opts.innerHTML = ''; opts.appendChild(acc); const back = el('button', 'opt', 'Voltar'); back.onclick = () => this.renderScreen(); opts.appendChild(back); }; opts.appendChild(b); }
      if (role === 'elder' && Q.done.has('mq3') && !Q.active.some((q) => q.id.startsWith('bounty'))) { const b = el('button', 'opt', '⚔ Pedir um contrato (missão repetível)'); b.onclick = () => { Q.makeBounty(); this.refreshQuests(); this.renderScreen(); }; opts.appendChild(b); }
      if (g.shop) { const b = el('button', 'opt', '⛁ Negociar'); b.onclick = () => this.openShop(role); opts.appendChild(b); }
      if (role === 'elder') { const b = el('button', 'opt', '? Conselhos'); b.onclick = () => { P.querySelector('.speech').innerHTML = '"Construa um lar com várias funções: cama, bancada, fundição, forja, bigorna, altar arcano com estantes, alquimia, santuário e bonecos de treino. Cada função aumenta o conforto, que acelera sua recuperação e seus estudos. Durma em sua própria cama num lar confortável e acordará Bem Descansado."'; }; opts.appendChild(b); }
      const bye = el('button', 'opt', 'Até logo'); bye.onclick = () => this.closeScreen(); opts.appendChild(bye);
      P.appendChild(opts);
    };
    this.renderScreen();
  }
  openShop(role) {
    const stock = role === 'smith'
      ? [['iron_ingot', 1, 15], ['steel_ingot', 1, 32], ['leather', 1, 10], ['coal', 4, 10], ['arrow', 12, 18], ['torch', 8, 6], ['pick_iron', 1, 70], ['axe_iron', 1, 60], ['sword_iron', 1, 85], ['bow_wood', 1, 45], ['helmet_iron', 1, 70], ['chest_iron', 1, 140], ['legs_iron', 1, 110], ['boots_iron', 1, 70], ['silk', 2, 12], ['obsidian', 4, 60]]
      : [['pot_heal', 1, 40], ['pot_magicka', 1, 40], ['pot_stamina', 1, 30], ['bottle', 3, 6], ['soul_gem', 1, 110], ['book', 1, 25], ['tome_magelight', 1, 90], ['tome_firebolt', 1, 160], ['tome_fastheal', 1, 180], ['tome_ward', 1, 220], ['tome_lightning', 1, 320], ['tome_wolf', 1, 360], ['flower_red', 2, 6], ['mush_brown', 2, 6]];
    this.openScreen('shop');
    this.renderScreen = () => {
      const p = G.player; const P = $('#panel'); P.innerHTML = `<h2>${GIVERS[role].name} — Loja</h2><div class="gold">⛁ ${p.gold} ouro</div>`;
      const wrap = el('div', 'stationWrap'); const buy = el('div', 'rlist wide'); const sell = el('div', 'rlist wide');
      buy.appendChild(el('div', 'label', 'Comprar'));
      for (const [k, n, price] of stock) { const r = el('div', 'rrow' + (p.gold >= price ? ' can' : '')); r.innerHTML = `<img src="${iconURL(I[k])}"><span>${ITEMS[I[k]].name}${n > 1 ? ' x' + n : ''}</span><b>${price}</b>`; r.onclick = () => { if (p.gold < price) return; p.gold -= price; const s = makeStack(k, n); if (!p.giveItem(s, true)) this.returnToInv(s); G.audio.play('pickup'); this.renderScreen(); }; buy.appendChild(r); }
      sell.appendChild(el('div', 'label', 'Vender (clique)'));
      p.inv.forEach((s, i) => { if (!s) return; const price = Math.max(1, Math.floor(itemValue(s) * 0.4)) * (s.data ? 1 : 1); const r = el('div', 'rrow'); r.innerHTML = `<img src="${iconURL(s.id)}"><span style="color:${rarityColor(s)}">${stackName(s)}${s.count > 1 ? ' x' + s.count : ''}</span><b>${price}/un</b>`; r.onclick = () => { p.gold += price; s.count--; if (s.count <= 0) p.inv[i] = null; G.audio.play('pickup'); this.refreshHotbar(); this.renderScreen(); }; sell.appendChild(r); });
      wrap.appendChild(buy); wrap.appendChild(sell); P.appendChild(wrap);
      const back = el('button', '', 'Voltar'); back.onclick = () => this.openDialog(role); P.appendChild(back);
    };
    this.renderScreen();
  }

  // ---------- pausa / configurações ----------
  openPause() {
    this.openScreen('pause');
    const S = G.settings;
    $('#panel').innerHTML = `<h2>Pausado</h2>
      <button id="pResume">Voltar ao jogo</button><button id="pSave">Salvar jogo</button>
      <div class="settings">
        <label>Distância de renderização <input type="range" id="sRd" min="2" max="12" value="${S.renderDist}"><span>${S.renderDist}</span></label>
        <label>Tamanho do chunk <select id="sChunk">${[16, 32].map((v) => `<option value="${v}" ${S.chunkSize === v ? 'selected' : ''}>${v}×${v}</option>`).join('')}</select><span class="dim small">ao recarregar</span></label>
        <label>Campo de visão <input type="range" id="sFov" min="55" max="105" value="${S.fov}"><span>${S.fov}</span></label>
        <label>Sensibilidade <input type="range" id="sSens" min="0.2" max="3" step="0.1" value="${S.sens}"><span>${S.sens}</span></label>
        <label>Volume <input type="range" id="sVol" min="0" max="1" step="0.05" value="${S.volume}"><span>${S.volume}</span></label>
        <label><input type="checkbox" id="sMus" ${S.music ? 'checked' : ''}> Música</label>
        <label><input type="checkbox" id="sSfx" ${S.sfx ? 'checked' : ''}> Efeitos sonoros</label>
      </div>
      <div class="controls">${CONTROLS}</div>
      <button id="pQuit" class="danger">Salvar e sair para o menu</button>`;
    $('#pResume').onclick = () => this.closeScreen();
    $('#pSave').onclick = () => { G.save(); this.notify('Jogo salvo.', '#a0e0a0'); };
    $('#pQuit').onclick = () => { G.save(); location.reload(); };
    const bind = (id, key, num) => { const i = $(id); i.oninput = () => { S[key] = num ? +i.value : i.checked; if (i.nextElementSibling) i.nextElementSibling.textContent = i.value; G.applySettings(); }; };
    $('#sChunk').onchange = (e) => { S.chunkSize = +e.target.value; G.applySettings(); this.notify(`Chunks de ${S.chunkSize} serão usados ao recarregar o mundo (o progresso é convertido).`, '#c0d0ff'); };
    bind('#sRd', 'renderDist', 1); bind('#sFov', 'fov', 1); bind('#sSens', 'sens', 1); bind('#sVol', 'volume', 1); bind('#sMus', 'music', 0); bind('#sSfx', 'sfx', 0);
  }
}

export const CONTROLS = `<table>
<tr><td>WASD</td><td>Mover · W duas vezes / Ctrl: correr</td></tr>
<tr><td>Espaço</td><td>Pular / nadar</td></tr><tr><td>Shift</td><td>Agachar (furtividade)</td></tr>
<tr><td>Botão esquerdo</td><td>Atacar / minerar (segure)</td></tr>
<tr><td>Botão direito</td><td>Colocar bloco · usar estação · comer/beber · bloquear com arma · puxar arco · falar</td></tr>
<tr><td>1–9 / roda</td><td>Barra rápida</td></tr><tr><td>F (segure)</td><td>Conjurar magia</td></tr><tr><td>R</td><td>Trocar magia</td></tr><tr><td>G</td><td>Rugido Ancestral (Palavra de Poder)</td></tr>
<tr><td>E</td><td>Inventário e fabricação 2x2</td></tr><tr><td>K</td><td>Habilidades e talentos</td></tr><tr><td>J</td><td>Diário de missões</td></tr><tr><td>M</td><td>Mapa</td></tr><tr><td>Q</td><td>Soltar item (Ctrl+Q pilha)</td></tr><tr><td>F3</td><td>Depuração</td></tr><tr><td>Esc</td><td>Pausa</td></tr></table>`;
export { buffSum, MOBS };
