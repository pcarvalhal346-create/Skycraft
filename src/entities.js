// Criaturas (IA), chefes, NPCs, projéteis, itens no chão e partículas.
import * as THREE from '../vendor/three.module.min.js';
import { G, Events } from './game.js';
import { BLOCKS, B, IS_SOLID, tileAverage } from './blocks.js';
import { ITEMS, I, makeStack, rollGear, itemValue } from './items.js';
import { buildMob, itemMesh } from './models.js';
import { moveBody, inBlock } from './physics.js';
import { BI, WH } from './worldgen.js';
import { addXP, hasPerk, skillLvl, addBuff } from './rpg.js';
import { clamp, lerp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const H = (skin, top, legs, face, extra = {}) => Object.assign({ skin, top, legs, face }, extra);

export const MOBS = {
  wolf: { name: 'Lobo', model: 'quad', look: { color: '#77777e', snout: '#55555c', eyes: '#e0c040' }, hp: 30, dmg: 7, speed: 5.0, w: 0.32, h: 0.9, hostile: true, reach: 1.7, drops: [['leather', 1, 2, 0.7], ['bone', 0, 1, 0.5]], gold: [0, 0] },
  elk: { name: 'Alce', model: 'elk', look: { color: '#7a5a3a', legs: '#5a4028' }, hp: 45, dmg: 0, speed: 4.4, w: 0.45, h: 1.8, passive: true, drops: [['leather', 1, 2, 1], ['venison', 1, 3, 1]] },
  draugr: { name: 'Draugr', model: 'human', look: H('#7a8a78', '#4a4038', '#3a342e', { eyes: '#1a2a1a', glow: '#60d0ff', helm: '#5a5048' }, { horns: true }), hp: 55, dmg: 11, speed: 3.1, w: 0.3, h: 1.9, hostile: true, undead: true, reach: 2.1, weapon: 'sword_iron', drops: [['bone', 0, 2, 0.6]], gold: [2, 10], gear: 0.08 },
  skeleton: { name: 'Esqueleto Arqueiro', model: 'human', look: H('#e8e2d0', '#d8d2c0', '#d0caba', { eyes: '#222', mouth: '#333' }, { thin: true }), hp: 38, dmg: 8, speed: 3.2, w: 0.3, h: 1.9, hostile: true, undead: true, ranged: 'arrow', reach: 2, weapon: 'bow_wood', drops: [['bone', 1, 3, 1], ['arrow', 0, 4, 0.8]], gold: [0, 4] },
  bandit: { name: 'Bandido', model: 'human', look: H('#c89a78', '#6a4a2a', '#4a3a2a', { eyes: '#222', hair: '#4a2a1a', mouth: '#8a5a4a' }), hp: 60, dmg: 12, speed: 3.9, w: 0.3, h: 1.9, hostile: true, reach: 2.2, weapon: 'axe_iron', drops: [['venison_cooked', 0, 1, 0.3], ['pot_heal', 0, 1, 0.15]], gold: [5, 20], gear: 0.2 },
  bandit_mage: { name: 'Mago Renegado', model: 'human', look: H('#c89a78', '#4a2a6a', '#3a1a4a', { eyes: '#c040ff' }, { hood: '#3a1a4a' }), hp: 45, dmg: 6, speed: 3.4, w: 0.3, h: 1.9, hostile: true, ranged: 'firebolt', reach: 2, drops: [['pot_magicka', 0, 1, 0.4]], gold: [6, 18], tome: 0.1 },
  spider: { name: 'Aranha Gigante', model: 'spider', look: { color: '#3a3230' }, hp: 38, dmg: 8, speed: 4.6, w: 0.55, h: 0.8, hostile: true, poison: true, reach: 1.8, drops: [['silk', 1, 3, 1], ['venom', 0, 1, 0.6]], gold: [0, 0] },
  troll: { name: 'Troll da Geada', model: 'troll', look: { skin: '#d8dce0', legs: '#a8a49c', scale: 1.35 }, hp: 160, dmg: 22, speed: 3.6, w: 0.5, h: 2.6, hostile: true, regen: 3, reach: 2.7, drops: [['troll_fat', 1, 2, 1], ['leather', 1, 3, 0.8]], gold: [10, 30] },
  ashspawn: { name: 'Cria das Cinzas', model: 'human', look: H('#3a3230', '#2a2220', '#2a2220', { eyes: '#ff6a00', glow: '#ffd040' }), hp: 50, dmg: 10, speed: 3.6, w: 0.3, h: 1.9, hostile: true, fireImmune: true, ranged: 'firebolt', melee: true, reach: 2.1, drops: [['ash_salt', 1, 2, 0.8]], gold: [3, 12] },
  draugr_lord: { name: 'Senhor dos Draugr', boss: true, model: 'human', look: H('#6a7a68', '#3a3a40', '#2a2a30', { eyes: '#111', glow: '#60d0ff', helm: '#8a7a40' }, { horns: true, crown: true, scale: 1.35 }), hp: 480, dmg: 20, speed: 3.1, w: 0.42, h: 2.6, hostile: true, undead: true, reach: 2.9, weapon: 'greatsword_steel', drops: [['soul_gem', 1, 2, 1], ['bone', 2, 4, 1]], gold: [80, 150], gear: 1, gearLuck: 0.85 },
  troll_king: { name: 'Troll Ancestral', boss: true, model: 'troll', look: { skin: '#eef2f4', legs: '#b8b4ac', scale: 2.0, crown: true }, hp: 850, dmg: 30, speed: 3.7, w: 0.75, h: 3.8, hostile: true, regen: 5, reach: 3.6, drops: [['troll_fat', 3, 5, 1], ['leather', 3, 6, 1]], gold: [150, 250], gear: 1, gearLuck: 1.0 },
  dragon: { name: 'Dragão de Cinza', boss: true, model: 'dragon', look: { color: '#4a4a52', scale: 1.6 }, hp: 1400, dmg: 28, speed: 14, w: 2.2, h: 2.2, hostile: true, fly: true, fireImmune: true, reach: 5, drops: [['dragon_bone', 3, 5, 1], ['dragon_scale', 3, 5, 1], ['soul_gem', 2, 3, 1]], gold: [300, 500], gear: 1, gearLuck: 1.3 },
  spirit_wolf: { name: 'Lobo Espectral', model: 'quad', ghost: true, look: { color: '#6ab0ff', eyes: '#ffffff', glow: '#ffffff', snout: '#8ac8ff' }, hp: 80, dmg: 12, speed: 6.0, w: 0.32, h: 0.9, ally: true, reach: 1.8 },
  npc_elder: { name: 'Ancião Hrodmar', model: 'human', look: H('#d8b090', '#6a6a7a', '#5a5a6a', { eyes: '#223', beard: '#e8e8e8', hair: '#d8d8d8' }), hp: 1000, npc: 'elder', speed: 1.2, w: 0.3, h: 1.9 },
  npc_smith: { name: 'Ferreira Sigrun', model: 'human', look: H('#c89a78', '#5a3a20', '#3a3030', { eyes: '#234', hair: '#c8602a', mouth: '#9a5a4a' }, { arms: '#c89a78' }), hp: 1000, npc: 'smith', speed: 1.2, w: 0.3, h: 1.9, weapon: 'hammer_iron' },
  npc_alchemist: { name: 'Alquimista Ylva', model: 'human', look: H('#e0c0a0', '#3a6a4a', '#2a4a3a', { eyes: '#2a6a3a', mouth: '#a06a5a' }, { hood: '#2a4a3a' }), hp: 1000, npc: 'alchemist', speed: 1.2, w: 0.3, h: 1.9 },
};

// ---------- partículas ----------
class Particles {
  constructor(scene, max = 4000) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.grav = new Float32Array(max); this.glow = new Uint8Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = size*uScale/max(0.1,-mv.z); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC,1.); }',
    }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, r, g, b, size, life, grav = 0) {
    if (this.n >= this.max) return; const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.size[i] = size; this.life[i] = life; this.grav[i] = grav;
  }
  burst(p, color, n = 10, speed = 3, size = 0.12, life = 0.6, grav = 10) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) { const k = 0.8 + Math.random() * 0.4; this.add(p.x, p.y, p.z, (Math.random() - 0.5) * speed * 2, Math.random() * speed, (Math.random() - 0.5) * speed * 2, c.r * k, c.g * k, c.b * k, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.8), grav); }
  }
  update(dt) {
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt; if (this.life[i] <= 0) continue;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      for (let k = 0; k < 3; k++) { this.pos[j * 3 + k] = this.pos[i * 3 + k] + this.vel[i * 3 + k] * dt; this.vel[j * 3 + k] = this.vel[i * 3 + k]; this.col[j * 3 + k] = this.col[i * 3 + k]; }
      this.size[j] = this.size[i]; this.life[j] = this.life[i]; this.grav[j] = this.grav[i]; j++;
    }
    this.n = j;
    this.geo.setDrawRange(0, this.n);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; this.geo.attributes.size.needsUpdate = true;
  }
}

