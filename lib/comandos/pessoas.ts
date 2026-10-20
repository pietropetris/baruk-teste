// Busca da pessoa falada no cadastro, no código (a lista da congregação não
// vai à IA). Tolera acentos, "irmão/irmã" e pequenos erros de transcrição.

export type PessoaBusca = { id: string; nome: string; ativo: boolean };

const IGNORAR = new Set(["irmao", "irma", "irmaos", "do", "da", "de", "dos", "das", "e", "o", "a", "sr", "sra", "dona", "seu"]);

function palavras(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((p) => p && !IGNORAR.has(p));
}

/** Distância de edição (Levenshtein), para erros pequenos de transcrição. */
function distancia(a: string, b: string): number {
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = linha[0];
    linha[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const acima = linha[j];
      linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = acima;
    }
  }
  return linha[b.length];
}

/** Quanto uma palavra falada combina com uma palavra do nome (0 = não combina). */
function combina(falada: string, doNome: string): number {
  if (falada === doNome) return 3;
  if (falada.length >= 3 && doNome.startsWith(falada)) return 2;
  const limite = falada.length >= 7 ? 2 : falada.length >= 4 ? 1 : 0;
  return limite && distancia(falada, doNome) <= limite ? 1 : 0;
}

/**
 * Pessoas cujo nome contém todas as palavras faladas (exatas, começo da
 * palavra ou quase iguais). Nome idêntico ao falado vence sozinho; senão,
 * ficam as de melhor pontuação (mais de uma = "Qual delas?").
 */
export function procurarPessoas<T extends PessoaBusca>(falado: string, pessoas: T[]): T[] {
  const faladas = palavras(falado);
  if (faladas.length === 0) return [];

  const pontuadas: { pessoa: T; pontos: number; identico: boolean }[] = [];
  for (const pessoa of pessoas) {
    const doNome = palavras(pessoa.nome);
    let pontos = 0;
    for (const f of faladas) {
      const melhor = Math.max(0, ...doNome.map((n) => combina(f, n)));
      if (melhor === 0) {
        pontos = -1;
        break;
      }
      pontos += melhor;
    }
    if (pontos > 0) pontuadas.push({ pessoa, pontos, identico: doNome.join(" ") === faladas.join(" ") });
  }

  const identicas = pontuadas.filter((p) => p.identico);
  if (identicas.length > 0) return ordenar(identicas).map((p) => p.pessoa);
  const maximo = Math.max(...pontuadas.map((p) => p.pontos));
  return ordenar(pontuadas.filter((p) => p.pontos === maximo)).map((p) => p.pessoa);
}

/** Ativos primeiro, depois por nome. */
function ordenar<T extends { pessoa: PessoaBusca }>(lista: T[]): T[] {
  return [...lista].sort(
    (a, b) => Number(b.pessoa.ativo) - Number(a.pessoa.ativo) || a.pessoa.nome.localeCompare(b.pessoa.nome, "pt-BR"),
  );
}
