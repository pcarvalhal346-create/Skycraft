// Jogador: movimento, mineração, construção, combate, magia, sobrevivência e visão em primeira pessoa.
import * as THREE from '../vendor/three.module.min.js';
import { G, Events } from './game.js';
import { BLOCKS, B, IS_SOLID } from './blocks.js';
import { ITEMS, I, MATS, WCLASS, SPELLS, makeStack, canStack, maxStack, gearDamage, gearArmor, enchVal, stackName, RARITY } from './items.js';
import { moveBody, inBlock, collides } from './physics.js';
import { itemMesh } from './models.js';
import { newRPG, addXP, hasPerk, skillLvl, buffSum, addBuff, removeBuff, hasBuff, tickBuffs, scanHome, countNear } from './rpg.js';
import { WH, BI } from './worldgen.js';
import { clamp, lerp, mulberry32 } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LORE = [
  '"Antes dos reinos dos homens, os dragões governavam os céus e falavam a língua do poder." — Crônicas de Hearthvale',
  '"Os draugr guardam seus túmulos por séculos. Dizem que dormem até que um vivo pise em sua sala." — Diário de um saqueador',
  '"O Oricalco só é encontrado nas profundezas, perto do calor da terra. Uma picareta de aço é indispensável."',
  '"Quem dorme em seu próprio lar, cercado de seus ofícios, acorda mais sábio." — Provérbio do norte',
  '"Fogo fere o troll; o gelo apenas o irrita." — Bestiário de Ylva',
  '"Os monólitos rúnicos sussurram palavras de poder àqueles que derrotam seus guardiões."',
  '"A forja recompensa a paciência: cada martelada na bigorna torna a lâmina mais afiada."',
  '"Encantadores sábios cercam seus altares de estantes. O conhecimento amplifica a magia."',
];

