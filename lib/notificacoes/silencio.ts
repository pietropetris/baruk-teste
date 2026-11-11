// Silêncio dos avisos (migração 036): horário de não perturbar e pausa até uma
// data. Comum à tela (aba Silêncio) e ao envio (entrega.ts). Horas e datas no
// horário de Brasília. Sem nada de servidor.

export type Silencio = {
  ativo: boolean;
  /** Hora cheia em que o silêncio começa (0–23). */
  inicio: number;
  /** Hora cheia em que termina (0–23); pode ser menor que o início (passa da meia-noite). */
  fim: number;
  /** Pausa total até esta data, inclusive ("AAAA-MM-DD"), ou null. */
  pausaAte: string | null;
};

export const SILENCIO_PADRAO: Silencio = { ativo: false, inicio: 22, fim: 7, pausaAte: null };

export type LinhaSilencio = {
  silencio_ativo: boolean;
  silencio_inicio: number;
  silencio_fim: number;
  pausa_ate: string | null;
};

export const COLUNAS_SILENCIO = "silencio_ativo, silencio_inicio, silencio_fim, pausa_ate";

export const silencioDe = (l: LinhaSilencio | null | undefined): Silencio =>
  l ? { ativo: l.silencio_ativo, inicio: l.silencio_inicio, fim: l.silencio_fim, pausaAte: l.pausa_ate } : SILENCIO_PADRAO;

/** A pausa está valendo hoje? */
export const pausada = (s: Silencio, hoje: string) => s.pausaAte !== null && hoje <= s.pausaAte;

/** Nenhum aviso deve sair agora (pausa ou horário de silêncio)? */
export function silenciada(s: Silencio, hora: number, hoje: string): boolean {
  if (pausada(s, hoje)) return true;
  if (!s.ativo || s.inicio === s.fim) return false;
  return s.inicio < s.fim ? hora >= s.inicio && hora < s.fim : hora >= s.inicio || hora < s.fim;
}
