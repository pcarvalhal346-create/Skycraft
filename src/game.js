// Contêiner global do estado do jogo + barramento de eventos.
export const G = {
  world: null, player: null, scene: null, camera: null, renderer: null,
  entities: null, ui: null, sky: null, audio: null, quests: null,
  time: 0.02, day: 1, paused: true, started: false, settings: {
    renderDist: 6, fov: 75, sens: 1.0, music: true, sfx: true, volume: 0.7,
  },
};
const listeners = {};
export const Events = {
  on(e, f) { (listeners[e] ||= []).push(f); },
  emit(e, ...a) { const l = listeners[e]; if (l) for (const f of l) f(...a); },
};
