// Território sem internet (só no aparelho, nada vai a outro servidor):
//  - copia do território designado (IndexedDB);
//  - o mapa-base da região (estilo, ícones, letras e blocos) no Cache API
//    "baruk-mapa-v1", que o service worker (public/sw.js) devolve quando não
//    há rede;
//  - fila dos registros feitos sem internet, enviados quando a conexão volta.
// Escopo: o território da saída (e a quadra), como decidido em docs/territorios.md.

export const CACHE_MAPA = "baruk-mapa-v1";
const BANCO = "baruk-campo";
const LIMITE_BLOCOS = 600;

// IndexedDB ---------------------------------------------------------------------

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("territorios");
      req.result.createObjectStore("fila", { autoIncrement: true });
    };
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error);
  });
}

async function transacao<T>(loja: string, modo: IDBTransactionMode, fn: (l: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const t = db.transaction(loja, modo);
      const r = fn(t.objectStore(loja));
      t.oncomplete = () => resolver(r.result);
      t.onerror = () => rejeitar(t.error);
      t.onabort = () => rejeitar(t.error);
    });
  } finally {
    db.close();
  }
}

export const chaveTerritorio = (saida: number, semana: string, territorio: string) => `${saida}|${semana}|${territorio}`;

type Copia<T> = { salvoEm: string; dados: T };

export async function guardarTerritorio<T>(chave: string, dados: T): Promise<void> {
  await transacao("territorios", "readwrite", (l) => l.put({ salvoEm: new Date().toISOString(), dados } satisfies Copia<T>, chave));
}

