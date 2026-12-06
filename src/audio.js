// Áudio procedural via WebAudio: efeitos sonoros sintetizados e música ambiente generativa.
import { G } from './game.js';

export class Audio {
  constructor() { this.ctx = null; this.musicT = 20; this.noiseBuf = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = G.settings.volume; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = 0.35; this.mus.connect(this.master);
    // eco simples para música
    const d = c.createDelay(); d.delayTime.value = 0.42; const fb = c.createGain(); fb.gain.value = 0.38; const lp = c.createBiquadFilter(); lp.frequency.value = 1800;
    this.mus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.master);
    const len = c.sampleRate * 1; this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  setVolume(v) { if (this.master) this.master.gain.value = v; }
  noise(dur, freq, q = 1, vol = 0.3, type = 'bandpass', when = 0) {
    const c = this.ctx; if (!c || !G.settings.sfx) return;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t = c.currentTime + when; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slide = 0, dest) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(); o.type = type; const t = c.currentTime + when;
    o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  play(name, mat) {
    if (!this.ctx || !G.settings.sfx) return;
    const M = { stone: 1400, wood: 700, dirt: 500, grass: 900, sand: 1100, glass: 3000, snow: 1600, metal: 2400, plant: 1200 };
    switch (name) {
      case 'dig': this.noise(0.12, M[mat] || 900, 1.2, 0.25); break;
      case 'break': this.noise(0.22, M[mat] || 900, 0.8, 0.4); if (mat === 'glass') this.tone(2400, 0.2, 'triangle', 0.08); break;
      case 'place': this.noise(0.1, (M[mat] || 900) * 0.8, 1.5, 0.35); break;
      case 'step': this.noise(0.07, (M[mat] || 900) * 0.7, 2, 0.08); break;
      case 'swing': this.noise(0.15, 2200, 0.6, 0.12, 'highpass'); break;
      case 'hit': this.noise(0.12, 500, 1, 0.45); this.tone(140, 0.12, 'square', 0.08, 0, 0.5); break;
      case 'block': this.tone(900, 0.15, 'square', 0.1, 0, 0.7); this.noise(0.1, 3000, 2, 0.2); break;
      case 'hurt': this.tone(320, 0.2, 'sawtooth', 0.12, 0, 0.6); break;
      case 'mobhurt': this.tone(220, 0.15, 'square', 0.08, 0, 0.7); break;
      case 'death': this.tone(300, 0.6, 'sawtooth', 0.12, 0, 0.3); break;
      case 'bow': this.noise(0.15, 1800, 3, 0.25); this.tone(500, 0.1, 'triangle', 0.08, 0, 1.5); break;
      case 'fire': this.noise(0.35, 600, 0.5, 0.3, 'lowpass'); break;
      case 'frost': this.tone(1800, 0.3, 'triangle', 0.08, 0, 0.6); this.noise(0.25, 4000, 1, 0.15); break;
      case 'shock': this.noise(0.2, 5000, 0.5, 0.3, 'highpass'); this.tone(80, 0.2, 'sawtooth', 0.15, 0, 2); break;
      case 'heal': [523, 659, 784].forEach((f, i) => this.tone(f, 0.35, 'sine', 0.07, i * 0.05)); break;
      case 'cast': this.tone(400, 0.25, 'sine', 0.1, 0, 2); break;
      case 'explode': this.noise(0.6, 200, 0.5, 0.6, 'lowpass'); break;
      case 'roar': this.noise(0.9, 160, 0.4, 0.7, 'lowpass'); this.tone(90, 0.9, 'sawtooth', 0.2, 0, 0.5); break;
      case 'pickup': this.tone(880 + Math.random() * 200, 0.08, 'triangle', 0.08); break;
      case 'eat': this.noise(0.08, 700, 3, 0.2); this.noise(0.08, 700, 3, 0.2, 'bandpass', 0.12); break;
      case 'drink': this.tone(300, 0.3, 'sine', 0.1, 0, 2); break;
      case 'skill': [660, 880].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.08, i * 0.08)); break;
      case 'levelup': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.1, i * 0.1)); break;
      case 'perk': [523, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 'sine', 0.1, i * 0.06)); break;
      case 'quest': [294, 440, 587].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.09, i * 0.15)); break;
      case 'questdone': [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.8, 'triangle', 0.1, i * 0.12)); break;
      case 'craft': this.tone(1200, 0.08, 'square', 0.05); this.noise(0.1, 2500, 2, 0.15); break;
      case 'anvil': this.tone(1500, 0.4, 'triangle', 0.12, 0, 0.98); this.tone(2250, 0.3, 'sine', 0.05); break;
      case 'chest': this.noise(0.25, 400, 1, 0.25); break;
      case 'splash': this.noise(0.4, 900, 0.5, 0.3, 'lowpass'); break;
      case 'click': this.tone(1000, 0.04, 'square', 0.04); break;
      case 'dragon': this.noise(1.4, 120, 0.3, 0.8, 'lowpass'); this.tone(70, 1.4, 'sawtooth', 0.25, 0, 0.6); break;
      case 'discover': [220, 330, 440].forEach((f, i) => this.tone(f, 1.2, 'sine', 0.08, i * 0.25)); break;
    }
  }
  // música ambiente generativa (modo dórico, notas espaçadas — clima nórdico melancólico)
  update(dt) {
    if (!this.ctx || !G.settings.music || G.paused) return;
    this.musicT -= dt;
    if (this.musicT > 0) return;
    const night = G.sky && G.sky.isNight();
    const base = night ? 146.83 : 196.0;
    const scale = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15];
    const n = 6 + Math.floor(Math.random() * 8); let t = 0;
    this.tone(base / 2, n * 1.2 + 3, 'sine', 0.05, 0, 0, this.mus);
    this.tone(base / 2 * 1.5, n * 1.2 + 3, 'sine', 0.03, 0.5, 0, this.mus);
    let deg = Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      deg = Math.max(0, Math.min(scale.length - 1, deg + Math.floor(Math.random() * 5) - 2));
      const f = base * Math.pow(2, scale[deg] / 12) * (Math.random() < 0.2 ? 2 : 1);
      this.tone(f, 1.8, 'triangle', 0.045, t, 0, this.mus);
      t += [0.6, 0.9, 1.2, 1.8][Math.floor(Math.random() * 4)];
    }
    this.musicT = t + 25 + Math.random() * 50;
  }
}
