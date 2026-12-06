// Contêiner global do estado do jogo + barramento de eventos.
// Dispositivo móvel / ecrã tátil: usado para escolher valores por omissão mais leves (workers, resolução, distância).
const MOBILE = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches));
export const G = {
  mobile: MOBILE,
  world: null, player: null, scene: null, camera: null, renderer: null,
  entities: null, ui: null, sky: null, audio: null, quests: null,
  time: 0.02, day: 1, paused: true, started: false, settings: {
    renderDist: MOBILE ? 4 : 6, chunkSize: 16, fov: 75, sens: 1.0, music: true, sfx: true, volume: 0.7,
  },
};
const listeners = {};
export const Events = {
  on(e, f) { (listeners[e] ||= []).push(f); },
  emit(e, ...a) { const l = listeners[e]; if (l) for (const f of l) f(...a); },
};
