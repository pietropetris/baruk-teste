import type { Parte, Secao, TipoParte } from "./tipos";

// Estrutura padrão das reuniões, para semanas que ainda não foram montadas
// (formulário manual e sorteio). Quem edita ajusta os tipos e os minutos
// conforme a apostila da semana.

const parte = (
  reuniao: Parte["reuniao"],
  secao: Secao,
  ordem: number,
  tipo: TipoParte,
  minutos: number | null = null,
): Parte => ({
  reuniao,
  secao,
  ordem,
  tipo,
  minutos,
  tema: null,
  designado_id: null,
  ajudante_id: null,
  nome_externo: null,
});

export function estruturaMeioPadrao(visita: boolean): Parte[] {
  return [
    parte("meio_semana", "abertura", 1, "presidente"),
    parte("meio_semana", "tesouros", 2, "tesouros", 10),
    parte("meio_semana", "tesouros", 3, "joias", 10),
    parte("meio_semana", "tesouros", 4, "leitura", 4),
    parte("meio_semana", "ministerio", 5, "iniciando_conversas", 3),
    parte("meio_semana", "ministerio", 6, "cultivando_interesse", 4),
    parte("meio_semana", "ministerio", 7, "fazendo_discipulos", 5),
    parte("meio_semana", "vida_crista", 8, "consideracao", 15),
    parte("meio_semana", "vida_crista", 9, "necessidades_locais", 15),
    parte("meio_semana", "vida_crista", 10, visita ? "discurso_superintendente" : "estudo_biblico", 30),
    parte("meio_semana", "encerramento", 11, "oracao_final"),
  ];
}

export function estruturaFimPadrao(visita: boolean): Parte[] {
  return [
    parte("fim_semana", "abertura", 1, "presidente"),
    parte("fim_semana", "publica", 2, "discurso_publico", 30),
    visita
      ? parte("fim_semana", "sentinela", 3, "discurso_superintendente", 30)
      : parte("fim_semana", "sentinela", 3, "leitor_sentinela"),
  ];
}
