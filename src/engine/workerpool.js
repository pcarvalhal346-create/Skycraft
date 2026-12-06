// Pool de Web Workers (módulo) com fila por proximidade feita pelo chamador e reserva síncrona.
// Se o navegador não suportar module workers (ou falharem ao carregar), tudo corre no thread principal
// com o mesmo código (tasks.js), respeitando o orçamento de tempo por frame do World.update.
import { CB } from './config.js';
import { WorldGen } from '../worldgen.js';
import { runGen, runMesh } from './tasks.js';

export class WorkerPool {
  constructor(seed, count, maxInflight = 2) {
    this.seed = seed; this.max = maxInflight; this.workers = []; this.jobs = new Map(); this.nextId = 1; this.syncGen = null;
    this.failed = false;
    for (let i = 0; i < count; i++) {
      let w;
      try { w = new Worker(new URL('./chunkworker.js', import.meta.url), { type: 'module' }); } catch { break; }
      const slot = { w, inflight: 0 };
      w.onmessage = (e) => this.onMessage(slot, e.data);
      w.onerror = (e) => { e.preventDefault?.(); this.fallback('erro no worker: ' + (e.message || 'falha ao carregar')); };
      w.postMessage({ type: 'init', seed, chunkBits: CB });
      this.workers.push(slot);
    }
  }
  get threaded() { return this.workers.length > 0; }
  // quantos pedidos ainda cabem agora
  capacity() {
    if (!this.threaded) return Infinity;
    let c = 0; for (const s of this.workers) c += this.max - s.inflight; return c;
  }
  // type: 'gen' | 'mesh'; cb(result | null)
  submit(type, payload, transfer, cb) {
    if (!this.threaded) { cb(this.runSync(type, payload)); return; }
    let best = null; for (const s of this.workers) if (s.inflight < this.max && (!best || s.inflight < best.inflight)) best = s;
    if (!best) return false;
    const id = this.nextId++; best.inflight++;
    this.jobs.set(id, { slot: best, cb });
    best.w.postMessage({ type, id, ...payload }, transfer);
    return true;
  }
  runSync(type, payload) {
    try {
      if (type === 'gen') { if (!this.syncGen) this.syncGen = new WorldGen(this.seed); return runGen(this.syncGen, payload); }
      return runMesh(payload);
    } catch (err) { console.error(err); return null; }
  }
  onMessage(slot, m) {
    if (m.type === 'ready') return;
    const job = this.jobs.get(m.id); if (!job) return;
    this.jobs.delete(m.id); slot.inflight--;
    if (m.type === 'fail') { console.warn('[motor] tarefa falhou no worker:', m.message); job.cb(null); return; }
    job.cb(m.r);
  }
  // falha de carregamento: desliga os workers e passa a modo síncrono; tarefas pendentes devolvem null
  fallback(reason) {
    if (this.failed) return; this.failed = true;
    console.warn('[motor] Web Workers indisponíveis, a usar o thread principal:', reason);
    for (const s of this.workers) s.w.terminate();
    this.workers = [];
    const pend = [...this.jobs.values()]; this.jobs.clear();
    for (const j of pend) j.cb(null);
  }
  dispose() { for (const s of this.workers) s.w.terminate(); this.workers = []; this.jobs.clear(); this.syncGen = null; }
}
