// Web Worker do motor voxel: geração de chunks (+ luz local) e meshing greedy fora do thread principal.
import { configureChunks } from './config.js';
import { WorldGen } from '../worldgen.js';
import { runGen, genTransfer, runMesh, meshTransfer } from './tasks.js';

let gen = null;
self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') { configureChunks(m.chunkBits); gen = new WorldGen(m.seed); self.postMessage({ type: 'ready' }); return; }
    if (m.type === 'gen') { const r = runGen(gen, m); self.postMessage({ type: 'done', id: m.id, r }, genTransfer(r)); return; }
    if (m.type === 'mesh') { const r = runMesh(m); self.postMessage({ type: 'done', id: m.id, r }, meshTransfer(r)); return; }
  } catch (err) {
    self.postMessage({ type: 'fail', id: m.id, message: String((err && err.stack) || err) });
  }
};