export class Player {
  constructor(data) {
    this.body = { pos: V(0.5, 80, 0.5), vel: V(), w: 0.3, h: 1.8, onGround: false, sneakEdge: false };
    this.pos = this.body.pos; this.yaw = 0; this.pitch = 0;
    this.rpg = newRPG(); this.inv = new Array(36).fill(null); this.armor = new Array(4).fill(null); this.sel = 0;
    this.hp = 100; this.mp = 100; this.sp = 100; this.gold = 10; this.buffs = []; this.spawn = null;
    this.air = 15; this.dead = false;
    if (data) Object.assign(this, { yaw: data.yaw, pitch: data.pitch, rpg: data.rpg, inv: data.inv, armor: data.armor, sel: data.sel || 0, hp: data.hp, mp: data.mp, sp: data.sp, gold: data.gold, buffs: data.buffs || [], spawn: data.spawn }), this.pos.set(...data.pos);
    this.mining = null; this.attackT = 5; this.drawT = 0; this.blocking = false; this.castCD = 0; this.roarCD = 0; this.hurtCD = 0; this.fallStart = this.pos.y;
    this.stepT = 0; this.homeT = 0; this.home = { comfort: 0 }; this.sprinting = false; this.sneaking = false; this.lastW = 0; this.swingT = 1; this.shake = 0; this.flamesT = 0;
    this.stealthXP = 0; this.poisonT = 0; this.lifeSaveCD = 0; this.bob = 0; this.underwater = false; this.nightEye = false; this.coldBiome = false; this.lastHeld = -1;
    this.viewmodel = new ViewModel();
  }
  serialize() { return { pos: this.pos.toArray(), yaw: this.yaw, pitch: this.pitch, rpg: this.rpg, inv: this.inv, armor: this.armor, sel: this.sel, hp: this.hp, mp: this.mp, sp: this.sp, gold: this.gold, buffs: this.buffs.filter((b) => b.id !== 'home'), spawn: this.spawn }; }
  eye() { return V(this.pos.x, this.pos.y + (this.sneaking ? 1.32 : 1.62), this.pos.z); }
  dir() { return V(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  held() { return this.inv[this.sel]; }
  heldDef() { const s = this.inv[this.sel]; return s ? ITEMS[s.id] : null; }
  get maxHp() { return 100 + this.rpg.attr.hp + this.ench('hp') + buffSum(this, 'hp'); }
  get maxMp() { return 100 + this.rpg.attr.mp + this.ench('mp') + buffSum(this, 'mp') + (hasPerk(this, 'alt3') ? 50 : 0); }
  get maxSp() { return 100 + this.rpg.attr.sp + this.ench('sp') + buffSum(this, 'sp'); }
  ench(t) { let v = 0; for (const a of this.armor) v += enchVal(a, t); const h = this.held(); if (h && ITEMS[h.id].type === 'tool') v += enchVal(h, t); return v; }
  armorRating() {
    let ar = 0; for (const a of this.armor) if (a) ar += gearArmor(a);
    ar *= 1 + skillLvl(this, 'armor') * 0.004 + (hasPerk(this, 'armor1') ? 0.2 : 0) + (hasPerk(this, 'armor2') ? 0.3 : 0);
    return ar + buffSum(this, 'armor') + (hasPerk(this, 'alt2') ? 40 : 0);
  }
  meleeDamage() {
    const s = this.held(); const d = s ? ITEMS[s.id] : null;
    let dmg = d && (d.type === 'weapon' || d.type === 'tool') && d.cls !== 'bow' ? gearDamage(s) : 2;
    dmg *= 1 + skillLvl(this, 'blade') * 0.006 + (hasPerk(this, 'blade1') ? 0.2 : 0) + buffSum(this, 'dmg');
    dmg *= 1 + enchVal(s, 'power') / 100;
    return dmg;
  }
  attackSpeed() { const d = this.heldDef(); return d && d.spd ? d.spd : 2.5; }
  detectMult() {
    let m = 1; if (this.sneaking) { m = 0.5 * (1 - skillLvl(this, 'stealth') * 0.004); if (hasPerk(this, 'stealth1')) m *= 0.75; if (hasPerk(this, 'stealth3')) m *= 0.5; }
    m *= 1 - this.ench('stealth') / 100;
    const L = G.world.getLight(Math.floor(this.pos.x), Math.floor(this.pos.y + 1), Math.floor(this.pos.z));
    if (Math.max(L.sky * G.sky.daylight, L.block) < 6) m *= 0.7;
    return m;
  }
  // ---------- inventário ----------
  giveItem(stack, silent) {
    if (!stack) return true;
    const ms = maxStack(stack.id);
    if (!stack.data) for (let i = 0; i < 36 && stack.count > 0; i++) { const s = this.inv[i]; if (s && canStack(s, stack) && s.count < ms) { const n = Math.min(ms - s.count, stack.count); s.count += n; stack.count -= n; } }
    for (let i = 0; i < 36 && stack.count > 0; i++) if (!this.inv[i]) { const n = Math.min(ms, stack.count); this.inv[i] = { id: stack.id, count: n, data: stack.data }; if (!stack.data) delete this.inv[i].data; stack.count -= n; }
    G.ui?.refreshInv(); G.quests?.check();
    if (stack.count > 0) { if (!silent) G.ui?.notify('Inventário cheio!', '#ff8080'); return false; }
    return true;
  }
  countItem(id) { let n = 0; for (const s of this.inv) if (s && s.id === id) n += s.count; return n; }
  removeItem(id, n) {
    let left = n;
    for (let i = 35; i >= 0 && left > 0; i--) { const s = this.inv[i]; if (s && s.id === id && !s.data) { const k = Math.min(left, s.count); s.count -= k; left -= k; if (s.count <= 0) this.inv[i] = null; } }
    G.ui?.refreshInv(); return n - left;
  }
  consumeHeld(n = 1) { const s = this.held(); if (!s) return; s.count -= n; if (s.count <= 0) this.inv[this.sel] = null; G.ui?.refreshInv(); }
  damageItem(s, slotArr, idx, amt = 1) {
    if (!s || !s.data || s.data.d === undefined) return;
    s.data.d -= amt;
    if (s.data.d <= 0) { G.ui?.notify(`${stackName(s)} quebrou!`, '#ff8080'); slotArr[idx] = null; G.audio.play('break', 'metal'); G.ui?.refreshInv(); }
  }

  // ---------- atualização ----------
  update(dt, input) {
    if (this.dead) return;
    const W = G.world; const b = this.body;
    if (W.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y), Math.floor(this.pos.z)) === -1) return; // chunk não carregado
    // olhar
    this.yaw -= input.dx * 0.0022 * G.settings.sens; this.pitch = clamp(this.pitch - input.dy * 0.0022 * G.settings.sens, -1.55, 1.55);
    // hotbar
    if (input.wheel) { this.sel = (this.sel + (input.wheel > 0 ? 1 : 8)) % 9; G.ui.refreshHotbar(); }
    for (let i = 0; i < 9; i++) if (input.pressed('Digit' + (i + 1))) { this.sel = i; G.ui.refreshHotbar(); }
    if (input.pressed('KeyQ')) this.dropHeld(input.down('ControlLeft'));
    if (input.pressed('KeyR')) this.cycleSpell();
    // movimento
    const fwd = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0), str = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    if (input.pressed('KeyW')) { if (performance.now() - this.lastW < 280) this.sprintTap = true; this.lastW = performance.now(); }
    if (!input.down('KeyW')) this.sprintTap = false;
    this.sneaking = input.down('ShiftLeft') || input.down('ShiftRight');
    const wantSprint = (this.sprintTap || input.down('ControlLeft')) && fwd > 0 && !this.sneaking && this.sp > 1 && !this.blocking;
    this.sprinting = wantSprint;
    const inWater = inBlock(W, b, B.water), inLava = inBlock(W, b, B.lava), inWeb = inBlock(W, b, B.cobweb);
    let speed = this.sneaking ? 1.4 : this.sprinting ? 5.8 : 4.3;
    speed *= 1 + buffSum(this, 'speed') + this.ench('speed') / 100;
    if (this.blocking || this.drawT > 0) speed *= 0.5;
    if (inWater) speed *= 0.55; if (inWeb) speed *= 0.2; if (this.poisonT > 0) speed *= 0.8;
    if (this.sprinting) this.sp = Math.max(0, this.sp - 6 * dt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let mx = -sy * fwd + cy * str, mz = -cy * fwd - sy * str; const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
    const acc = b.onGround ? 14 : inWater ? 5 : 3.2;
    b.vel.x += (mx * speed - b.vel.x) * Math.min(1, dt * acc); b.vel.z += (mz * speed - b.vel.z) * Math.min(1, dt * acc);
    if (inWater || inLava) {
      b.vel.y -= 10 * dt; b.vel.y *= 1 - Math.min(1, dt * 2.5);
      if (input.down('Space')) b.vel.y = Math.min(b.vel.y + 26 * dt, 3.6);
      if (b.hitH && input.down('Space')) b.vel.y = 5;
      this.fallStart = this.pos.y;
    } else if (inWeb) { b.vel.y = Math.max(b.vel.y - 4 * dt, -1); this.fallStart = this.pos.y; }
    else {
      b.vel.y = Math.max(b.vel.y - 28 * dt, -60);
      if (input.down('Space') && b.onGround) { b.vel.y = 8.7; if (this.sprinting) { b.vel.x *= 1.25; b.vel.z *= 1.25; this.sp = Math.max(0, this.sp - 3); } }
    }
    b.sneakEdge = this.sneaking && !inWater;
    const wasGround = b.onGround;
    moveBody(W, b, dt);
    if (b.onGround && !wasGround) {
      const fall = this.fallStart - this.pos.y;
      if (fall > 3.4 && !inWater) { this.takeDamage((fall - 3) * 5, { type: 'fall', unblockable: true }); G.audio.play('hurt'); }
    }
    if (b.onGround || b.vel.y > 0) this.fallStart = Math.max(b.onGround ? this.pos.y : this.fallStart, this.pos.y);
    if (b.onGround) this.fallStart = this.pos.y;
    if (this.pos.y < -20) { this.takeDamage(1000, { type: 'void', unblockable: true }); }
    // passos
    const hs = Math.hypot(b.vel.x, b.vel.z);
    if (b.onGround && hs > 0.5) { this.bob += dt * hs * 2.2; this.stepT -= dt * hs; if (this.stepT <= 0) { this.stepT = 1.9; const under = W.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.2), Math.floor(this.pos.z)); if (under > 0) G.audio.play('step', BLOCKS[under].sound); } }
    // água / respiração
    const eyeB = W.getBlock(Math.floor(this.pos.x), Math.floor(this.eye().y), Math.floor(this.pos.z));
    this.underwater = eyeB === B.water;
    if (this.underwater) { this.air -= dt; if (this.air < 0) { this.air += 1; this.takeDamage(6, { type: 'drown', unblockable: true }); } } else this.air = Math.min(15, this.air + dt * 5);
    if (inLava) { if (Math.random() < dt * 6) this.takeDamage(4, { type: 'fire', unblockable: true }); this.burnT = 4; }
    if (this.burnT > 0) { this.burnT -= dt; if (Math.random() < dt * 2) this.takeDamage(2, { type: 'fire', unblockable: true }); if (inWater) this.burnT = 0; }
    if (this.poisonT > 0) { this.poisonT -= dt; if (Math.random() < dt * 1.5) this.takeDamage(2, { type: 'poison', unblockable: true }); }
    // regeneração (referência: vida ~0.7%/s, magia ~3%/s, vigor rápido)
    const regenMul = 1 + buffSum(this, 'regen') + this.ench('regen') / 100;
    const combat = G.entities.mobs.some((m) => m.alive && m.def.hostile && m.aware && m.pos.distanceTo(this.pos) < 20);
    this.hp = Math.min(this.maxHp, this.hp + (this.maxHp * (combat ? 0.002 : 0.007)) * regenMul * dt);
    if (!this.casting) this.mp = Math.min(this.maxMp, this.mp + this.maxMp * 0.03 * regenMul * (hasPerk(this, 'rest2') ? 1.5 : 1) * dt);
    if (!this.sprinting && !this.blocking) this.sp = Math.min(this.maxSp, this.sp + 9 * regenMul * dt);
    this.hurtCD -= dt; this.castCD -= dt; this.roarCD -= dt; this.lifeSaveCD -= dt; this.attackT += dt;
    tickBuffs(this, dt);
    this.nightEye = buffSum(this, 'night') > 0;
    // furtividade
    if (this.stealthXP > 1) { addXP(this, 'stealth', this.stealthXP * 0.8); this.stealthXP = 0; }
    // lar
    this.homeT -= dt;
    if (this.homeT <= 0) {
      this.homeT = 2;
      this.home = scanHome(W, this.pos.x, this.pos.y, this.pos.z);
      if (this.home.comfort > 0) addBuff(this, { id: 'home', name: `Em Casa — Conforto ${this.home.comfort}`, color: '#e0c070', mods: { regen: this.home.comfort * 0.12 * (hasPerk(this, 'build2') ? 1.5 : 1) } });
      else if (hasBuff(this, 'home')) removeBuff(this, 'home');
      G.ui.refreshBuffs(); G.quests.check();
      const bio = W.biomeAt(Math.floor(this.pos.x), Math.floor(this.pos.z)); this.coldBiome = bio === BI.TUNDRA || bio === BI.PEAKS || bio === BI.PINE;
      G.ui.setBiome(bio);
    }
    this.interact(dt, input);
    this.magic(dt, input);
    this.viewmodel.update(dt, this);
  }

  // ---------- interação com mundo ----------
  interact(dt, input) {
    const W = G.world; const eye = this.eye(), dir = this.dir();
    const reach = 4.6 + (hasPerk(this, 'build1') ? 1 : 0);
    const hd = this.heldDef(); const hs = this.held();
    const atkReach = hd && hd.cls ? WCLASS[hd.cls].reach : 3.0;
    const hitB = W.raycast(eye, dir, reach);
    const hitM = G.entities.raycast(eye, dir, Math.max(atkReach, 4.5));
    const mobFirst = hitM && (!hitB || hitM.t < hitB.t);
    this.target = mobFirst ? null : hitB;
    this.blocking = false;
    const isBow = hd && hd.cls === 'bow';
    // --- botão esquerdo ---
    const charge = clamp(this.attackT * this.attackSpeed(), 0, 1);
    if (input.mouse.left && !isBow) {
      if (mobFirst && hitM.t <= atkReach && !hitM.mob.def.npc && !hitM.mob.def.ally) {
        if (input.mouse.leftPressed || charge >= 1) this.attack(hitM.mob, charge);
        this.mining = null;
      } else if (hitB) {
        if (hitB.id === B.dummy && !(hd && hd.tool === 'axe')) { if (charge >= 1 || input.mouse.leftPressed) this.trainHit(hitB, charge); }
        else this.mine(hitB, dt);
      } else { this.mining = null; if (input.mouse.leftPressed) { this.swingT = 0; this.attackT = 0; G.audio.play('swing'); } }
    } else this.mining = null;
    // --- botão direito ---
    if (input.mouse.rightPressed) {
      if (mobFirst && hitM.mob.def.npc && hitM.t < 5) { G.ui.openDialog(hitM.mob.def.npc); return; }
      if (hitB && !this.sneaking && BLOCKS[hitB.id].station || hitB && !this.sneaking && BLOCKS[hitB.id].interact) { if (this.useBlock(hitB)) return; }
      if (hd && hd.type === 'block' && hitB) { this.place(hitB, hs); return; }
      if (hd && (hd.type === 'food' || hd.type === 'potion')) { this.consume(hs); return; }
      if (hd && hd.type === 'tome') { this.learn(hd); return; }
      if (hd && hd.type === 'armor') { const old = this.armor[hd.slot]; this.armor[hd.slot] = hs; this.inv[this.sel] = old; G.audio.play('place', 'metal'); G.ui.notify(`Equipado: ${stackName(hs)}`); G.ui.refreshInv(); return; }
    }
    if (input.mouse.right && hd && !isBow && (hd.type === 'weapon' || hd.type === 'tool') && this.sp > 0) this.blocking = true;
    // arco
    if (isBow) {
      if (input.mouse.right || input.mouse.left) { if (this.countItem(I.arrow) > 0) this.drawT += dt * (hasPerk(this, 'arch2') ? 1.35 : 1) * (1 + skillLvl(this, 'archery') * 0.003); else if (input.mouse.rightPressed || input.mouse.leftPressed) G.ui.notify('Sem flechas!', '#ff8080'); }
      else if (this.drawT > 0) {
        const power = clamp(this.drawT / 1.0, 0.15, 1);
        if (this.removeItem(I.arrow, 1)) {
          let dmg = gearDamage(hs) * power * (1 + skillLvl(this, 'archery') * 0.006 + (hasPerk(this, 'arch1') ? 0.2 : 0) + buffSum(this, 'dmg'));
          G.entities.shoot('arrow', eye.clone().addScaledVector(dir, 0.5), dir, { power: 0.35 + power * 0.65, dmg, owner: 'player' });
          G.audio.play('bow'); addXP(this, 'archery', 0.3); this.damageItem(hs, this.inv, this.sel);
        }
        this.drawT = 0;
      }
    } else this.drawT = 0;
  }
  attack(mob, charge) {
    const hs = this.held(), hd = this.heldDef();
    this.swingT = 0; this.attackT = 0;
    let dmg = this.meleeDamage() * (0.2 + 0.8 * charge * charge);
    let power = false;
    if (this.sprinting && charge > 0.9) { const cost = 20 * (hasPerk(this, 'blade3') ? 0.5 : 1); if (this.sp >= cost) { this.sp -= cost; power = true; dmg *= 1.5 * (hasPerk(this, 'blade3') ? 1.25 : 1); } }
    let crit = !this.body.onGround && this.body.vel.y < 0 && charge > 0.9;
    if (Math.random() < 0.03 + (hasPerk(this, 'blade2') ? 0.1 : 0) + enchVal(hs, 'crit') / 100) crit = true;
    if (crit) { dmg *= 1.5; G.entities.particles.burst(mob.center(), '#ffffff', 10, 4, 0.08, 0.4, 0); }
    if (!mob.aware && mob.def.hostile) { const m = (hasPerk(this, 'stealth2') ? 3 : 2) * (hd && hd.cls === 'dagger' ? 1.5 : 1); dmg *= m; G.ui.notify(`Ataque furtivo! x${m}`, '#9ab0d0'); addXP(this, 'stealth', 5); }
    const knock = this.dir().setY(0).normalize().multiplyScalar(power ? 9 : 4.5);
    G.entities.damage(mob, dmg, { type: 'phys', from: this.pos, knock, skill: 'blade', soul: enchVal(hs, 'soul') });
    for (const t of ['fire', 'frost', 'shock']) { const v = enchVal(hs, t); if (v && mob.alive) { G.entities.damage(mob, v, { type: t }); if (t === 'shock') this.mp = Math.min(this.maxMp, this.mp + v * 0.5); } }
    const drain = enchVal(hs, 'drain'); if (drain) this.hp = Math.min(this.maxHp, this.hp + dmg * drain / 100);
    G.audio.play('hit');
    if (hd && (hd.type === 'weapon' || hd.type === 'tool')) this.damageItem(hs, this.inv, this.sel, hd.type === 'tool' ? 2 : 1);
  }
  trainHit(hit, charge) {
    this.swingT = 0; this.attackT = 0; G.audio.play('hit');
    G.entities.particles.burst(V(hit.x + 0.5, hit.y + 0.8, hit.z + 0.5), '#d6b445', 6, 2, 0.08, 0.4, 8);
    const hd = this.heldDef();
    if (skillLvl(this, 'blade') < 60 && charge > 0.8 && hd && (hd.type === 'weapon' || hd.type === 'tool')) addXP(this, 'blade', 1.2 * (1 + this.home.comfort * 0.05));
  }
  breakTime(id) {
    const d = BLOCKS[id]; if (d.hardness < 0) return Infinity; if (d.hardness === 0) return 0.05;
    const hd = this.heldDef(); let speed = 1;
    const correct = hd && hd.tool && hd.tool === d.tool;
    if (correct) speed = MATS[hd.mat].speed;
    if (id === B.cobweb && hd && hd.cls === 'sword') speed = 15;
    const canHarvest = !d.needsTool || (correct && hd.tier >= d.tier);
    if (d.tool === 'pick') speed *= 1 + skillLvl(this, 'mining') * 0.005 + (hasPerk(this, 'mine2') ? 0.3 : 0) + this.ench('mining') / 100;
    if (d.tool === 'axe' && hasPerk(this, 'surv1')) speed *= 1.4;
    if (!this.body.onGround) speed /= 2.5;
    if (this.underwater) speed /= 3;
    return d.hardness * (canHarvest ? 1.5 : 5) / speed;
  }
  mine(hit, dt) {
    const m = this.mining;
    if (!m || m.x !== hit.x || m.y !== hit.y || m.z !== hit.z) { this.mining = { x: hit.x, y: hit.y, z: hit.z, p: 0, t: this.breakTime(hit.id), id: hit.id, snd: 0 }; return; }
    m.p += dt / m.t; m.snd -= dt; this.swingT = Math.min(this.swingT, 0.5);
    if (this.swingT >= 0.5) this.swingT = 0;
    if (m.snd <= 0) { m.snd = 0.25; G.audio.play('dig', BLOCKS[hit.id].sound); G.entities.blockParticles(hit.x, hit.y, hit.z, hit.id, 2); }
    if (m.p >= 1) { this.breakBlock(hit.x, hit.y, hit.z, hit.id); this.mining = null; }
  }
  breakBlock(x, y, z, id) {
    const W = G.world; const d = BLOCKS[id]; const hd = this.heldDef(); const hs = this.held();
    if (id === B.chest) { const inv = W.chests.get(`${x},${y},${z}`); void inv; }
    W.setBlock(x, y, z, B.air);
    // plantas acima caem
    const above = W.getBlock(x, y + 1, z); if (above > 0 && BLOCKS[above].cross && id !== B.air) { this.breakBlock(x, y + 1, z, above); }
    G.entities.blockParticles(x, y, z, id); G.audio.play('break', d.sound);
    const correct = hd && hd.tool && hd.tool === d.tool;
    const canHarvest = !d.needsTool || (correct && hd.tier >= d.tier);
    if (canHarvest) {
      const rng = Math.random;
      let drops;
      if (d.drop === undefined) drops = [[d.key, 1]];
      else if (d.drop === null) drops = [];
      else if (typeof d.drop === 'string') drops = [[d.drop, 1]];
      else drops = d.drop(rng) || [];
      if (d.xp && hasPerk(this, 'mine1') && Math.random() < 0.25) drops = drops.map(([k, n]) => [k, n * 2]);
      if ((id === B.stone) && hasPerk(this, 'mine3') && Math.random() < 0.03) drops.push(['soul_gem', 1]);
      for (const [k, n] of drops) G.entities.addDrop(makeStack(k, n), x + 0.5, y + 0.4, z + 0.5);
      // loot: baú com itens gerados
      const key = `${x},${y},${z}`;
      if (id === B.chest && G.world.loot.has(key) && G.world.loot.get(key) >= 0) { for (const s of G.ui.generateLoot(G.world.loot.get(key), key)) G.entities.addDrop(s, x + 0.5, y + 0.5, z + 0.5); G.world.loot.set(key, -1); }
    } else if (d.needsTool) G.ui.notify('Ferramenta inadequada — nada foi obtido', '#c0a0a0');
    if (d.tool === 'pick' || d.xp) addXP(this, 'mining', d.xp || 0.35);
    else if (d.tool === 'axe' || d.cross) addXP(this, 'survival', d.tool === 'axe' ? 0.8 : 0.3);
    else addXP(this, 'survival', 0.12);
    G.quests.event('mine', d.key);
    if (hd && hd.type === 'tool') this.damageItem(hs, this.inv, this.sel);
    else if (hd && hd.type === 'weapon') this.damageItem(hs, this.inv, this.sel, 2);
  }
  place(hit, hs) {
    const W = G.world; const id = ITEMS[hs.id].block; const d = BLOCKS[id];
    let x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    const tgt = BLOCKS[hit.id];
    if (tgt.cross && !tgt.solid && hit.id !== B.torch && hit.id !== B.campfire) { x = hit.x; y = hit.y; z = hit.z; }
    const cur = W.getBlock(x, y, z);
    if (cur !== 0 && cur !== B.water && cur !== B.tallgrass) return;
    if (d.cross && !IS_SOLID[W.getBlock(x, y - 1, z)]) return;
    if (d.solid) {
      const b = this.body;
      if (x + 1 > b.pos.x - b.w && x < b.pos.x + b.w && z + 1 > b.pos.z - b.w && z < b.pos.z + b.w && y + 1 > b.pos.y && y < b.pos.y + b.h) return;
      for (const m of G.entities.mobs) if (m.alive && x + 1 > m.pos.x - m.def.w && x < m.pos.x + m.def.w && z + 1 > m.pos.z - m.def.w && z < m.pos.z + m.def.w && y + 1 > m.pos.y && y < m.pos.y + m.def.h) return;
    }
    W.setBlock(x, y, z, id);
    G.audio.play('place', d.sound); this.swingT = 0;
    if (!(hasPerk(this, 'build3') && Math.random() < 0.2)) this.consumeHeld(1);
    addXP(this, 'building', d.func ? 4 : 0.45);
    if (d.func) G.ui.notify(`${d.name}: ${funcHint(d.key)}`, '#e0c070');
  }
  useBlock(hit) {
    const d = BLOCKS[hit.id]; const W = G.world;
    if (d.station === 'table') { G.ui.openCrafting(3); return true; }
    if (d.station === 'anvil') { G.ui.openAnvil(); return true; }
    if (d.station === 'enchanter') { G.ui.openEnchanter(Math.min(15, countNear(W, hit.x, hit.y, hit.z, 'bookshelf', 4))); return true; }
    if (d.station) { G.ui.openStation(d.station); return true; }
    if (d.interact === 'chest') { G.ui.openChest(`${hit.x},${hit.y},${hit.z}`); G.audio.play('chest'); return true; }
    if (d.interact === 'bed') { this.sleep(hit); return true; }
    if (d.interact === 'shrine') {
      if (hasBuff(this, 'blessing')) G.ui.notify('Você já está abençoado.', '#a0e8ff');
      else { addBuff(this, { id: 'blessing', name: 'Bênção dos Antigos', color: '#80e8ff', t: 600, mods: { hp: 25, mp: 25, regen: 0.25 } }); G.ui.banner('Bênção dos Antigos', '+25 Vida, +25 Magia, +25% regeneração por 10 min'); G.audio.play('heal'); this.poisonT = 0; this.hp = this.maxHp; G.ui.refreshBuffs(); }
      return true;
    }
    if (d.interact === 'monolith') {
      const key = `${hit.x},${Math.floor(hit.y / 3)},${hit.z}`;
      if (!G.state.monoliths.includes(key) && !G.state.monoliths.some((k) => { const [a, , c] = k.split(','); return Math.abs(a - hit.x) < 2 && Math.abs(c - hit.z) < 2; })) {
        G.state.monoliths.push(key);
        if (!this.rpg.powers.includes('roar')) this.rpg.powers.push('roar');
        this.rpg.roarLvl = Math.min(3, (this.rpg.roarLvl || 0) + 1);
        G.ui.banner('Palavra de Poder aprendida!', `Rugido Ancestral (nível ${this.rpg.roarLvl}) — tecla G`); G.audio.play('roar');
        G.entities.particles.burst(V(hit.x + 0.5, hit.y + 1, hit.z + 0.5), '#ffb040', 60, 5, 0.15, 1.5, -1);
      } else G.ui.notify('As runas já não sussurram nada novo.', '#c0a080');
      return true;
    }
    if (d.interact === 'book') {
      const key = `${hit.x},${hit.y},${hit.z}`;
      if (!W.isPlayerPlaced(hit.x, hit.y, hit.z) && !G.state.books.includes(key) && Math.random() < 0.5) {
        G.state.books.push(key);
        const sk = Object.keys(this.rpg.skills); const s = sk[Math.floor(Math.random() * sk.length)];
        addXP(this, s, 0.12 * Math.pow(this.rpg.skills[s].lvl, 1.95) + 8);
        G.ui.banner('Livro de Habilidade', 'Você aprendeu algo valioso!');
      } else G.ui.showLore(LORE[Math.floor(Math.random() * LORE.length)]);
      return true;
    }
    return false;
  }
  sleep(hit) {
    this.spawn = [hit.x + 0.5, hit.y + 1, hit.z + 0.5];
    if (!G.sky.isNight()) { G.ui.notify('Ponto de renascimento definido. Você só pode dormir à noite.', '#e0c070'); return; }
    if (G.entities.hostilesNear(this.pos, 10).length) { G.ui.notify('Você não pode descansar com inimigos por perto!', '#ff8080'); return; }
    G.ui.fadeSleep(() => {
      G.time = 0.01; G.day++; this.hp = this.maxHp; this.mp = this.maxMp; this.sp = this.maxSp;
      const home = scanHome(G.world, this.pos.x, this.pos.y, this.pos.z);
      if (home.comfort >= 5 && G.world.isPlayerPlaced(hit.x, hit.y, hit.z)) { removeBuff(this, 'rested'); addBuff(this, { id: 'wellrested', name: 'Bem Descansado', color: '#ffe080', t: 900, mods: { xp: 0.2, sp: 15 } }); G.ui.banner('Bem Descansado', '+20% de experiência em habilidades (seu lar confortável)'); }
      else { addBuff(this, { id: 'rested', name: 'Descansado', color: '#e0d0a0', t: 600, mods: { xp: 0.1 } }); G.ui.banner('Descansado', '+10% de experiência em habilidades'); }
      G.ui.refreshBuffs(); G.save();
    });
  }
  consume(hs) {
    const d = ITEMS[hs.id];
    if (d.type === 'food') {
      const k = hasPerk(this, 'surv3') ? 2 : 1;
      this.hp = Math.min(this.maxHp, this.hp + d.heal * k); this.sp = Math.min(this.maxSp, this.sp + d.stam * k); G.audio.play('eat');
      addXP(this, 'survival', 0.5);
    } else {
      const mag = d.mag * (1 + skillLvl(this, 'alchemy') * 0.006 + (hasPerk(this, 'alch1') ? 0.25 : 0));
      const dur = (d.dur || 0) * (hasPerk(this, 'alch2') ? 1.5 : 1);
      if (d.eff === 'heal') { this.hp = Math.min(this.maxHp, this.hp + mag); this.poisonT = 0; }
      if (d.eff === 'magicka') this.mp = Math.min(this.maxMp, this.mp + mag);
      if (d.eff === 'stamina') this.sp = Math.min(this.maxSp, this.sp + mag);
      if (d.eff === 'strength') addBuff(this, { id: 'p_str', name: 'Força', color: '#e07a20', t: dur, mods: { dmg: mag / 100 } });
      if (d.eff === 'fireres') addBuff(this, { id: 'p_fire', name: 'Resistência ao Fogo', color: '#ff5a2a', t: dur, mods: { fireres: Math.min(0.8, mag / 100) } });
      if (d.eff === 'night') addBuff(this, { id: 'p_night', name: 'Olhos Felinos', color: '#9a5ad0', t: dur, mods: { night: 1 } });
      if (d.eff === 'swift') addBuff(this, { id: 'p_swift', name: 'Celeridade', color: '#5ad0d0', t: dur, mods: { speed: mag / 100 } });
      G.audio.play('drink'); G.ui.refreshBuffs();
      if (Math.random() > 0.0) this.giveItem(makeStack('bottle', 1), true);
    }
    this.consumeHeld(1);
  }
  learn(d) {
    if (this.rpg.spells.includes(d.spell)) { G.ui.notify('Você já conhece esta magia.', '#c0c0ff'); return; }
    this.rpg.spells.push(d.spell); this.consumeHeld(1);
    G.ui.banner('Magia aprendida', SPELLS[d.spell].name + ' — use R para trocar e F para conjurar'); G.audio.play('perk');
    G.quests.event('learn', d.spell);
  }
  dropHeld(all) {
    const s = this.held(); if (!s) return;
    const n = all ? s.count : 1; const drop = { id: s.id, count: n, data: s.data };
    s.count -= n; if (s.count <= 0) this.inv[this.sel] = null;
    const d = this.dir(); G.entities.addDrop(drop, this.pos.x + d.x * 0.6, this.eye().y - 0.3, this.pos.z + d.z * 0.6, d.multiplyScalar(6).add(V(0, 1.5, 0)));
    G.ui.refreshInv();
  }
  cycleSpell() { const s = this.rpg.spells; this.rpg.spellIdx = (this.rpg.spellIdx + 1) % s.length; G.ui.refreshSpell(); G.audio.play('click'); }

  // ---------- magia ----------
  magic(dt, input) {
    const key = this.rpg.spells[this.rpg.spellIdx]; const S = SPELLS[key];
    this.casting = false;
    if (input.pressed('KeyG')) this.roar();
    if (!S || !input.down('KeyF')) { this.viewmodel.casting = false; return; }
    const skill = S.school;
    let cost = S.cost * (1 - skillLvl(this, skill) * 0.003);
    if (skill === 'destruction' && hasPerk(this, 'dest2')) cost *= 0.75;
    const eye = this.eye(), dir = this.dir();
    const from = eye.clone().addScaledVector(dir, 0.6).add(V(Math.cos(this.yaw) * -0.25, -0.2, Math.sin(this.yaw) * 0.25));
    if (S.channel) {
      if (this.mp < cost * dt) { this.viewmodel.casting = false; return; }
      this.mp -= cost * dt; this.casting = true; this.viewmodel.casting = true;
      if (key === 'flames') {
        for (let i = 0; i < 3; i++) { const s = 7 + Math.random() * 3; this.vparticle(from, dir, s, [1, 0.35 + Math.random() * 0.4, 0.05]); }
        this.flamesT -= dt;
        if (this.flamesT <= 0) {
          this.flamesT = 0.15; G.audio.play('fire');
          for (const m of G.entities.mobs) { if (!m.alive || m.def.npc || m.def.ally) continue; const to = m.center().sub(eye); const dd = to.length(); if (dd < 6.5 && to.normalize().dot(dir) > 0.85) G.entities.damage(m, 4.2, { type: 'fire', school: 'destruction', from: this.pos }); }
        }
      } else if (key === 'heal') {
        const amt = (14 + skillLvl(this, 'restoration') * 0.2) * (hasPerk(this, 'rest1') ? 1.3 : 1) * dt;
        if (this.hp < this.maxHp) addXP(this, 'restoration', amt * 0.12);
        this.hp = Math.min(this.maxHp, this.hp + amt);
        if (Math.random() < 0.5) G.entities.particles.add(this.pos.x + (Math.random() - 0.5), this.pos.y + Math.random() * 1.8, this.pos.z + (Math.random() - 0.5), 0, 1, 0, 1, 0.95, 0.6, 0.08, 0.6, 0);
      }
      return;
    }
    if (!input.pressed('KeyF') || this.castCD > 0) return;
    if (this.mp < cost) { G.ui.notify('Magia insuficiente', '#8080ff'); return; }
    this.mp -= cost; this.castCD = 0.6; this.viewmodel.flash = 1;
    const dmgMul = 1;
    switch (key) {
      case 'firebolt': G.entities.shoot('firebolt', from, dir, { dmg: 22 * dmgMul, owner: 'player', aoe: hasPerk(this, 'dest3') }); G.audio.play('fire'); break;
      case 'icespike': G.entities.shoot('icespike', from, dir, { dmg: 20 * dmgMul, owner: 'player', aoe: hasPerk(this, 'dest3') }); G.audio.play('frost'); break;
      case 'fireball': G.entities.shoot('fireball', from, dir, { dmg: 38 * dmgMul, owner: 'player' }); G.audio.play('fire'); break;
      case 'lightning': {
        G.audio.play('shock');
        const hit = G.entities.raycast(eye, dir, 34, (m) => !m.def.npc && !m.def.ally); const bh = G.world.raycast(eye, dir, 34, { solidOnly: true });
        let end = eye.clone().addScaledVector(dir, 34);
        if (hit && (!bh || hit.t < bh.t)) { end = eye.clone().addScaledVector(dir, hit.t); G.entities.damage(hit.mob, 30, { type: 'shock', school: 'destruction', from: this.pos }); }
        else if (bh) end = eye.clone().addScaledVector(dir, bh.t);
        boltLine(from, end); break;
      }
      case 'fastheal': { const amt = (50 + skillLvl(this, 'restoration') * 0.5) * (hasPerk(this, 'rest1') ? 1.3 : 1); addXP(this, 'restoration', Math.min(amt, this.maxHp - this.hp) * 0.12 + 1); this.hp = Math.min(this.maxHp, this.hp + amt); G.audio.play('heal'); G.entities.particles.burst(this.pos.clone().add(V(0, 1, 0)), '#fff2a0', 25, 2, 0.08, 0.8, -1); break; }
      case 'ward': addBuff(this, { id: 'ward', name: 'Égide', color: '#a0e8ff', t: 20, mods: { ward: 0.4 } }); addXP(this, 'restoration', 6); G.audio.play('heal'); G.ui.refreshBuffs(); break;
      case 'magelight': addBuff(this, { id: 'light', name: 'Luz Mágica', color: '#c8f0ff', t: 120 * (hasPerk(this, 'alt1') ? 3 : 1), mods: { light: 1 } }); addXP(this, 'alteration', 6); G.audio.play('cast'); G.ui.refreshBuffs(); break;
      case 'wolf': {
        const n = hasPerk(this, 'conj3') ? 2 : 1;
        for (const m of G.entities.mobs) if (m.kind === 'spirit_wolf') m.life = 0.01;
        for (let i = 0; i < n; i++) G.entities.spawn('spirit_wolf', this.pos.x + dir.x * 2 + i, this.pos.y + 0.2, this.pos.z + dir.z * 2, { life: 60 * (hasPerk(this, 'conj1') ? 2 : 1), hpMul: hasPerk(this, 'conj2') ? 1.5 : 1, dmgMul: (hasPerk(this, 'conj2') ? 1.5 : 1) * (1 + skillLvl(this, 'conjuration') * 0.01) });
        addXP(this, 'conjuration', 10); G.audio.play('cast'); break;
      }
    }
  }
  vparticle(from, dir, s, c) { G.entities.particles.add(from.x, from.y, from.z, dir.x * s + (Math.random() - 0.5) * 2, dir.y * s + (Math.random() - 0.5) * 2, dir.z * s + (Math.random() - 0.5) * 2, c[0], c[1], c[2], 0.16, 0.45, -1); }
  roar() {
    if (!this.rpg.powers.includes('roar')) { G.ui.notify('Você ainda não conhece nenhuma Palavra de Poder.', '#c0a080'); return; }
    if (this.roarCD > 0) { G.ui.notify(`Rugido em recarga (${Math.ceil(this.roarCD)}s)`, '#c0a080'); return; }
    const lvl = this.rpg.roarLvl || 1; this.roarCD = 24 - lvl * 4;
    const eye = this.eye(), dir = this.dir(); G.audio.play('roar'); this.shake = 0.4;
    for (let i = 0; i < 80; i++) { const s = 10 + Math.random() * 10; G.entities.particles.add(eye.x, eye.y - 0.2, eye.z, (dir.x + (Math.random() - 0.5) * 0.6) * s, (dir.y + (Math.random() - 0.5) * 0.4) * s, (dir.z + (Math.random() - 0.5) * 0.6) * s, 0.8, 0.9, 1, 0.2, 0.5, 0); }
    for (const m of G.entities.mobs) {
      if (!m.alive || m.def.npc || m.def.ally) continue; const to = m.center().sub(eye); const dd = to.length();
      if (dd < 7 + lvl * 2 && to.normalize().dot(dir) > 0.6) { const k = m.def.boss ? 0.25 : 1; m.body.vel.add(to.clone().setY(0.4).multiplyScalar((10 + lvl * 4) * k)); m.windup = 0; m.attackCD = 2.5; G.entities.damage(m, 8 * lvl, { type: 'phys', from: this.pos }); }
    }
  }
  // ---------- dano ----------
  takeDamage(amount, o = {}) {
    if (this.dead || G.paused) return;
    if (o.type === 'phys' && !o.projectile && this.hurtCD > 0) return;
    let dmg = amount;
    const fromDir = o.from ? V(o.from.x - this.pos.x, 0, o.from.z - this.pos.z).normalize() : null;
    const facing = fromDir ? fromDir.dot(this.dir().setY(0).normalize()) > 0.2 : false;
    const magic = o.type === 'fire' || o.type === 'frost' || o.type === 'shock';
    if (this.blocking && facing && !o.unblockable && (!magic || hasPerk(this, 'block3'))) {
      const red = hasPerk(this, 'block1') ? 0.75 : 0.6; dmg *= 1 - red - skillLvl(this, 'block') * 0.002;
      this.sp = Math.max(0, this.sp - amount * 0.6); addXP(this, 'block', amount * 0.25); G.audio.play('block');
      this.damageItem(this.held(), this.inv, this.sel);
      if (hasPerk(this, 'block2') && o.source && o.source.body) { o.source.body.vel.add(fromDir.clone().multiplyScalar(-8)); o.source.attackCD = 2; }
      o.knock = o.knock ? o.knock.multiplyScalar(0.3) : null;
    }
    if (o.type === 'phys') {
      const ar = this.armorRating(); dmg *= 1 - Math.min(0.8, ar / (ar + 120));
      if (this.armor.some(Boolean)) { addXP(this, 'armor', amount * 0.1); const i = Math.floor(Math.random() * 4); this.damageItem(this.armor[i], this.armor, i); }
    }
    if (magic) dmg *= 1 - Math.min(0.8, this.ench('resist') / 100 + (o.type === 'fire' ? buffSum(this, 'fireres') : 0));
    dmg *= 1 - buffSum(this, 'ward'); if (hasPerk(this, 'armor3')) dmg *= 0.9;
    if (dmg <= 0) return;
    this.hp -= dmg; if (o.type === 'phys') this.hurtCD = 0.35;
    G.ui.hurtFlash(Math.min(1, dmg / 25)); G.audio.play('hurt'); this.shake = Math.min(0.5, 0.1 + dmg / 60);
    if (o.knock) { const k = hasPerk(this, 'armor3') ? 0.5 : 1; this.body.vel.x += o.knock.x * k; this.body.vel.z += o.knock.z * k; this.body.vel.y = Math.max(this.body.vel.y, 4 * k); }
    if (o.poison) this.poisonT = 5;
    if (this.hp <= this.maxHp * 0.1 && hasPerk(this, 'rest3') && this.lifeSaveCD <= 0 && this.hp > 0) { this.hp = this.maxHp * 0.5; this.lifeSaveCD = 120; G.ui.banner('Égide da Vida', 'A magia de restauração salvou você!'); }
    if (this.hp <= 0) this.die(o);
  }
  die(o) {
    this.dead = true; this.hp = 0; G.audio.play('death');
    const lost = Math.floor(this.gold * 0.1); this.gold -= lost;
    G.ui.showDeath(o.type, lost);
  }
  respawn() {
    this.dead = false; this.hp = this.maxHp; this.mp = this.maxMp; this.sp = this.maxSp; this.poisonT = 0; this.burnT = 0;
    const s = this.spawn || [0.5, G.world.gen.VY + 2, 3.5];
    this.pos.set(s[0], s[1] + 0.2, s[2]); this.body.vel.set(0, 0, 0); this.fallStart = this.pos.y;
  }
}

