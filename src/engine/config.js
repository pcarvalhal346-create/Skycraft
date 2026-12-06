// Configuração do motor voxel. O tamanho horizontal do chunk é configurável (16 ou 32);
// a altura do mundo é fixa e dividida em secções verticais de 16 blocos (unidade de malha, culling e remesh).
// Os valores são "live bindings": quem importa vê sempre o valor actual depois de configureChunks().
export const WH = 128, SEA = 46;
export const SEC_BITS = 4, SEC = 1 << SEC_BITS, NSEC = WH >> SEC_BITS;
export const CHUNK_SIZES = [16, 32]; // múltiplos de 16: o gerador trabalha em células de 16 e o mundo é idêntico em ambos

export let CB = 4;            // bits do tamanho do chunk
export let CH = 16;           // largura/profundidade do chunk
export let CM = 15;           // máscara local (CH - 1)
export let CA = 256;          // área (CH * CH)
export let CV = 256 * WH;     // volume (CH * CH * WH)
let YS = 8;                   // deslocamento de y no índice

export function configureChunks(bits) {
  bits = Math.max(4, Math.min(5, bits | 0));
  CB = bits; CH = 1 << bits; CM = CH - 1; CA = CH * CH; CV = CA * WH; YS = bits * 2;
}
// índice linear: x varia mais depressa, depois z, depois y (linhas em x contíguas -> cópias rápidas)
export const idx = (x, y, z) => x | (z << CB) | (y << YS);

// Valor inicial: ?chunk=32 na URL ou configuração guardada. Em Workers não há localStorage: recebem-no no 'init'.
function initialBits() {
  try {
    const q = new URLSearchParams(globalThis.location?.search || '').get('chunk');
    if (q && CHUNK_SIZES.includes(+q)) return Math.log2(+q);
    const s = JSON.parse(globalThis.localStorage?.getItem('skycraft_settings_v1') || '{}');
    if (CHUNK_SIZES.includes(s.chunkSize)) return Math.log2(s.chunkSize);
  } catch { /* sem armazenamento */ }
  return 4;
}
configureChunks(initialBits());