export async function copiaDoTerritorio<T>(chave: string): Promise<Copia<T> | null> {
  try {
    return ((await transacao("territorios", "readonly", (l) => l.get(chave))) as Copia<T> | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function removerCopias(): Promise<void> {
  await transacao("territorios", "readwrite", (l) => l.clear());
  await caches.delete(CACHE_MAPA);
}

// Fila de registros ---------------------------------------------------------------

export type RegistroPendente =
  | {
      tipo: "trabalho";
      dados: {
        saida: number;
        semana: string;
        territorio: string;
        divisao: string | null;
        concluida: boolean;
        motivo: string;
        casas: { imovel: string; estado: "feito" | "nao_encontrado" }[];
      };
      criadoEm: string;
    }
  | {
      tipo: "capitao";
      compartilhamento: string;
      casas: { imovel: string; estado: "feito" | "nao_encontrado" }[];
      criadoEm: string;
    };

type NovoRegistro = RegistroPendente extends infer R ? (R extends unknown ? Omit<R, "criadoEm"> : never) : never;

export async function enfileirar(r: NovoRegistro): Promise<void> {
  await transacao("fila", "readwrite", (l) => l.add({ ...r, criadoEm: new Date().toISOString() }));
}

export async function filaPendente(): Promise<{ chave: IDBValidKey; registro: RegistroPendente }[]> {
  const db = await abrir();
  try {
    return await new Promise((resolver, rejeitar) => {
      const itens: { chave: IDBValidKey; registro: RegistroPendente }[] = [];
      const req = db.transaction("fila", "readonly").objectStore("fila").openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolver(itens);
        itens.push({ chave: c.key, registro: c.value as RegistroPendente });
        c.continue();
      };
      req.onerror = () => rejeitar(req.error);
    });
  } finally {
    db.close();
  }
}

export const removerDaFila = (chave: IDBValidKey) => transacao("fila", "readwrite", (l) => l.delete(chave));

/** O erro veio de falta de conexão (e não de uma regra recusada pelo servidor)? */
export function semConexao(e: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const texto = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(texto);
}

// Mapa-base ---------------------------------------------------------------------------

type Caixa = [number, number, number, number]; // oeste, sul, leste, norte

const lonParaX = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const latParaY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

function intervalo(caixa: Caixa, z: number) {
  const [o, s, l, n] = caixa;
  return { x0: lonParaX(o, z), x1: lonParaX(l, z), y0: latParaY(n, z), y1: latParaY(s, z) };
}

/** Caixa de um bloco XYZ em metros (EPSG:3857), para fontes WMS. */
function caixa3857(z: number, x: number, y: number) {
  const t = 40075016.68557849 / 2 ** z;
  const o = -20037508.342789244;
  return [o + x * t, -o - (y + 1) * t, o + (x + 1) * t, -o - y * t];
}

function urlDoBloco(modelo: string, z: number, x: number, y: number) {
  const b = caixa3857(z, x, y);
  return modelo
    .replace("{bbox-epsg-3857}", b.join(","))
    .replace(/\{z\}/g, String(z))
    .replace(/\{x\}/g, String(x))
    .replace(/\{y\}/g, String(y));
}

type Fonte = { modelo: string; zMin: number; zMax: number };

async function guardar(cache: Cache, url: string): Promise<Response | null> {
  try {
    const existente = await cache.match(url);
    if (existente) return existente;
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) return null;
    await cache.put(url, r.clone());
    return r;
  } catch {
    return null;
  }
}

/**
 * Guarda o mapa da região: estilo, ícones, letras e os blocos do mapa-base (e
 * da imagem aérea, se houver) até o zoom 17, no máximo LIMITE_BLOCOS blocos.
 * Devolve quantos blocos foram guardados.
 */
export async function baixarMapa(
  estilo: string,
  satelite: string | null,
  caixa: Caixa,
  progresso: (feito: number, total: number) => void,
): Promise<number> {
  const cache = await caches.open(CACHE_MAPA);
  const respostaEstilo = await guardar(cache, estilo);
  if (!respostaEstilo) throw new Error("Não foi possível baixar o estilo do mapa.");
  const style = (await respostaEstilo.clone().json()) as {
    sources?: Record<string, { type: string; url?: string; tiles?: string[]; minzoom?: number; maxzoom?: number }>;
    sprite?: string;
    glyphs?: string;
    layers?: { layout?: { "text-font"?: unknown } }[];
  };

  const fontes: Fonte[] = [];
  for (const f of Object.values(style.sources ?? {})) {
    if (f.type !== "vector" && f.type !== "raster") continue;
    let tiles = f.tiles;
    let minzoom = f.minzoom ?? 0;
    let maxzoom = f.maxzoom ?? 14;
    if (f.url) {
      const r = await guardar(cache, f.url);
      if (!r) continue;
      const tj = (await r.clone().json()) as { tiles?: string[]; minzoom?: number; maxzoom?: number };
      tiles = tj.tiles;
      minzoom = tj.minzoom ?? minzoom;
      maxzoom = tj.maxzoom ?? maxzoom;
    }
    if (tiles?.[0]) fontes.push({ modelo: tiles[0], zMin: Math.max(minzoom, 12), zMax: Math.min(maxzoom, 17) });
  }
  if (satelite) fontes.push({ modelo: satelite, zMin: 13, zMax: 17 });

  // Ícones do estilo.
  if (style.sprite) {
    for (const sufixo of [".json", ".png", "@2x.json", "@2x.png"]) await guardar(cache, `${style.sprite}${sufixo}`);
  }
  // Letras: as pilhas de fontes citadas pelo estilo, nas faixas mais usadas.
  if (style.glyphs) {
    const pilhas = new Set<string>();
    for (const c of style.layers ?? []) {
      const tf = c.layout?.["text-font"];
      if (Array.isArray(tf) && tf.every((x) => typeof x === "string")) pilhas.add((tf as string[]).join(","));
    }
    for (const pilha of pilhas) {
      for (const faixa of ["0-255", "256-511"]) {
        await guardar(cache, style.glyphs.replace("{fontstack}", encodeURIComponent(pilha)).replace("{range}", faixa));
      }
    }
  }

  // Blocos: do maior zoom para o menor corta primeiro o excesso de detalhe.
  const alvos: string[] = [];
  for (const f of fontes) {
    for (let z = f.zMin; z <= f.zMax; z++) {
      const { x0, x1, y0, y1 } = intervalo(caixa, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) alvos.push(urlDoBloco(f.modelo, z, x, y));
    }
  }
  const lista = alvos.slice(0, LIMITE_BLOCOS);
  let feito = 0;
  progresso(0, lista.length);
  const fila = [...lista];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let url = fila.shift(); url; url = fila.shift()) {
        await guardar(cache, url);
        progresso(++feito, lista.length);
      }
    }),
  );
  return lista.length;
}