function nameSprite(text, color = '#ffe8b0') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 40; const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, 256, 40);
  ctx.font = 'bold 22px Georgia, serif'; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 21);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true })); s.scale.set(2.4, 0.38, 1); return s;
}

let NEXT_ID = 1;
export class Mob {
  constructor(kind, x, y, z, opts = {}) {
    this.id = NEXT_ID++; this.kind = kind; this.def = MOBS[kind];
    const d = this.def;
    const lvl = d.npc || d.ally ? 1 : Math.max(1, (G.player?.rpg.level || 1) + Math.floor(Math.random() * 4) - 2);
    this.level = d.boss ? Math.max(lvl, G.player?.rpg.level || 1) : lvl;
    const hs = 1 + 0.1 * (this.level - 1), ds = 1 + 0.07 * (this.level - 1);
    this.maxHp = d.hp * (d.npc ? 1 : hs) * (opts.hpMul || 1); this.hp = this.maxHp; this.dmg = (d.dmg || 0) * ds * (opts.dmgMul || 1);
    this.body = { pos: V(x, y, z), vel: V(), w: d.w, h: d.h, onGround: false, autoStep: true };
    this.pos = this.body.pos; this.yaw = Math.random() * Math.PI * 2; this.targetYaw = this.yaw;
    this.state = 'idle'; this.stateT = 0; this.attackCD = 1; this.windup = 0; this.hurtT = 0; this.burnT = 0; this.slowT = 0; this.poisonT = 0; this.animT = 0; this.shootCD = 2 + Math.random() * 2;
    this.aware = !!d.boss && d.fly; this.persistent = !!opts.persistent || !!d.boss || !!d.npc; this.dungeon = opts.dungeon || null;
    this.home = V(x, y, z); this.life = opts.life || Infinity; this.special = 6; this.phase = 0; this.flyT = 0;
    const m = buildMob(kind, d); this.mesh = m.root; this.parts = m.parts; this.mats = m.mats;
    if (d.weapon && this.parts.armR) { const w = itemMesh(I[d.weapon]); w.scale.setScalar(0.7); w.position.set(0, -0.7, 0.25); w.rotation.set(-Math.PI / 2, 0, Math.PI / 4 + Math.PI / 2); this.parts.armR.add(w); this.mats.push(w.material); }
    if (d.npc) { this.tag = nameSprite(d.name, '#ffe8b0'); this.tag.position.y = d.h + 0.5; this.mesh.add(this.tag); }
    this.mesh.position.copy(this.pos);
    G.scene.add(this.mesh);
  }
  get alive() { return this.hp > 0; }
  center() { return V(this.pos.x, this.pos.y + this.def.h * 0.55, this.pos.z); }
  dispose() { G.scene.remove(this.mesh); this.mesh.traverse((o) => { if (o.geometry && o.geometry.type === 'BoxGeometry') o.geometry.dispose(); }); }
}

