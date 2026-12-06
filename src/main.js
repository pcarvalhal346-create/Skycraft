// Inicialização, laço principal, entrada, salvamento e menus.
import * as THREE from '../vendor/three.module.min.js';
import { G, Events } from './game.js';
import { World, terrainUniforms, getMaterials, CH } from './world.js';
import { Sky, DAY_SECONDS } from './sky.js';
import { Player, updateBolt } from './player.js';
import { EntityManager } from './entities.js';
import { UI, CONTROLS } from './ui.js';
import { QuestLog } from './rpg.js';
import { Audio } from './audio.js';
import { BLOCKS, B, tileUV } from './blocks.js';
import { makeStack } from './items.js';

THREE.ColorManagement.enabled = false;
const SAVE_KEY = 'skycraft_save_v1', SET_KEY = 'skycraft_settings_v1';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
try { Object.assign(G.settings, JSON.parse(store.get(SET_KEY) || '{}')); } catch { /* sem configurações */ }

// ---------- entrada ----------
const clampD = (v) => Math.max(-200, Math.min(200, v));
class Input {
  constructor() {
    this.keys = new Set(); this.edge = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0;
    this.mouse = { left: false, right: false, leftPressed: false, rightPressed: false };
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (!this.keys.has(e.code)) this.edge.add(e.code); this.keys.add(e.code);
      if (['Space', 'Tab', 'F3', 'KeyF'].includes(e.code) || e.ctrlKey) e.preventDefault();
      onKey(e);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    addEventListener('mousemove', (e) => { if ((G.locked || G.fallbackLook) && G.started && !G.ui.screen) { this.dx += clampD(e.movementX || 0); this.dy += clampD(e.movementY || 0); } });
    addEventListener('mousedown', (e) => { if (!G.locked && !G.fallbackLook) return; if (G.ui.screen) return; if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; } if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; } });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    addEventListener('wheel', (e) => { if (G.locked && !G.ui.screen) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(c) { return this.keys.has(c); }
  pressed(c) { return this.edge.has(c); }
  endFrame() { this.edge.clear(); this.dx = this.dy = 0; this.wheel = 0; this.mouse.leftPressed = this.mouse.rightPressed = false; }
}

function onKey(e) {
  if (!G.started) return;
  const ui = G.ui;
  if (e.code === 'Escape') { if (ui.screen) { if (ui.screen !== 'death') ui.closeScreen(); } return; }
  if (G.player?.dead) return;
  const toggle = (name, fn) => { if (ui.screen === name) ui.closeScreen(); else if (!ui.screen) fn(); };
  if (e.code === 'KeyE') { if (ui.screen && ui.screen !== 'pause') ui.closeScreen(); else if (!ui.screen) ui.openInventory(); }
  if (e.code === 'KeyK' || e.code === 'Tab') toggle('skills', () => ui.openSkills());
  if (e.code === 'KeyJ') toggle('journal', () => ui.openJournal());
  if (e.code === 'KeyM') toggle('map', () => ui.openMap());
  if (e.code === 'F3') document.getElementById('debug').classList.toggle('hidden');
}

// ---------- renderização ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
// em telemóveis a resolução interna fica em 1x (os píxeis do jogo são grandes; poupa fill-rate e bateria)
renderer.setPixelRatio(Math.min(devicePixelRatio, G.mobile ? 1 : 1.5)); renderer.autoClear = false;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(G.settings.fov, 1, 0.08, 1200); camera.rotation.order = 'YXZ';
G.renderer = renderer; G.scene = scene; G.camera = camera;
G.audio = new Audio(); G.state = { cleared: [], discovered: [], monoliths: [], books: [] };
function resize() {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (G.player) { G.player.viewmodel.camera.aspect = camera.aspect; G.player.viewmodel.camera.updateProjectionMatrix(); }
  if (G.entities) G.entities.particles.mesh.material.uniforms.uScale.value = innerHeight * 0.6;
}
addEventListener('resize', resize);

// destaque do bloco e rachaduras
const highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
scene.add(highlight);
const crackGeos = [];
function crackMesh() {
  const mats = getMaterials();
  for (let s = 0; s < 10; s++) { const g = new THREE.BoxGeometry(1.006, 1.006, 1.006); const u = tileUV('crack' + s); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u[2] : u[0], uv.getY(i) ? u[3] : u[1]); crackGeos.push(g); }
  const m = new THREE.Mesh(crackGeos[0], new THREE.MeshBasicMaterial({ map: mats.atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.visible = false; scene.add(m); return m;
}
let crack = null;

G.applySettings = () => {
  camera.fov = G.settings.fov; camera.updateProjectionMatrix(); G.audio.setVolume(G.settings.volume);
  store.set(SET_KEY, JSON.stringify(G.settings));
};
G.requestLock = () => {
  if (G.fallbackLook) return;
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { G.fallbackLook = true; }); } catch { G.fallbackLook = true; }
};
document.addEventListener('pointerlockchange', () => {
  G.locked = document.pointerLockElement === canvas;
  if (!G.locked && G.started && !G.ui.screen && !G.player.dead && !G.fallbackLook) G.ui.openPause();
});
document.addEventListener('pointerlockerror', () => { G.fallbackLook = true; G.ui?.notify('Modo de visão alternativo: mova o mouse sobre a tela para olhar.', '#c0c0c0'); });
canvas.addEventListener('click', () => { G.audio.init(); if (G.started && !G.ui.screen && !G.locked) G.requestLock(); });

// ---------- salvar / carregar ----------
G.save = () => {
  if (!G.started) return;
  const data = { v: 1, seed: G.world.seed, time: G.time, day: G.day, player: G.player.serialize(), world: G.world.serialize(), quests: G.quests.serialize(), state: G.state };
  const ok = store.set(SAVE_KEY, JSON.stringify(data));
  if (!ok) G.ui.notify('Não foi possível salvar (armazenamento indisponível).', '#ff8080');
};
function loadSave() { try { return JSON.parse(store.get(SAVE_KEY) || 'null'); } catch { return null; } }

// ---------- início ----------
const input = new Input();
function startGame(save, seed) {
  document.getElementById('menu').classList.add('hidden');
  const load = document.getElementById('loading'); load.classList.remove('hidden');
  G.audio.init();
  setTimeout(() => {
    if (G.world) G.world.dispose();
    G.world = new World(save ? save.seed : seed, save ? save.world : null); scene.add(G.world.group);
    crack = crackMesh();
    G.sky = new Sky(scene);
    if (save) { G.time = save.time; G.day = save.day; Object.assign(G.state, save.state); }
    G.player = new Player(save ? save.player : null);
    if (!save) {
      G.player.pos.set(0.5, G.world.gen.VY + 2, 4.5); G.player.yaw = 0;
      for (const [k, n] of [['apple', 4], ['torch', 6]]) G.player.giveItem(makeStack(k, n), true);
    }
    G.entities = new EntityManager(scene);
    G.ui = new UI();
    G.quests = new QuestLog(save ? save.quests : null);
    resize();
    let frames = 0;
    const pre = () => {
      const p = G.player.pos; G.world.update(p.x, p.z, 40); frames++;
      const pct = Math.min(99, Math.round(G.world.progress() * 90 + Math.min(frames, 10)));
      document.getElementById('loadPct').textContent = pct + '%';
      if (G.world.ready(p.x, p.z) && frames > 10) {
        load.classList.add('hidden'); G.started = true; G.paused = false;
        if (!save) { G.player.pos.y = G.world.topY(0, 4) + 1.05; }
        G.player.fallStart = G.player.pos.y; input.endFrame();
        G.ui.refreshHotbar(); G.ui.refreshSpell(); G.ui.refreshQuests(); G.ui.refreshBuffs();
        if (!save) { G.ui.banner('Hearthvale', 'Fale com o Ancião Hrodmar (botão direito) — ele está no salão ao norte'); }
        else G.ui.banner('Bem-vindo de volta', `Dia ${G.day}`);
        G.requestLock(); last = performance.now(); requestAnimationFrame(loop);
      } else requestAnimationFrame(pre);
    };
    pre();
  }, 30);
}

// ---------- laço ----------
let last = performance.now(), saveT = 60, fpsAcc = 0, fpsN = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  const P = G.player;
  if (!G.paused) {
    G.time = (G.time + dt / DAY_SECONDS) % 1; if (G.time < dt / DAY_SECONDS) G.day++;
    P.update(dt, input);
    G.entities.update(dt);
    updateBolt(dt);
    saveT -= dt; if (saveT <= 0) { saveT = 60; G.save(); }
  }
  input.endFrame();
  G.world.update(P.pos.x, P.pos.z, G.paused ? 12 : 5);
  G.audio.update(dt);
  // câmera
  const eye = P.eye(); camera.position.copy(eye);
  if (P.shake > 0) { P.shake = Math.max(0, P.shake - dt); camera.position.x += (Math.random() - 0.5) * P.shake * 0.3; camera.position.y += (Math.random() - 0.5) * P.shake * 0.3; }
  const bob = P.body.onGround ? Math.sin(P.bob * 3.2) * 0.04 : 0;
  camera.position.y += bob;
  camera.rotation.set(P.pitch, P.yaw, 0);
  const tf = G.settings.fov * (P.sprinting ? 1.1 : 1) * (P.drawT > 0 ? 1 - Math.min(P.drawT, 1) * 0.12 : 1);
  if (Math.abs(camera.fov - tf) > 0.1) { camera.fov += (tf - camera.fov) * Math.min(1, dt * 10); camera.updateProjectionMatrix(); }
  // destaque
  const t = P.target;
  if (t && !G.ui.screen) {
    const d = BLOCKS[t.id]; const sh = d.shape || (d.cross ? [3, 0, 3, 13, 13, 13] : null);
    highlight.visible = true;
    if (sh) { highlight.scale.set((sh[3] - sh[0]) / 16 + 0.004, (sh[4] - sh[1]) / 16 + 0.004, (sh[5] - sh[2]) / 16 + 0.004); highlight.position.set(t.x + (sh[0] + sh[3]) / 32, t.y + (sh[1] + sh[4]) / 32, t.z + (sh[2] + sh[5]) / 32); }
    else { highlight.scale.set(1, 1, 1); highlight.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5); }
  } else highlight.visible = false;
  if (P.mining && P.mining.p > 0 && isFinite(P.mining.t)) { crack.visible = true; crack.geometry = crackGeos[Math.min(9, Math.floor(P.mining.p * 10))]; crack.position.set(P.mining.x + 0.5, P.mining.y + 0.5, P.mining.z + 0.5); } else if (crack) crack.visible = false;
  // luz dinâmica (tocha na mão / luz mágica) e visão noturna
  const h = P.held(); const lightItem = h && (h.id === B.torch || h.id === B.lumen || h.id === B.campfire);
  const lightBuff = P.buffs.some((b) => b.mods && b.mods.light);
  terrainUniforms.uDynPos.value.copy(eye); terrainUniforms.uDynRadius.value = lightBuff ? 15 : lightItem ? 10 : 0;
  terrainUniforms.uNight.value = P.nightEye ? 1 : 0;
  terrainUniforms.uTime.value = now / 1000;
  G.sky.update(dt, camera, P.underwater);
  document.getElementById('underwater').style.opacity = P.underwater ? 1 : 0;
  // render
  renderer.info.reset(); // estatísticas do frame inteiro (mundo + mão), visíveis no F3
  renderer.clear(); renderer.render(scene, camera); renderer.clearDepth();
  if (!G.ui.screen || G.ui.screen === 'pause') renderer.render(P.viewmodel.scene, P.viewmodel.camera);
  G.ui.updateHUD(dt);
}