function funcHint(k) {
  return {
    crafting_table: 'grade 3x3 de fabricação', smelter: 'funde minérios e cozinha', forge: 'forja armas e armaduras (Ferraria)', anvil: 'aprimora equipamentos', enchanter: 'encanta itens (estantes próximas fortalecem)',
    alchemy: 'prepara poções', bed: 'dormir: define renascimento e dá bônus de XP', chest: 'armazenamento', shrine: 'concede bênção', dummy: 'treino de Armas Brancas', target: 'treino de Arquearia', campfire: 'cozinhar e conforto', bookshelf: 'potencializa encantamentos e conforto',
  }[k] || '';
}

let boltObj = null, boltT = 0;
function boltLine(a, b) {
  const pts = []; const n = 12;
  for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); if (i > 0 && i < n) p.add(V((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6)); pts.push(p); }
  if (boltObj) G.scene.remove(boltObj);
  boltObj = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xd8e8ff }));
  G.scene.add(boltObj); boltT = 0.15;
  G.entities.particles.burst(b, '#c8d8ff', 15, 4, 0.1, 0.4, 0);
}
export function updateBolt(dt) { if (boltObj) { boltT -= dt; if (boltT <= 0) { G.scene.remove(boltObj); boltObj = null; } } }

// ---------- visão em primeira pessoa (mão / item / magia) ----------
class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
    this.holder = new THREE.Group(); this.scene.add(this.holder);
    this.arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.8), new THREE.MeshBasicMaterial({ color: 0xc89a78 }));
    this.spellHand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }));
    this.spellHand.position.set(-0.55, -0.45, -0.9); this.scene.add(this.spellHand);
    this.heldId = -2; this.mesh = null; this.t = 0; this.casting = false; this.flash = 0;
  }
  setItem(stack) {
    const id = stack ? stack.id : -1; if (id === this.heldId) return; this.heldId = id;
    if (this.mesh) this.holder.remove(this.mesh);
    if (id < 0) { this.mesh = this.arm; this.mesh.position.set(0, 0, 0); this.mesh.rotation.set(0, 0, 0); this.kind = 'hand'; }
    else { this.mesh = itemMesh(id); this.kind = this.mesh.userData.isCube ? 'cube' : ITEMS[id].cls === 'bow' ? 'bow' : 'item'; }
    this.holder.add(this.mesh);
    this.swapT = 0.25;
  }
  update(dt, p) {
    this.t += dt; this.setItem(p.held());
    const h = this.holder; const k = this.kind;
    const bob = p.body.onGround ? Math.sin(p.bob * 3.2) * 0.025 : 0, bobx = p.body.onGround ? Math.cos(p.bob * 1.6) * 0.02 : 0;
    p.swingT = Math.min(1, p.swingT + dt * 3.4);
    const s = Math.sin(p.swingT * Math.PI), s2 = Math.sin(Math.sqrt(p.swingT) * Math.PI);
    this.swapT = Math.max(0, (this.swapT || 0) - dt);
    if (k === 'hand') { h.position.set(0.55 + bobx - s2 * 0.2, -0.55 + bob - this.swapT + s * 0.1, -0.6 - s * 0.25); h.rotation.set(-0.3 - s * 0.9, 0.15, 0.2); this.mesh.scale.setScalar(1); }
    else if (k === 'cube') { h.position.set(0.5 + bobx - s2 * 0.2, -0.45 + bob - this.swapT + s * 0.1, -0.8 - s * 0.15); h.rotation.set(-s * 0.8, 0.8 - s2 * 0.3, 0); this.mesh.scale.setScalar(0.3); }
    else if (k === 'bow') { const dr = clamp(p.drawT, 0, 1); h.position.set(0.3 + bobx - dr * 0.12, -0.28 + bob - this.swapT, -0.7 + dr * 0.12); h.rotation.set(0, -0.3, 0.75); this.mesh.scale.setScalar(0.55); }
    else {
      h.position.set(0.42 + bobx - s2 * 0.22, -0.36 + bob - this.swapT + s * 0.1, -0.62 - s * 0.12); h.rotation.set(-0.15 - s * 1.0, -1.25 + s2 * 0.4, 0.12);
      this.mesh.scale.setScalar(0.36);
      if (p.blocking) { h.position.set(0.16 + bobx, -0.3 + bob, -0.6); h.rotation.set(0.1, -1.45, 1.15); }
    }
    // mão de magia (esquerda): cor da magia selecionada
    const S = SPELLS[p.rpg.spells[p.rpg.spellIdx]];
    this.spellHand.material.color.set(S ? S.color : '#ffffff');
    this.flash = Math.max(0, this.flash - dt * 4);
    const pulse = 1 + Math.sin(this.t * 6) * 0.15 + (this.casting ? 0.8 + Math.random() * 0.4 : 0) + this.flash * 1.5;
    if (this.lastSpell !== p.rpg.spellIdx) { this.lastSpell = p.rpg.spellIdx; this.showT = 1.6; }
    this.showT = Math.max(0, (this.showT || 0) - dt);
    this.spellHand.visible = !!(this.casting || this.flash > 0 || this.showT > 0);
    this.spellHand.scale.setScalar(pulse * 0.6); this.spellHand.rotation.set(this.t, this.t * 1.3, 0);
    this.spellHand.position.set(-0.5, -0.4 + bob, -0.85 + (this.casting || this.flash > 0 ? -0.15 : 0));
    // luz ambiente no item
    const L = G.world.getLight(Math.floor(p.pos.x), Math.floor(p.eye().y), Math.floor(p.pos.z));
    const br = Math.max(Math.pow(0.82, 15 - L.sky) * G.sky.daylight, Math.pow(0.82, 15 - L.block), p.nightEye ? 0.5 : 0.12);
    if (this.mesh && this.mesh.material) { if (this.kind === 'hand') this.mesh.material.color.setRGB(0.78 * br, 0.6 * br, 0.47 * br); else this.mesh.material.color.setScalar(br); }
  }
}
export { mulberry32, RARITY, lerp, collides };