export class EntityManager {
  constructor(scene) {
    this.mobs = []; this.projs = []; this.drops = [];
    this.particles = new Particles(scene);
    this.spawnT = 2; this.discT = 1; this.spawnedMarkers = new Set(); this.npcs = {};
    this.dragonT = 25;
    Events.on('chunkGenerated', (c) => this.onChunk(c));
    Events.on('chestBroken', (x, y, z, inv) => { for (const s of inv) if (s) this.addDrop(s, x + 0.5, y + 0.5, z + 0.5); });
  }
  npcPos(role) { const n = this.npcs[role]; return n ? n.pos : null; }
  onChunk(c) {
    for (const m of c.markers) {
      const key = `${m.type}:${m.x},${m.y},${m.z}`;
      if (this.spawnedMarkers.has(key)) continue;
      if (m.type === 'npc') { this.spawnedMarkers.add(key); const mob = this.spawn('npc_' + m.role, m.x + 0.5, m.y, m.z + 0.5, { persistent: true }); this.npcs[m.role] = mob; }
      if ((m.type === 'spawn' || m.type === 'boss') && !G.state.cleared.includes(m.dungeon)) {
        this.spawnedMarkers.add(key);
        this.spawn(m.type === 'boss' ? 'draugr_lord' : m.kind, m.x + 0.5, m.y, m.z + 0.5, { persistent: true, dungeon: m.dungeon });
      }
    }
  }
  spawn(kind, x, y, z, opts) { const m = new Mob(kind, x, y, z, opts); this.mobs.push(m); return m; }
  addDrop(stack, x, y, z, vel) {
    if (!stack || stack.count <= 0) return;
    const mesh = itemMesh(stack.id); mesh.scale.setScalar(mesh.userData.isCube ? 0.28 : 0.42);
    const g = new THREE.Group(); g.add(mesh); G.scene.add(g);
    const body = { pos: V(x, y, z), vel: vel || V((Math.random() - 0.5) * 3, 4, (Math.random() - 0.5) * 3), w: 0.15, h: 0.3, onGround: false };
    this.drops.push({ stack, body, mesh: g, inner: mesh, age: 0 });
  }
  blockParticles(x, y, z, id, n = 14) {
    const d = BLOCKS[id]; if (!d || !d.tex) return;
    const c = tileAverage(d.tex.side);
    for (let i = 0; i < n; i++) { const k = 0.75 + Math.random() * 0.4; this.particles.add(x + Math.random(), y + Math.random(), z + Math.random(), (Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4, c[0] / 255 * k, c[1] / 255 * k, c[2] / 255 * k, 0.1 + Math.random() * 0.08, 0.5 + Math.random() * 0.5, 16); }
  }
  // ---------- projéteis ----------
  shoot(kind, from, dir, opts = {}) {
    const speed = { arrow: 42, firebolt: 26, icespike: 34, fireball: 22, efire: 18, earrow: 30, dfire: 24 }[kind] * (opts.power || 1);
    const vel = dir.clone().normalize().multiplyScalar(speed);
    let mesh;
    if (kind === 'arrow' || kind === 'earrow') {
      mesh = new THREE.Group(); const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), new THREE.MeshBasicMaterial({ color: 0x8a6a4a })); mesh.add(shaft);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.12), new THREE.MeshBasicMaterial({ color: 0xaaaab4 })); tip.position.z = 0.38; mesh.add(tip);
    } else {
      const col = { firebolt: 0xff7a20, icespike: 0x9ae0ff, fireball: 0xff4a10, efire: 0xff6a10, dfire: 0xff5a00 }[kind];
      const s = kind === 'fireball' || kind === 'dfire' ? 0.45 : kind === 'icespike' ? 0.18 : 0.28;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, kind === 'icespike' ? 0.8 : s), new THREE.MeshBasicMaterial({ color: col }));
    }
    mesh.position.copy(from); G.scene.add(mesh);
    this.projs.push(Object.assign({ kind, pos: from.clone(), vel, mesh, life: 6, grav: kind === 'arrow' || kind === 'earrow' ? 18 : 0, stuck: false, owner: 'player' }, opts));
  }
  updateProjectiles(dt) {
    const P = G.player;
    for (const p of this.projs) {
      p.life -= dt;
      if (p.stuck) { continue; }
      p.vel.y -= p.grav * dt;
      const step = p.vel.clone().multiplyScalar(dt); const n = Math.ceil(step.length() / 0.3); const s = step.clone().divideScalar(n);
      let hit = false;
      for (let k = 0; k < n && !hit; k++) {
        p.pos.add(s);
        const bx = Math.floor(p.pos.x), by = Math.floor(p.pos.y), bz = Math.floor(p.pos.z);
        const bid = G.world.getBlock(bx, by, bz);
        // criaturas
        if (p.owner === 'player' || p.owner === 'ally') {
          for (const m of this.mobs) {
            if (!m.alive || m.def.npc || m.def.ally) continue;
            const r = m.def.w + 0.25;
            if (Math.abs(p.pos.x - m.pos.x) < r && Math.abs(p.pos.z - m.pos.z) < r && p.pos.y > m.pos.y - 0.2 && p.pos.y < m.pos.y + m.def.h + 0.2) { this.projectileHit(p, m); hit = true; break; }
          }
        } else if (P && !P.dead) {
          if (Math.abs(p.pos.x - P.pos.x) < 0.5 && Math.abs(p.pos.z - P.pos.z) < 0.5 && p.pos.y > P.pos.y - 0.1 && p.pos.y < P.pos.y + 1.9) { this.projectileHitPlayer(p); hit = true; }
        }
        if (!hit && bid > 0 && (IS_SOLID[bid] || BLOCKS[bid].liquid)) {
          hit = true;
          if (p.kind === 'arrow' || p.kind === 'earrow') {
            p.pos.sub(s); p.stuck = true; p.life = 8;
            if (bid === B.target && p.owner === 'player') { addXP(P, 'archery', 3 + p.power * 3); G.ui.notify('Na mosca! +Arquearia', '#a0c070'); }
          } else this.explode(p);
        }
      }
      if (hit && !p.stuck) p.life = 0;
      p.mesh.position.copy(p.pos);
      if (!p.stuck) { p.mesh.lookAt(p.pos.clone().add(p.vel)); }
      if (p.kind !== 'arrow' && p.kind !== 'earrow' && !p.stuck) {
        const c = { firebolt: [1, 0.5, 0.1], fireball: [1, 0.35, 0.05], efire: [1, 0.4, 0.1], dfire: [1, 0.3, 0], icespike: [0.6, 0.9, 1] }[p.kind];
        for (let i = 0; i < 2; i++) this.particles.add(p.pos.x, p.pos.y, p.pos.z, (Math.random() - 0.5), (Math.random() - 0.5) + 0.5, (Math.random() - 0.5), c[0], c[1], c[2], 0.15, 0.4, -1);
      }
    }
    for (const p of this.projs) if (p.life <= 0) { G.scene.remove(p.mesh); }
    this.projs = this.projs.filter((p) => p.life > 0);
  }
  explode(p) {
    const fire = p.kind !== 'icespike';
    this.particles.burst(p.pos, fire ? '#ff7a20' : '#a0e8ff', p.kind === 'fireball' || p.aoe ? 40 : 14, p.kind === 'fireball' ? 7 : 4, 0.2, 0.6, 2);
    if ((p.kind === 'fireball' || p.aoe) && p.owner === 'player') {
      G.audio.play('explode');
      const r = p.kind === 'fireball' ? 4.5 : 2.5;
      for (const m of this.mobs) if (m.alive && !m.def.npc && !m.def.ally && m.center().distanceTo(p.pos) < r && m !== p.hitMob) this.damage(m, p.dmg * 0.7, { type: 'fire', school: 'destruction', from: p.pos });
    } else if (p.kind === 'dfire' && G.player && G.player.pos.distanceTo(p.pos) < 3.5) G.player.takeDamage(p.dmg * 0.6, { type: 'fire', from: p.pos });
  }
  projectileHit(p, m) {
    if (p.owner === 'player') {
      if (p.kind === 'arrow') {
        const P = G.player; let dmg = p.dmg; let crit = Math.random() < (hasPerk(P, 'arch3') ? 0.3 : 0.05);
        if (!m.aware && m.def.hostile) { dmg *= hasPerk(P, 'stealth2') ? 3 : 2; G.ui.notify('Ataque furtivo!', '#9ab0d0'); addXP(P, 'stealth', 4); }
        if (crit) dmg *= 1.5;
        this.damage(m, dmg, { type: 'phys', from: p.pos, knock: p.vel.clone().normalize().multiplyScalar(4), skill: 'archery' });
      } else {
        p.hitMob = m;
        this.damage(m, p.dmg, { type: p.kind === 'icespike' ? 'frost' : 'fire', school: 'destruction', from: p.pos, knock: p.vel.clone().normalize().multiplyScalar(3) });
        this.explode(p);
      }
    }
  }
  projectileHitPlayer(p) {
    const type = p.kind === 'earrow' ? 'phys' : 'fire';
    G.player.takeDamage(p.dmg, { type, from: p.pos, knock: p.vel.clone().normalize().multiplyScalar(4), projectile: true, source: p.src });
    if (type === 'fire') this.particles.burst(p.pos, '#ff7a20', 12, 3, 0.18, 0.5, 2);
  }
  // ---------- dano ----------
  damage(m, amount, o = {}) {
    if (!m.alive || m.def.npc) return;
    const P = G.player;
    if ((o.type === 'fire') && m.def.fireImmune) amount *= 0.2;
    if (o.type === 'fire' && m.kind === 'troll') amount *= 1.5;
    if (o.school === 'destruction') { amount *= 1 + skillLvl(P, 'destruction') * 0.005 + (hasPerk(P, 'dest1') ? 0.25 : 0); addXP(P, 'destruction', amount * 0.12); }
    m.hp -= amount; m.hurtT = 0.25; m.aware = true;
    if (!m.def.ally) { if (m.state !== 'chase') m.state = m.def.passive ? 'flee' : 'chase'; m.stateT = 0; }
    if (o.type === 'fire') m.burnT = Math.max(m.burnT, 3);
    if (o.type === 'frost') m.slowT = 4;
    if (o.knock && !m.def.boss) { m.body.vel.x += o.knock.x; m.body.vel.z += o.knock.z; m.body.vel.y = Math.max(m.body.vel.y, 3); }
    if (o.skill) addXP(P, o.skill, amount * 0.11);
    if (m.def.ally) return;
    this.particles.burst(m.center(), m.def.undead ? '#e8e2d0' : m.def.ghost ? '#8ac8ff' : '#a01818', 8, 3, 0.1, 0.5, 12);
    G.audio.play('mobhurt');
    G.ui.showTarget(m);
    if (m.hp <= 0) this.kill(m, o);
  }
  kill(m, o) {
    const d = m.def; const P = G.player;
    m.hp = 0; m.dieT = 0.8; G.audio.play('death');
    this.particles.burst(m.center(), d.undead ? '#c8c2b0' : '#6a1010', 25, 4, 0.15, 0.9, 10);
    if (d.ally) return;
    const luck = P.rpg.level * 0.01;
    for (const [k, a, b, ch] of d.drops || []) {
      if (Math.random() > ch) continue;
      let n = a + Math.floor(Math.random() * (b - a + 1)); if (hasPerk(P, 'surv2') && (k === 'leather' || k === 'venison')) n *= 2;
      if (n > 0) this.addDrop(makeStack(k, n), m.pos.x, m.pos.y + 0.5, m.pos.z);
    }
    if (d.gold) { const g = d.gold[0] + Math.floor(Math.random() * (d.gold[1] - d.gold[0] + 1)); if (g > 0) { P.gold += g; G.ui.notify(`+${g} ouro`, '#f2c62e'); } }
    if (d.gear && Math.random() < d.gear) {
      const tier = clamp(Math.floor(P.rpg.level / 5), 0, 3); const mats = ['iron', 'steel', 'ori', 'dragon'];
      const pool = ['sword', 'dagger', 'greatsword', 'hammer', 'helmet', 'chest', 'legs', 'boots', 'bow'];
      let cls = pool[Math.floor(Math.random() * pool.length)]; const mat = mats[clamp(tier + (d.boss ? 1 : 0) - (Math.random() < 0.4 ? 1 : 0), 0, 3)];
      let key = `${cls}_${mat}`; if (I[key] === undefined) key = `sword_${mat}`;
      this.addDrop(rollGear(key, Math.random, (d.gearLuck || 0.15) + luck, d.boss ? 2 : 0), m.pos.x, m.pos.y + 0.8, m.pos.z);
    }
    if (d.tome && Math.random() < d.tome) { const t = ['tome_firebolt', 'tome_icespike', 'tome_lightning', 'tome_fastheal', 'tome_magelight', 'tome_ward'][Math.floor(Math.random() * 6)]; this.addDrop(makeStack(t, 1), m.pos.x, m.pos.y + 0.8, m.pos.z); }
    const soulCh = (d.undead ? 0.12 : 0.04) * (hasPerk(P, 'ench2') ? 2 : 1) + (o && o.soul ? o.soul / 100 : 0);
    if (!d.boss && Math.random() < soulCh) this.addDrop(makeStack('soul_gem', 1), m.pos.x, m.pos.y + 0.6, m.pos.z);
    G.quests.event('kill', m.kind);
    if (m.kind === 'draugr_lord' || m.kind === 'draugr' || m.kind === 'skeleton') G.quests.event('kill', 'draugr_any');
    if (d.boss) {
      G.quests.event('boss', m.kind);
      G.ui.banner(d.name + ' derrotado!', 'Vitória'); G.audio.play('questdone');
      if (m.kind === 'dragon') { P.rpg.perkPoints++; G.ui.banner('Você absorveu a alma do dragão!', '+1 ponto de talento'); }
      if (m.dungeon) { if (!G.state.cleared.includes(m.dungeon)) G.state.cleared.push(m.dungeon); G.quests.event('clear', m.dungeon); }
    }
  }
  raycast(origin, dir, maxDist, filter) {
    let best = null, bt = maxDist;
    for (const m of this.mobs) {
      if (!m.alive || m.sleeping) continue; if (filter && !filter(m)) continue;
      const w = m.def.w + 0.1; const min = [m.pos.x - w, m.pos.y, m.pos.z - w], max = [m.pos.x + w, m.pos.y + m.def.h, m.pos.z + w];
      let t0 = 0, t1 = bt; const o = [origin.x, origin.y, origin.z], dd = [dir.x, dir.y, dir.z]; let ok = true;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(dd[a]) < 1e-9) { if (o[a] < min[a] || o[a] > max[a]) { ok = false; break; } continue; }
        let ta = (min[a] - o[a]) / dd[a], tb = (max[a] - o[a]) / dd[a]; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < bt) { bt = t0; best = m; }
    }
    return best ? { mob: best, t: bt } : null;
  }
  hostilesNear(p, r) { return this.mobs.filter((m) => m.alive && m.def.hostile && m.pos.distanceTo(p) < r); }
  lineOfSight(a, b) {
    const d = b.clone().sub(a); const len = d.length(); d.divideScalar(len);
    for (let t = 0.5; t < len; t += 0.5) { const p = a.clone().addScaledVector(d, t); const id = G.world.getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)); if (id > 0 && BLOCKS[id].opaque) return false; }
    return true;
  }

  // ---------- spawn natural ----------
  naturalSpawn() {
    const P = G.player; const W = G.world;
    let hostile = 0, passive = 0; for (const m of this.mobs) { if (m.persistent) continue; if (m.def.passive) passive++; else if (m.def.hostile) hostile++; }
    const night = G.sky.isNight();
    for (let attempt = 0; attempt < 3; attempt++) {
      const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 30;
      const x = Math.floor(P.pos.x + Math.cos(a) * r), z = Math.floor(P.pos.z + Math.sin(a) * r);
      if (Math.hypot(x, z) < 52) continue; // vila é zona segura
      const top = W.topY(x, z); if (top <= 0) continue;
      const cave = Math.random() < 0.35 && P.pos.y < top - 6;
      let y;
      if (cave) {
        y = Math.floor(P.pos.y + (Math.random() - 0.5) * 16); if (y < 6 || y >= top - 4) continue;
        if (W.getBlock(x, y, z) !== 0 || W.getBlock(x, y + 1, z) !== 0 || !W.isSolid(x, y - 1, z)) continue;
        if (W.getLight(x, y, z).block > 4 || W.getLight(x, y, z).sky > 6) continue;
      } else {
        y = top + 1; const g = W.getBlock(x, top, z); if (g <= 0 || BLOCKS[g].liquid || g === B.leaves_oak || g === B.leaves_pine || g === B.leaves_birch) continue;
        if (W.getBlock(x, y, z) > 0 && IS_SOLID[W.getBlock(x, y, z)]) continue;
        if (W.getLight(x, y, z).block > 8) continue;
      }
      const bio = W.biomeAt(x, z);
      let pool;
      if (cave) pool = [['draugr', 3], ['skeleton', 2], ['spider', 3]];
      else if (night) {
        pool = { [BI.PEAKS]: [['troll', 2], ['wolf', 2], ['draugr', 2]], [BI.TUNDRA]: [['troll', 1], ['wolf', 3], ['draugr', 2], ['skeleton', 1]], [BI.ASH]: [['ashspawn', 4], ['skeleton', 1]], [BI.MARSH]: [['spider', 3], ['draugr', 2]] }[bio] || [['draugr', 3], ['skeleton', 2], ['wolf', 2], ['spider', 1]];
      } else {
        pool = { [BI.MEADOW]: [['elk', 5], ['wolf', 1], ['bandit', 1.2], ['bandit_mage', 0.4]], [BI.FOREST]: [['elk', 4], ['wolf', 2], ['spider', 0.5]], [BI.PINE]: [['elk', 3], ['wolf', 3]], [BI.TUNDRA]: [['elk', 2], ['wolf', 2], ['bandit', 1.5], ['bandit_mage', 0.6], ['troll', 0.4]], [BI.PEAKS]: [['troll', 1], ['wolf', 1]], [BI.MARSH]: [['spider', 2], ['elk', 1]], [BI.ASH]: [['ashspawn', 2]], [BI.BEACH]: [['elk', 1]] }[bio] || [['elk', 1]];
      }
      let tot = 0; for (const [, w] of pool) tot += w; let pick = Math.random() * tot, kind = pool[0][0];
      for (const [k, w] of pool) { pick -= w; if (pick <= 0) { kind = k; break; } }
      const d = MOBS[kind];
      if (d.passive && passive >= 6) continue; if (d.hostile && hostile >= 12) continue;
      const pack = kind === 'wolf' ? 1 + Math.floor(Math.random() * 3) : kind === 'elk' ? 1 + Math.floor(Math.random() * 2) : 1;
      for (let i = 0; i < pack; i++) this.spawn(kind, x + 0.5 + i * 0.7, y, z + 0.5);
      break;
    }
  }
  questSpawns(dt) {
    const Q = G.quests, P = G.player;
    const troll = Q.active.find((q) => q.id === 'mq7');
    if (troll && troll.target && !troll.spawned && !this.mobs.some((m) => m.kind === 'troll_king')) {
      const t = troll.target; if (Math.hypot(t.x - P.pos.x, t.z - P.pos.z) < 48) { const y = G.world.topY(t.x, t.z); if (y > 0) { this.spawn('troll_king', t.x + 0.5, y + 1, t.z + 0.5, { persistent: true }); this.spawn('troll', t.x + 3.5, y + 1, t.z + 0.5); troll.spawned = true; G.ui.banner('Troll Ancestral', 'O chão treme...'); } }
    }
    const dq = Q.active.find((q) => q.id === 'mq8');
    if (dq && !this.mobs.some((m) => m.kind === 'dragon' && m.alive)) {
      const L = G.world.getLight(Math.floor(P.pos.x), Math.floor(P.pos.y + 1), Math.floor(P.pos.z));
      if (L.sky >= 13) { this.dragonT -= dt; if (this.dragonT <= 0) { this.dragonT = 40; const a = Math.random() * 6.28; this.spawn('dragon', P.pos.x + Math.cos(a) * 70, P.pos.y + 40, P.pos.z + Math.sin(a) * 70, { persistent: true }); G.ui.banner('Um dragão se aproxima!', 'Prepare-se para o combate'); G.audio.play('dragon'); } }
    }
    // dragões selvagens raros em níveis altos
    if (!dq && P.rpg.level >= 10 && G.sky.isNight() === false && Math.random() < dt * 0.0006 && !this.mobs.some((m) => m.kind === 'dragon')) {
      const a = Math.random() * 6.28; this.spawn('dragon', P.pos.x + Math.cos(a) * 80, P.pos.y + 45, P.pos.z + Math.sin(a) * 80, { persistent: false }); G.audio.play('dragon'); G.ui.banner('Um dragão cruza os céus!', '');
    }
  }
  checkDiscovery() {
    const P = G.player;
    for (const d of G.world.gen.dungeonsAround(P.pos.x, P.pos.z, 1)) {
      if (G.state.discovered.includes(d.id)) continue;
      if (Math.hypot(d.entrance.x - P.pos.x, d.entrance.z - P.pos.z) < 16) { G.state.discovered.push(d.id); G.ui.banner('Local descoberto', d.name); G.audio.play('discover'); addXP(P, 'survival', 5); }
    }
  }

  // ---------- atualização ----------
  update(dt) {
    const P = G.player; const W = G.world;
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 1.2; this.naturalSpawn(); }
    this.discT -= dt; if (this.discT <= 0) { this.discT = 1; this.checkDiscovery(); }
    this.questSpawns(dt);
    const dayl = G.sky.daylight;
    for (const m of this.mobs) {
      const dist = m.pos.distanceTo(P.pos);
      if (m.dieT !== undefined) {
        m.dieT -= dt; m.mesh.rotation.z = Math.min(Math.PI / 2, (0.8 - m.dieT) * 4);
        if (m.dieT <= 0) m.remove = true; continue;
      }
      if (!m.persistent && dist > 96) { m.remove = true; continue; }
      if (m.life !== Infinity) { m.life -= dt; if (m.life <= 0) { this.particles.burst(m.center(), '#8ac8ff', 20, 3, 0.15, 0.8, 0); m.remove = true; continue; } }
      const sleep = dist > (m.def.fly ? 200 : 72) || W.getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y), Math.floor(m.pos.z)) === -1;
      m.sleeping = sleep; m.mesh.visible = !sleep; if (sleep) continue;
      this.updateMob(m, dt, dist);
      // luz e animação
      const L = W.getLight(Math.floor(m.pos.x), Math.floor(m.pos.y + 1), Math.floor(m.pos.z));
      const br = Math.max(Math.pow(0.82, 15 - L.sky) * dayl, Math.pow(0.82, 15 - L.block), 0.08 + (P.nightEye ? 0.4 : 0));
      for (const mat of m.mats) { if (m.hurtT > 0) mat.color.setRGB(1, 0.35, 0.35); else if (m.burnT > 0) mat.color.setRGB(br * 1.2, br * 0.7, br * 0.4); else if (m.slowT > 0) mat.color.setRGB(br * 0.6, br * 0.8, br * 1.2); else mat.color.setScalar(m.def.ghost ? 1 : br); }
      m.mesh.position.copy(m.pos); m.mesh.rotation.y = m.yaw;
    }
    for (const m of this.mobs) if (m.remove) { m.dispose(); if (G.ui.target === m) G.ui.showTarget(null); }
    this.mobs = this.mobs.filter((m) => !m.remove);
    this.updateProjectiles(dt);
    this.updateDrops(dt);
    this.particles.update(dt);
  }
  updateMob(m, dt, dist) {
    const d = m.def, P = G.player, W = G.world, b = m.body;
    m.hurtT -= dt; m.attackCD -= dt; m.stateT += dt; m.shootCD -= dt; m.animT += dt;
    if (m.burnT > 0) { m.burnT -= dt; if (Math.random() < dt * 3) this.damage(m, 2, { type: 'fire' }); if (Math.random() < 0.3) this.particles.add(m.pos.x + (Math.random() - 0.5) * 0.6, m.pos.y + Math.random() * d.h, m.pos.z + (Math.random() - 0.5) * 0.6, 0, 1.5, 0, 1, 0.5, 0.1, 0.12, 0.4, 0); if (!m.alive) return; }
    if (m.slowT > 0) m.slowT -= dt;
    if (d.regen && m.hp < m.maxHp && m.burnT <= 0) m.hp = Math.min(m.maxHp, m.hp + d.regen * dt);
    if (d.fly) return this.updateDragon(m, dt, dist);
    // escolha de alvo
    let target = null;
    if (d.ally) {
      let best = 16; for (const o of this.mobs) if (o.alive && o.def.hostile && !o.sleeping) { const dd = o.pos.distanceTo(m.pos); if (dd < best) { best = dd; target = o; } }
      if (!target && dist > 4) { m.state = 'follow'; }
    } else if (d.hostile) {
      // aliados (lobos) também são alvos
      target = P;
      if (!m.aware) {
        let range = (G.sky.isNight() ? 12 : 18) * P.detectMult();
        if (dist < range && (dist < 3 || this.lineOfSight(m.center(), P.eye()))) { m.aware = true; m.state = 'chase'; if (P.sneaking) G.ui.notify('Você foi detectado!', '#c0a0a0'); }
        else if (P.sneaking && dist < 14) P.stealthXP += dt;
      }
      for (const o of this.mobs) if (o.def.ally && o.alive && o.pos.distanceTo(m.pos) < Math.min(dist, 8)) { target = o; m.aware = true; }
      if (!m.aware || P.dead) target = null;
    }
    let speed = d.speed * (m.slowT > 0 ? 0.5 : 1);
    let move = null;
    if (d.npc) {
      if (dist < 6) { m.targetYaw = Math.atan2(P.pos.x - m.pos.x, P.pos.z - m.pos.z); }
      else if (m.stateT > 4) { m.stateT = 0; m.wander = Math.random() < 0.5 ? V(m.home.x + (Math.random() - 0.5) * 6, 0, m.home.z + (Math.random() - 0.5) * 6) : null; }
      if (m.wander && dist >= 6) { move = m.wander.clone().sub(m.pos); move.y = 0; if (move.length() < 0.5) m.wander = null; speed = d.speed; }
    } else if (d.passive) {
      if (m.state === 'flee' || (dist < 7 && !P.sneaking)) { m.state = 'flee'; move = m.pos.clone().sub(P.pos); move.y = 0; speed *= 1.3; if (m.stateT > 6 && dist > 16) { m.state = 'idle'; m.stateT = 0; } }
    } else if (target) {
      const tp = target.pos || target; const tdist = Math.hypot(tp.x - m.pos.x, tp.z - m.pos.z);
      m.targetYaw = Math.atan2(tp.x - m.pos.x, tp.z - m.pos.z);
      const ranged = d.ranged && !(d.melee && tdist < 4);
      if (ranged) {
        if (tdist > 14) move = V(tp.x - m.pos.x, 0, tp.z - m.pos.z); else if (tdist < 6) move = V(m.pos.x - tp.x, 0, m.pos.z - tp.z);
        if (m.shootCD <= 0 && tdist < 24 && this.lineOfSight(m.center(), target === P ? P.eye() : target.center())) {
          m.shootCD = d.ranged === 'arrow' ? 2.2 : 2.8;
          const from = m.center().add(V(0, 0.4, 0)); const to = target === P ? P.eye().add(V(0, -0.3, 0)) : target.center();
          const dir = to.clone().sub(from); if (d.ranged === 'arrow') dir.y += dir.length() * 0.04;
          dir.x += (Math.random() - 0.5) * 0.06 * dir.length(); dir.z += (Math.random() - 0.5) * 0.06 * dir.length();
          this.shoot(d.ranged === 'arrow' ? 'earrow' : 'efire', from, dir, { owner: 'enemy', dmg: m.dmg * (d.ranged === 'arrow' ? 1 : 1.2), src: m });
          G.audio.play(d.ranged === 'arrow' ? 'bow' : 'fire');
          if (m.parts.armR) m.parts.armR.rotation.x = -1.5;
        }
      } else {
        const reach = d.reach || 2;
        if (tdist > reach * 0.8) move = V(tp.x - m.pos.x, 0, tp.z - m.pos.z);
        if (m.windup > 0) {
          m.windup -= dt; speed *= 0.3;
          if (m.windup <= 0) {
            const ty = (target.pos || target).y;
            if (tdist <= reach + 0.4 && Math.abs(ty - m.pos.y) < 2.5) {
              if (target === P) { P.takeDamage(m.dmg, { type: 'phys', from: m.pos, knock: V(Math.sin(m.yaw), 0, Math.cos(m.yaw)).multiplyScalar(d.boss ? 10 : 5), source: m, poison: d.poison }); }
              else this.damage(target, m.dmg, { type: 'phys', from: m.pos });
            }
            m.attackCD = d.boss ? 1.3 : 1.1 + Math.random() * 0.5;
          }
        } else if (tdist <= reach && m.attackCD <= 0) { m.windup = d.boss ? 0.55 : 0.4; }
      }
      // habilidades de chefe
      if (d.boss) {
        m.special -= dt;
        if (m.special <= 0 && tdist < 9) {
          m.special = 9 + Math.random() * 4;
          if (m.kind === 'draugr_lord' || m.kind === 'troll_king') {
            G.audio.play('roar'); this.particles.burst(m.center(), m.kind === 'draugr_lord' ? '#a0d8ff' : '#ffffff', 50, 9, 0.2, 0.6, 0);
            G.ui.notify(m.kind === 'draugr_lord' ? '"FUS... RO!" — o Senhor brada uma Palavra de Poder!' : 'O Troll golpeia o chão!', '#ff9a6a');
            if (target === P && tdist < 9) P.takeDamage(m.dmg * 0.6, { type: 'phys', from: m.pos, knock: V(P.pos.x - m.pos.x, 0, P.pos.z - m.pos.z).normalize().multiplyScalar(16), unblockable: m.kind === 'draugr_lord' });
          }
        }
        if (m.kind === 'draugr_lord' && m.phase === 0 && m.hp < m.maxHp * 0.5) {
          m.phase = 1; G.ui.notify('Os mortos respondem ao chamado!', '#a0d8ff');
          for (let i = 0; i < 3; i++) this.spawn(i === 2 ? 'skeleton' : 'draugr', m.pos.x + Math.cos(i * 2) * 3, m.pos.y + 0.5, m.pos.z + Math.sin(i * 2) * 3, { persistent: true, dungeon: m.dungeon });
        }
      }
    } else if (d.ally && m.state === 'follow') {
      move = V(P.pos.x - m.pos.x, 0, P.pos.z - m.pos.z); m.targetYaw = Math.atan2(move.x, move.z);
      if (dist > 30) { m.pos.set(P.pos.x + 1, P.pos.y, P.pos.z + 1); }
    } else {
      // vagar
      if (m.stateT > 3 + Math.random() * 4) { m.stateT = 0; m.wander = Math.random() < 0.6 ? Math.random() * Math.PI * 2 : null; }
      if (m.wander !== null && m.wander !== undefined) { move = V(Math.sin(m.wander), 0, Math.cos(m.wander)); speed *= 0.4; }
    }
    if (move && move.lengthSq() > 0.01) { move.normalize(); m.targetYaw = m.state === 'flee' || (d.ranged && move.dot(V(Math.sin(m.targetYaw), 0, Math.cos(m.targetYaw))) < 0) ? m.targetYaw : Math.atan2(move.x, move.z); if (m.state === 'flee') m.targetYaw = Math.atan2(move.x, move.z); }
    let dy = m.targetYaw - m.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; m.yaw += dy * Math.min(1, dt * 8);
    // física
    const inWater = inBlock(W, b, B.water);
    const ax = move ? move.x * speed : 0, az = move ? move.z * speed : 0;
    const k = b.onGround ? 12 : 3;
    b.vel.x += (ax - b.vel.x) * Math.min(1, dt * k); b.vel.z += (az - b.vel.z) * Math.min(1, dt * k);
    if (inWater) { b.vel.y = Math.min(b.vel.y + 18 * dt, 2.5); b.vel.y -= 6 * dt; } else b.vel.y -= 28 * dt;
    b.stepUp = false; moveBody(W, b, dt);
    if ((b.stepUp || b.hitH) && b.onGround && move) b.vel.y = 8.2;
    if (inBlock(W, b, B.lava) && !d.fireImmune) { this.damage(m, 20 * dt, { type: 'fire' }); }
    if (m.pos.y < -10) m.remove = true;
    // animação
    const sp = Math.hypot(b.vel.x, b.vel.z); const sw = Math.sin(m.animT * 9) * Math.min(1, sp / 2) * 0.8;
    const p = m.parts;
    if (p.legL) { p.legL.rotation.x = sw; p.legR.rotation.x = -sw; }
    if (p.armL) { p.armL.rotation.x = -sw * 0.8; p.armR.rotation.x = m.windup > 0 ? -2.4 + m.windup : (m.attackCD > 0.7 ? -0.6 : sw * 0.8); if (d.ranged && d.ranged !== 'arrow' && m.shootCD > 2) p.armL.rotation.x = -1.4; }
    if (p.legFL) { p.legFL.rotation.x = sw; p.legBR.rotation.x = sw; p.legFR.rotation.x = -sw; p.legBL.rotation.x = -sw; }
    if (p.tail) p.tail.rotation.z = Math.sin(m.animT * 6) * 0.3;
    if (p.head) p.head.rotation.x = m.windup > 0 ? 0.3 : 0;
    for (let i = 0; i < 4; i++) { const L = p['leg' + i + 'L'], R = p['leg' + i + 'R']; if (L) { L.rotation.x = Math.sin(m.animT * 14 + i) * 0.4 * Math.min(1, sp); R.rotation.x = -Math.sin(m.animT * 14 + i) * 0.4 * Math.min(1, sp); } }
  }
  updateDragon(m, dt, dist) {
    const P = G.player; const b = m.body; m.flyT += dt;
    const tp = P.pos.clone();
    if (!m.mode) { m.mode = 'circle'; m.modeT = 8; m.ang = Math.atan2(m.pos.z - tp.z, m.pos.x - tp.x); }
    m.modeT -= dt;
    let goal;
    if (m.mode === 'circle') {
      m.ang += dt * 0.45; goal = V(tp.x + Math.cos(m.ang) * 34, tp.y + 22, tp.z + Math.sin(m.ang) * 34);
      if (m.modeT <= 0) { m.mode = Math.random() < 0.55 ? 'breath' : 'land'; m.modeT = m.mode === 'breath' ? 6 : 9; }
      if (m.shootCD <= 0 && dist < 60) { m.shootCD = 2.5; const from = m.pos.clone().add(V(0, 1, 0)); this.shoot('dfire', from, P.eye().sub(from), { owner: 'enemy', dmg: m.dmg * 0.7 }); G.audio.play('fire'); }
    } else if (m.mode === 'breath') {
      const dir = tp.clone().sub(m.pos); dir.y = 0; dir.normalize();
      goal = V(tp.x - dir.x * 10, tp.y + 9, tp.z - dir.z * 10);
      if (dist < 22) {
        const head = m.pos.clone().add(V(Math.sin(m.yaw) * 5, 0.5, Math.cos(m.yaw) * 5));
        const to = P.eye().sub(head).normalize();
        for (let i = 0; i < 6; i++) { const s = 14 + Math.random() * 8; this.particles.add(head.x, head.y, head.z, to.x * s + (Math.random() - 0.5) * 3, to.y * s + (Math.random() - 0.5) * 3, to.z * s + (Math.random() - 0.5) * 3, 1, 0.3 + Math.random() * 0.4, 0, 0.35, 0.9, -2); }
        if (Math.random() < dt * 4) P.takeDamage(m.dmg * 0.35, { type: 'fire', from: m.pos, unblockable: false });
        if (m.parts.jaw) m.parts.jaw.rotation.x = 0.4;
      }
      if (m.modeT <= 0) { m.mode = 'circle'; m.modeT = 8 + Math.random() * 5; if (m.parts.jaw) m.parts.jaw.rotation.x = 0; }
    } else if (m.mode === 'land') {
      const dir = tp.clone().sub(m.pos); dir.y = 0; const dd = dir.length(); dir.normalize();
      const gy = G.world.topY(Math.floor(m.pos.x), Math.floor(m.pos.z)) + 1;
      goal = dd > 6 ? V(tp.x - dir.x * 5, gy + 1, tp.z - dir.z * 5) : V(m.pos.x, gy + 1, m.pos.z);
      if (dd < 7 && m.attackCD <= 0 && Math.abs(m.pos.y - P.pos.y) < 5) { m.attackCD = 1.6; P.takeDamage(m.dmg, { type: 'phys', from: m.pos, knock: dir.clone().multiplyScalar(10) }); if (m.parts.jaw) m.parts.jaw.rotation.x = 0.6; G.audio.play('roar'); }
      if (m.attackCD < 1.2 && m.parts.jaw) m.parts.jaw.rotation.x = 0;
      if (m.modeT <= 0) { m.mode = 'circle'; m.modeT = 10; }
    }
    const to = goal.sub(m.pos); const dd = to.length();
    const spd = m.mode === 'land' ? 9 : m.def.speed;
    const desired = dd > 0.1 ? to.multiplyScalar(Math.min(spd, dd * 2) / dd) : V();
    b.vel.lerp(desired, Math.min(1, dt * 1.5));
    m.pos.addScaledVector(b.vel, dt);
    const ground = G.world.topY(Math.floor(m.pos.x), Math.floor(m.pos.z));
    if (m.pos.y < ground + 1.5) m.pos.y = ground + 1.5;
    const hv = Math.hypot(b.vel.x, b.vel.z); if (hv > 0.5) m.targetYaw = Math.atan2(b.vel.x, b.vel.z);
    if (m.mode === 'land' && dist < 12) m.targetYaw = Math.atan2(tp.x - m.pos.x, tp.z - m.pos.z);
    let dy = m.targetYaw - m.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; m.yaw += dy * Math.min(1, dt * 2.5);
    const flap = m.mode === 'land' && m.pos.y < ground + 3 ? 0.1 : Math.sin(m.flyT * 4) * 0.7;
    if (m.parts.wingL) { m.parts.wingL.rotation.z = flap; m.parts.wingR.rotation.z = -flap; }
    for (let i = 0; i < 4; i++) if (m.parts['tail' + i]) m.parts['tail' + i].rotation.y = Math.sin(m.flyT * 2 + i) * 0.15;
    m.mesh.rotation.x = 0;
  }
  updateDrops(dt) {
    const P = G.player;
    for (const d of this.drops) {
      d.age += dt; const b = d.body;
      const dist = b.pos.distanceTo(P.pos.clone().add(V(0, 0.8, 0)));
      if (d.age > 0.6 && dist < 2.8 && !P.dead) {
        if (dist < 1.2) { if (P.giveItem(d.stack, true)) { d.remove = true; G.audio.play('pickup'); continue; } }
        else { const dir = P.pos.clone().add(V(0, 0.8, 0)).sub(b.pos).normalize(); b.vel.addScaledVector(dir, dt * 40); }
      }
      b.vel.y -= 20 * dt; b.vel.x *= 1 - Math.min(1, dt * 3); b.vel.z *= 1 - Math.min(1, dt * 3);
      moveBody(G.world, b, dt);
      d.mesh.position.set(b.pos.x, b.pos.y + 0.25 + Math.sin(d.age * 2.5) * 0.08, b.pos.z); d.inner.rotation.y = d.age * 1.5;
      const L = G.world.getLight(Math.floor(b.pos.x), Math.floor(b.pos.y + 0.3), Math.floor(b.pos.z));
      const br = Math.max(Math.pow(0.82, 15 - L.sky) * G.sky.daylight, Math.pow(0.82, 15 - L.block), 0.1);
      d.inner.material.color.setScalar(br);
      if (d.age > 300) d.remove = true;
    }
    for (const d of this.drops) if (d.remove) G.scene.remove(d.mesh);
    this.drops = this.drops.filter((d) => !d.remove);
  }
}
export { itemValue, ITEMS, WH, lerp };
