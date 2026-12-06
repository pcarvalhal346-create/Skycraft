// Teste de fumo no navegador (Playwright + Chromium): carrega o jogo a partir de um servidor estático próprio,
// cria um mundo e verifica o motor voxel em três configurações (workers, sem workers, chunks de 32).
// Uso: node tests/e2e/smoke.mjs [pasta-de-saída]   (precisa do pacote "playwright" e de um Chromium)
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.argv[2] || join(ROOT, 'tests/e2e/out');
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const data = await readFile(join(ROOT, p === '/' ? 'index.html' : p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(data); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/index.html`;
await mkdir(OUT, { recursive: true });

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FALHA'} ${msg}`); if (!ok) failures++; };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const shared = await browser.newContext({ viewport: { width: 1280, height: 720 } }); // mesmo localStorage (save)
async function session(name, query, fn, ctx = shared) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(BASE + query);
  await fn(page);
  check(errs.length === 0, `[${name}] sem erros na consola${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await page.close();
}
async function newWorld(page, seed = '12345') {
  await page.waitForSelector('#mNew');
  page.once('dialog', (d) => d.accept());
  await page.fill('#mSeed', seed);
  const t0 = Date.now();
  await page.click('#mNew');
  await page.waitForFunction(() => window.G && G.started, null, { timeout: 120000 });
  return Date.now() - t0;
}
const info = (page) => page.evaluate(() => {
  const w = G.world; const ri = G.renderer.info;
  return { workers: w.pool.workers.length, threaded: w.pool.threaded, chunks: w.chunks.size, sections: w.stats.sectionMeshes, quads: w.stats.quads, geometries: ri.memory.geometries, calls: ri.render.calls, triangles: ri.render.triangles, fps: G.fps, chunkSize: w.debugInfo().match(/chunk (\d+)/)[1] };
});

// 0) sem Web Workers (modo de reserva no thread principal)
await session('sem-workers', '?workers=0', async (page) => {
  await newWorld(page, '777');
  await page.waitForTimeout(3000);
  const a = await info(page);
  console.log('   ', JSON.stringify(a));
  check(!a.threaded && a.sections > 20, '[sem-workers] reserva síncrona gera e desenha o mundo');
  await page.screenshot({ path: join(OUT, 'sync.png') });
}, await browser.newContext({ viewport: { width: 1280, height: 720 } }));

// 1) configuração por omissão: Web Workers
await session('workers', '', async (page) => {
  const ms = await newWorld(page);
  await page.waitForTimeout(4000);
  const a = await info(page);
  console.log('   carregamento', ms, 'ms', JSON.stringify(a));
  check(a.threaded && a.workers >= 1, `[workers] geração e malhas em ${a.workers} Web Worker(s)`);
  check(a.sections > 20 && a.quads > 1000, '[workers] secções com malha criadas');
  check(a.calls < a.sections, `[workers] frustum culling: ${a.calls} draw calls para ${a.sections} malhas de secção`);
  await page.screenshot({ path: join(OUT, 'workers.png') });

  // edição: partir e colocar blocos atualiza a malha no mesmo frame e a luz incrementalmente
  const ed2 = await page.evaluate(() => {
    const W = G.world, P = G.player; const B = G.B;
    const x = Math.floor(P.pos.x) + 3, z = Math.floor(P.pos.z) - 3; const y = W.topY(x, z);
    const s0 = W.stats.syncMeshes;
    const okBreak = W.setBlock(x, y, z, 0);
    const s1 = W.stats.syncMeshes; const t1 = W.stats.lastEditMs;
    W.setBlock(x, y - 1, z, 0);
    W.setBlock(x, y - 1, z, B.torch);
    const lt = W.getLight(x, y - 1, z).block;
    W.setBlock(x, y - 1, z, 0);
    const lt2 = W.getLight(x + 1, y - 1, z).block;
    return { okBreak, sync: s1 - s0, editMs: t1, torchLight: lt, afterRemove: lt2, air: W.getBlock(x, y, z) };
  });
  console.log('   edição', JSON.stringify(ed2));
  check(ed2.okBreak && ed2.air === 0 && ed2.sync >= 1, '[workers] partir bloco: remesh síncrono das secções tocadas');
  check(ed2.torchLight === 14, '[workers] tocha colocada emite luz 14 (atualização incremental)');
  check(ed2.afterRemove < 13, '[workers] luz removida quando a tocha sai');

  // libertação de recursos: afastar-se muito descarrega chunks e geometrias da GPU
  const g0 = (await info(page)).geometries;
  await page.evaluate(() => { const P = G.player; P.pos.set(900, 120, 900); P.body.vel.set(0, 0, 0); P.fallStart = 120; });
  await page.waitForTimeout(9000);
  const far = await info(page);
  const leaked = await page.evaluate(() => [...G.world.chunks.values()].filter((c) => Math.abs(c.cx * 16) < 200 && Math.abs(c.cz * 16) < 200).length);
  console.log('   após viagem', JSON.stringify(far), 'chunks antigos restantes', leaked);
  check(leaked === 0, '[workers] chunks distantes descarregados');
  check(far.geometries < g0 * 1.6 + 50, `[workers] geometrias da GPU libertadas (${g0} -> ${far.geometries})`);
  check(far.sections > 20, '[workers] novas secções geradas no destino');

  // save + conversão para chunks de 32
  await page.evaluate(() => { const P = G.player; P.pos.set(0.5, 80, 4.5); P.fallStart = 80; });
  await page.waitForTimeout(5000);
  const saved = await page.evaluate(() => { const W = G.world; const x = 21, z = -13; const y = W.topY(x, z) + 1; const ok = W.setBlock(x, y, z, G.B.glass); G.save(); return { ok, x, y, z }; });
  check(saved.ok, '[workers] bloco colocado e jogo guardado');
  await page.evaluate((s) => { localStorage.setItem('__e2e_mark', JSON.stringify(s)); }, saved);
});

// 3) chunks de 32 + continuar o save feito com chunks de 16 (edições convertidas)
await session('chunk32', '?chunk=32', async (page) => {
  await page.waitForSelector('#mContinue');
  await page.click('#mContinue');
  await page.waitForFunction(() => window.G && G.started, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const a = await info(page);
  const m = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('__e2e_mark')); return { ...s, id: G.world.getBlock(s.x, s.y, s.z), glass: G.B.glass }; });
  console.log('   ', JSON.stringify(a), JSON.stringify(m));
  check(a.chunkSize === '32', '[chunk32] motor a usar chunks de 32');
  check(m.id === m.glass, '[chunk32] edição feita com chunks de 16 mantida após conversão do save');
  await page.screenshot({ path: join(OUT, 'chunk32.png') });
  await page.evaluate(() => { localStorage.clear(); });
});

// 4) perfil de telemóvel (emulado): valores por omissão leves
await session('mobile', '', async (page) => {
  await newWorld(page, '99');
  await page.waitForTimeout(3000);
  const a = await info(page);
  const m = await page.evaluate(() => ({ mobile: G.mobile, rd: G.settings.renderDist, pr: G.renderer.getPixelRatio() }));
  console.log('   ', JSON.stringify(a), JSON.stringify(m));
  check(m.mobile && a.workers <= 2 && m.rd === 4 && m.pr === 1, '[mobile] máx. 2 workers, distância 4, resolução 1x');
  check(a.sections > 10, '[mobile] mundo desenhado');
  await page.screenshot({ path: join(OUT, 'mobile.png') });
}, await browser.newContext({ ...devices['Pixel 7'] }));

await browser.close(); server.close();
console.log(failures ? `\n${failures} verificação(ões) falharam` : '\ntodas as verificações passaram');
process.exit(failures ? 1 : 0);