// ---------- menu principal ----------
function menu() {
  const save = loadSave();
  const m = document.getElementById('menu');
  m.innerHTML = `<div class="menuBox"><h1>SKYCRAFT</h1><div class="sub">Crônicas do Norte</div>
    ${save ? `<button id="mContinue">Continuar <small>(Dia ${save.day}, Nível ${save.player.rpg.level})</small></button>` : ''}
    <div class="newRow"><input id="mSeed" placeholder="Semente (opcional)"><button id="mNew">Novo Mundo</button></div>
    <button id="mHelp">Controles e como jogar</button>
    <div id="mHelpBox" class="hidden">${CONTROLS}<p class="small">Explore biomas gerados proceduralmente, minere, fabrique e construa. Não há classes: suas habilidades evoluem conforme você as usa. Construções funcionais (cama, forja, bigorna, altar arcano, alquimia, santuário, bonecos de treino, estantes) formam seu lar e aceleram sua evolução. Desça aos Túmulos, derrote seus senhores e aprenda Palavras de Poder.</p></div>
    <div class="credits">Jogo voxel original em three.js · arte gerada proceduralmente</div></div>`;
  const seedOf = (s) => { if (!s) return Math.floor(Math.random() * 1e9); const n = Number(s); if (Number.isFinite(n)) return n | 0; let h = 0; for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
  if (save) document.getElementById('mContinue').onclick = () => startGame(save);
  document.getElementById('mNew').onclick = () => { if (save && !confirm('Começar um novo mundo apagará o progresso salvo. Continuar?')) return; startGame(null, seedOf(document.getElementById('mSeed').value.trim())); };
  document.getElementById('mHelp').onclick = () => document.getElementById('mHelpBox').classList.toggle('hidden');
}
menu();
addEventListener('beforeunload', () => { if (G.started) G.save(); });
G.B = B; // ids de blocos (consola / testes)
window.G = G;
